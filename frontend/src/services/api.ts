import type {
  AccessRequestOut,
  AccessRequestSubmittedOut,
  AnalyticsDashboardOut,
  AuthContextData,
  AuditLogOut,
  ConnectionTestOut,
  ConversationOut,
  CopilotMessageOut,
  CopilotStatusOut,
  CuratedDatasetOut,
  DataSourceOut,
  DatasetOut,
  DatasetPreviewOut,
  DatasetProfileOut,
  HealthResponse,
  IngestionRunOut,
  InvestigationOut,
  MappingItem,
  MemberOut,
  MlExperimentOut,
  MlModelVersionOut,
  PipelineEdge,
  PipelineNode,
  PipelineOut,
  PipelineRunOut,
  PredictResponseOut,
  PublicOrganizationOut,
  QualityRuleOut,
  QualityRunOut,
  RecommendationOut,
  ScenarioOut,
  SchemaMappingOut,
  TokenResponse,
  UploadInspectOut,
  UseCaseReadinessOut,
  Workspace,
} from "../types/platform";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";
const TOKEN_STORAGE_KEY = "nexora_access_token";

export class ApiError extends Error {
  status: number;
  code: string;
  requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

const GET_CACHE = new Map<string, { data: unknown; ts: number }>();
const INFLIGHT_GET = new Map<string, Promise<unknown>>();
const DEFAULT_GET_TTL_MS = 60_000;
const FX_GET_TTL_MS = 900_000;

export function clearReadCache(keepFx = true): void {
  if (!keepFx) {
    GET_CACHE.clear();
    return;
  }
  for (const key of Array.from(GET_CACHE.keys())) {
    if (!key.endsWith(":/analytics/exchange-rates")) {
      GET_CACHE.delete(key);
    }
  }
}

export function setStoredToken(token: string | null): void {
  clearReadCache(false);
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  const token = getStoredToken();
  const cacheKey = `${token ? token.slice(-16) : "anon"}:${path}`;

  if (method === "GET") {
    const ttl = path.startsWith("/analytics/exchange-rates") ? FX_GET_TTL_MS : DEFAULT_GET_TTL_MS;
    const hit = GET_CACHE.get(cacheKey);
    if (hit && Date.now() - hit.ts < ttl) {
      return hit.data as T;
    }
    const pending = INFLIGHT_GET.get(cacheKey);
    if (pending) {
      return pending as Promise<T>;
    }
  }

  const run = async (): Promise<T> => {
    const headers = new Headers(init.headers);
    if (!headers.has("Content-Type") && init.body) {
      headers.set("Content-Type", "application/json");
    }
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const controller = new AbortController();
    const timeoutMs = path.startsWith("/auth/") ? 70_000 : 60_000;
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers,
        signal: init.signal ?? controller.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new ApiError(
          504,
          "SERVER_TIMEOUT",
          "Connection timed out. Please try again in a moment."
        );
      }
      throw new ApiError(
        0,
        "NETWORK_ERROR",
        "Unable to connect right now. Please check your internet and try again."
      );
    } finally {
      window.clearTimeout(timeoutId);
    }

    if (res.status === 204) {
      if (method !== "GET") clearReadCache();
      return undefined as T;
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = data?.error;
      throw new ApiError(
        res.status,
        err?.code || "HTTP_ERROR",
        err?.message || `Request failed with status ${res.status}`,
        err?.request_id
      );
    }

    if (method === "GET") {
      GET_CACHE.set(cacheKey, { data, ts: Date.now() });
    } else {
      clearReadCache();
    }
    return data as T;
  };

  if (method === "GET") {
    const promise = run().finally(() => {
      INFLIGHT_GET.delete(cacheKey);
    });
    INFLIGHT_GET.set(cacheKey, promise);
    return promise;
  }

  return run();
}

export const api = {
  warmup: () => {
    void fetch(`${API_BASE}/health`).catch(() => undefined);
  },
  health: () => request<HealthResponse>("/health"),

  register: (payload: {
    organization_name: string;
    workspace_name: string;
    full_name: string;
    email: string;
    password: string;
  }) =>
    request<TokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listPublicOrganizations: () => request<PublicOrganizationOut[]>("/auth/organizations"),

  requestEmployeeAccess: (payload: {
    organization_slug: string;
    full_name: string;
    email: string;
    password: string;
    requested_role: "Data Engineer" | "Analyst" | "Executive/Viewer";
    department_note?: string;
    avatar_data?: string | null;
  }) =>
    request<AccessRequestSubmittedOut>("/auth/request-access", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listAccessRequests: () => request<AccessRequestOut[]>("/admin/access-requests"),

  decideAccessRequest: (
    requestId: string,
    payload: {
      decision: "approved" | "rejected";
      approved_role?: "Administrator" | "Analyst" | "Data Engineer" | "Executive/Viewer";
      review_note?: string;
    }
  ) =>
    request<AccessRequestOut>(`/admin/access-requests/${requestId}/decide`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logout: () => request<void>("/auth/logout", { method: "POST" }),

  me: () => request<AuthContextData>("/auth/me"),

  listWorkspaces: () => request<Workspace[]>("/workspaces"),

  createWorkspace: (payload: { name: string; industry: string }) =>
    request<Workspace>("/workspaces", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listMembers: () => request<MemberOut[]>("/admin/users"),

  getAppearance: () =>
    request<{ preferences: Record<string, unknown> | null; wallpaper_url: string | null; updated_at: string }>(
      "/admin/appearance"
    ),

  saveAppearance: (payload: { preferences: Record<string, unknown>; wallpaper_url: string | null }) =>
    request<{ preferences: Record<string, unknown> | null; wallpaper_url: string | null; updated_at: string }>(
      "/admin/appearance",
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    ),

  removeMember: (userId: string) =>
    request<void>(`/admin/users/${encodeURIComponent(userId)}`, { method: "DELETE" }),

  inviteMember: (payload: {
    email: string;
    full_name: string;
    password: string;
    role: string;
  }) =>
    request<MemberOut>("/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listAuditLogs: (limit = 50) => request<AuditLogOut[]>(`/admin/audit-logs?limit=${limit}`),

  listDataSources: (workspaceId?: string, q?: string) => {
    const params = new URLSearchParams();
    if (workspaceId) params.set("workspace_id", workspaceId);
    if (q) params.set("q", q);
    const qs = params.toString();
    return request<DataSourceOut[]>(`/data-sources${qs ? `?${qs}` : ""}`);
  },

  createDataSource: (payload: {
    workspace_id: string;
    name: string;
    source_type: string;
    config: Record<string, unknown>;
    credentials: Record<string, string>;
  }) =>
    request<DataSourceOut>("/data-sources", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateDataSource: (sourceId: string, payload: { name?: string; status?: string }) =>
    request<DataSourceOut>(`/data-sources/${sourceId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteDataSource: (sourceId: string) =>
    request<void>(`/data-sources/${sourceId}`, { method: "DELETE" }),

  testDataSource: (sourceId: string) =>
    request<ConnectionTestOut>(`/data-sources/${sourceId}/test`, { method: "POST" }),

  syncDataSource: (sourceId: string) =>
    request<IngestionRunOut>(`/data-sources/${sourceId}/sync`, { method: "POST" }),

  inspectUpload: async (workspaceId: string, file: File, hasHeader = true): Promise<UploadInspectOut> => {
    const token = getStoredToken();
    const form = new FormData();
    form.append("workspace_id", workspaceId);
    form.append("has_header", String(hasHeader));
    form.append("file", file);

    const res = await fetch(`${API_BASE}/uploads/inspect`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ApiError(res.status, data?.error?.code || "UPLOAD_ERROR", data?.error?.message || "Upload failed");
    }
    clearReadCache();
    return data as UploadInspectOut;
  },

  repreviewUpload: (uploadId: string, sheetName: string | null, hasHeader: boolean) => {
    const params = new URLSearchParams({ has_header: String(hasHeader) });
    if (sheetName) params.set("sheet_name", sheetName);
    return request<UploadInspectOut>(`/uploads/${uploadId}/preview?${params.toString()}`);
  },

  ingestUpload: (
    uploadId: string,
    payload: {
      workspace_id: string;
      source_name: string;
      dataset_name: string;
      sheet_name: string | null;
      has_header: boolean;
      mode: string;
    }
  ) =>
    request<IngestionRunOut>(`/uploads/${uploadId}/ingest`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listDatasets: (workspaceId?: string) =>
    request<DatasetOut[]>(`/datasets${workspaceId ? `?workspace_id=${workspaceId}` : ""}`),

  previewDataset: (datasetId: string, limit = 25) =>
    request<DatasetPreviewOut>(`/datasets/${datasetId}/preview?limit=${limit}`),

  listIngestionRuns: (workspaceId?: string) =>
    request<IngestionRunOut[]>(`/ingestion-runs${workspaceId ? `?workspace_id=${workspaceId}` : ""}`),

  generateProfile: (datasetId: string) =>
    request<DatasetProfileOut>(`/data-engineering/datasets/${datasetId}/profile`, { method: "POST" }),

  getProfile: (datasetId: string) =>
    request<DatasetProfileOut | null>(`/data-engineering/datasets/${datasetId}/profile`),

  listQualityRules: (datasetId: string) =>
    request<QualityRuleOut[]>(`/data-engineering/datasets/${datasetId}/quality-rules`),

  createQualityRule: (
    datasetId: string,
    payload: { name: string; rule_type: string; column_name: string; severity: string; config?: Record<string, unknown> }
  ) =>
    request<QualityRuleOut>(`/data-engineering/datasets/${datasetId}/quality-rules`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  runQualityChecks: (datasetId: string) =>
    request<QualityRunOut>(`/data-engineering/datasets/${datasetId}/quality-runs`, { method: "POST" }),

  listQualityRuns: (datasetId: string) =>
    request<QualityRunOut[]>(`/data-engineering/datasets/${datasetId}/quality-runs`),

  getMapping: (datasetId: string) =>
    request<SchemaMappingOut>(`/data-engineering/datasets/${datasetId}/mapping`),

  saveMapping: (
    datasetId: string,
    payload: { mappings: MappingItem[]; net_revenue_formula: string | null; net_revenue_confirmed: boolean }
  ) =>
    request<SchemaMappingOut>(`/data-engineering/datasets/${datasetId}/mapping`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  listPipelines: (workspaceId?: string) =>
    request<PipelineOut[]>(`/data-engineering/pipelines${workspaceId ? `?workspace_id=${workspaceId}` : ""}`),

  createPipeline: (payload: {
    workspace_id: string;
    name: string;
    description?: string;
    definition: { nodes: PipelineNode[]; edges: PipelineEdge[] };
  }) =>
    request<PipelineOut>("/data-engineering/pipelines", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  previewPipeline: (pipelineId: string, nodeId?: string) =>
    request<{ node_id: string; preview_rows: Record<string, unknown>[]; rows_rejected: number }>(
      `/data-engineering/pipelines/${pipelineId}/preview${nodeId ? `?node_id=${nodeId}` : ""}`,
      { method: "POST" }
    ),

  executePipeline: (pipelineId: string) =>
    request<PipelineRunOut>(`/data-engineering/pipelines/${pipelineId}/execute`, { method: "POST" }),

  listPipelineRuns: (pipelineId: string) =>
    request<PipelineRunOut[]>(`/data-engineering/pipelines/${pipelineId}/runs`),

  listCuratedDatasets: (workspaceId?: string) =>
    request<CuratedDatasetOut[]>(
      `/data-engineering/curated-datasets${workspaceId ? `?workspace_id=${workspaceId}` : ""}`
    ),

  getAnalyticsDashboard: (params: {
    workspace_id: string;
    date_from?: string;
    date_to?: string;
    compare_previous?: boolean;
    region?: string;
    channel?: string;
    category?: string;
  }) => {
    const qs = new URLSearchParams({ workspace_id: params.workspace_id });
    if (params.date_from) qs.set("date_from", params.date_from);
    if (params.date_to) qs.set("date_to", params.date_to);
    if (params.compare_previous) qs.set("compare_previous", "true");
    if (params.region) qs.set("region", params.region);
    if (params.channel) qs.set("channel", params.channel);
    if (params.category) qs.set("category", params.category);
    return request<AnalyticsDashboardOut>(`/analytics/dashboard?${qs.toString()}`);
  },

  getAnalyticsDrilldown: (params: {
    workspace_id: string;
    date_from?: string;
    date_to?: string;
    region?: string;
    channel?: string;
    category?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams({ workspace_id: params.workspace_id });
    if (params.date_from) qs.set("date_from", params.date_from);
    if (params.date_to) qs.set("date_to", params.date_to);
    if (params.region) qs.set("region", params.region);
    if (params.channel) qs.set("channel", params.channel);
    if (params.category) qs.set("category", params.category);
    if (params.limit) qs.set("limit", String(params.limit));
    return request<{ total: number; rows: Record<string, unknown>[] }>(`/analytics/drilldown?${qs.toString()}`);
  },

  downloadAnalyticsExport: async (workspaceId: string, format: "csv" | "xlsx") => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/analytics/export?workspace_id=${workspaceId}&format=${format}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) throw new ApiError(res.status, "EXPORT_ERROR", "Export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexora_analytics_export.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  },

  getExchangeRates: () =>
    request<{ base: string; status: "live" | "unavailable"; updated_at: string | null; rates: Record<string, number> }>(
      "/analytics/exchange-rates"
    ),

  listMlDatasets: (workspaceId: string) =>
    request<DatasetOut[]>(`/ml/datasets?workspace_id=${encodeURIComponent(workspaceId)}`),

  getMlUseCases: (datasetId: string) =>
    request<UseCaseReadinessOut[]>(`/ml/use-cases?dataset_id=${datasetId}`),

  trainMlExperiment: (payload: {
    workspace_id: string;
    dataset_id: string;
    use_case: string;
    target_column: string | null;
    features: string[];
    model_name: string;
  }) =>
    request<MlExperimentOut>("/ml/experiments/train", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listMlExperiments: (workspaceId: string) =>
    request<MlExperimentOut[]>(`/ml/experiments?workspace_id=${workspaceId}`),

  listMlModels: (workspaceId: string) =>
    request<MlModelVersionOut[]>(`/ml/models?workspace_id=${workspaceId}`),

  approveMlModel: (modelId: string) =>
    request<MlModelVersionOut>(`/ml/models/${modelId}/approve`, { method: "POST" }),

  predictMlModel: (modelId: string, records: Record<string, unknown>[]) =>
    request<PredictResponseOut>(`/ml/models/${modelId}/predict`, {
      method: "POST",
      body: JSON.stringify({ records }),
    }),

  getCopilotStatus: () => request<CopilotStatusOut>("/copilot/status"),

  listConversations: (workspaceId: string) =>
    request<ConversationOut[]>(`/copilot/conversations?workspace_id=${workspaceId}`),

  createConversation: (workspaceId: string, title = "New Copilot Session") =>
    request<ConversationOut>("/copilot/conversations", {
      method: "POST",
      body: JSON.stringify({ workspace_id: workspaceId, title }),
    }),

  listMessages: (convId: string) =>
    request<CopilotMessageOut[]>(`/copilot/conversations/${convId}/messages`),

  sendMessage: (convId: string, content: string) =>
    request<CopilotMessageOut>(`/copilot/conversations/${convId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),

  deleteConversation: (convId: string) =>
    request<void>(`/copilot/conversations/${convId}`, { method: "DELETE" }),

  listInvestigations: (workspaceId: string) =>
    request<InvestigationOut[]>(`/investigations?workspace_id=${workspaceId}`),

  createInvestigation: (payload: {
    workspace_id: string;
    title: string;
    business_question: string;
    metric_key: string;
    date_from: string;
    date_to: string;
    compare_from: string;
    compare_to: string;
  }) =>
    request<InvestigationOut>("/investigations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listRecommendations: (workspaceId: string) =>
    request<RecommendationOut[]>(`/recommendations?workspace_id=${workspaceId}`),

  createRecommendation: (payload: {
    workspace_id: string;
    investigation_id?: string | null;
    title: string;
    description: string;
    business_area: string;
    priority: string;
    expected_impact_text: string;
    assumptions_text: string;
    owner_name: string;
  }) =>
    request<RecommendationOut>("/recommendations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  decideRecommendation: (recId: string, decision: "approved" | "rejected", decisionNotes = "") =>
    request<RecommendationOut>(`/recommendations/${recId}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, decision_notes: decisionNotes }),
    }),

  listScenarios: (workspaceId: string) =>
    request<ScenarioOut[]>(`/scenarios?workspace_id=${workspaceId}`),

  createScenario: (payload: {
    workspace_id: string;
    name: string;
    price_change_pct: number;
    discount_change_pct: number;
    volume_change_pct: number;
    cost_change_pct: number;
    assumptions_text: string;
  }) =>
    request<ScenarioOut>("/scenarios", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getMonitoringOverview: (workspaceId: string) =>
    request<Record<string, unknown>>(`/monitoring/overview?workspace_id=${workspaceId}`),

  listAlertRules: (workspaceId: string) =>
    request<Record<string, unknown>[]>(`/alerts/rules?workspace_id=${workspaceId}`),

  createAlertRule: (payload: {
    workspace_id: string;
    name: string;
    alert_type: string;
    target_key: string;
    threshold_value?: number | null;
    severity: string;
  }) =>
    request<Record<string, unknown>>("/alerts/rules", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  evaluateAlerts: (workspaceId: string) =>
    request<Record<string, unknown>[]>(`/alerts/evaluate?workspace_id=${workspaceId}`, { method: "POST" }),

  listAlerts: (workspaceId: string) =>
    request<Record<string, unknown>[]>(`/alerts?workspace_id=${workspaceId}`),

  actOnAlert: (alertId: string, action: "acknowledged" | "resolved" | "muted") =>
    request<Record<string, unknown>>(`/alerts/${alertId}/action`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }),

  listReports: (workspaceId: string) =>
    request<Record<string, unknown>[]>(`/reports?workspace_id=${workspaceId}`),

  createReport: (payload: { workspace_id: string; title: string; format: "csv" | "xlsx" }) =>
    request<Record<string, unknown>>("/reports", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  downloadReport: async (reportId: string, title: string, format: string) => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/reports/${reportId}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) throw new ApiError(res.status, "DOWNLOAD_ERROR", "Download failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/\s+/g, "_")}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  },

  getGovernanceCatalog: (workspaceId: string) =>
    request<{
      catalog: Record<string, unknown>[];
      lineage: Record<string, unknown>[];
      glossary: Record<string, unknown>[];
    }>(`/governance/catalog?workspace_id=${workspaceId}`),

  certifyDataset: (
    datasetId: string,
    payload: {
      owner_name: string;
      sensitivity: string;
      certification_status: string;
      retention_days: number;
      description: string;
    }
  ) =>
    request<Record<string, unknown>>(`/governance/datasets/${datasetId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
