export interface User {
  id: string;
  email: string;
  full_name: string;
  avatar_data?: string | null;
  is_active: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
}

export interface Workspace {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  industry: string;
  created_at: string;
}

export interface AuthContextData {
  user: User;
  organization: Organization;
  role: string;
  permissions: string[];
  workspaces: Workspace[];
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_at: string;
  context: AuthContextData;
}

export interface MemberOut {
  user_id: string;
  email: string;
  full_name: string;
  avatar_data?: string | null;
  role: string;
  is_active: boolean;
  joined_at: string;
}

export interface PublicOrganizationOut {
  name: string;
  slug: string;
}

export interface AccessRequestSubmittedOut {
  id: string;
  organization_name: string;
  email: string;
  requested_role: string;
  status: string;
  message: string;
}

export interface AccessRequestOut {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  requested_role: string;
  department_note: string | null;
  avatar_data: string | null;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
}

export interface AuditLogOut {
  id: string;
  organization_id: string;
  workspace_id: string | null;
  user_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  request_id: string | null;
  details_json: string | null;
  created_at: string;
}

export interface HealthResponse {
  status: string;
  database: string;
  timestamp: string;
}

export interface ColumnSchemaOut {
  name: string;
  inferred_type: string;
  nullable: boolean;
  is_inferred: boolean;
}

export interface DataSourceOut {
  id: string;
  organization_id: string;
  workspace_id: string;
  name: string;
  source_type: string;
  status: string;
  config: Record<string, unknown>;
  has_credentials: boolean;
  last_tested_at: string | null;
  last_test_status: string | null;
  last_test_error: string | null;
  last_sync_at: string | null;
  last_sync_status: string | null;
  last_successful_sync_at: string | null;
  dataset_count: number;
  created_at: string;
  updated_at: string;
}

export interface ConnectionTestOut {
  success: boolean;
  message: string;
  discovered_objects: string[];
}

export interface UploadInspectOut {
  upload_id: string;
  original_filename: string;
  source_type: string;
  file_size_bytes: number;
  sheets: string[];
  selected_sheet: string | null;
  detected_delimiter: string | null;
  row_count_estimate: number;
  column_count: number;
  inferred_schema: ColumnSchemaOut[];
  preview_rows: Record<string, unknown>[];
  warnings: string[];
}

export interface DatasetOut {
  id: string;
  organization_id: string;
  workspace_id: string;
  data_source_id: string | null;
  name: string;
  row_count: number;
  column_count: number;
  schema: ColumnSchemaOut[];
  last_ingested_at: string | null;
  created_at: string;
}

export interface DatasetPreviewOut {
  dataset: DatasetOut;
  rows: Record<string, unknown>[];
}

export interface IngestionRunOut {
  id: string;
  organization_id: string;
  workspace_id: string;
  data_source_id: string | null;
  dataset_id: string | null;
  status: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  rows_read: number;
  rows_written: number;
  rows_rejected: number;
  error_summary: string | null;
  created_at: string;
}

export interface ColumnProfileOut {
  name: string;
  inferred_type: string;
  null_count: number;
  null_pct: number;
  unique_count: number;
  invalid_type_count: number;
  min_value: unknown;
  max_value: unknown;
  mean: number | null;
  median: number | null;
  outlier_count: number;
  top_categories: { value: string; count: number }[];
  sample_values: unknown[];
}

export interface DatasetProfileOut {
  id: string;
  dataset_id: string;
  row_count: number;
  column_count: number;
  duplicate_row_count: number;
  is_sampled: boolean;
  source_freshness_at: string | null;
  columns: ColumnProfileOut[];
  created_at: string;
}

export interface QualityRuleOut {
  id: string;
  dataset_id: string;
  name: string;
  rule_type: string;
  column_name: string;
  config: Record<string, unknown>;
  severity: string;
  version: number;
  created_at: string;
}

export interface QualityRunOut {
  id: string;
  dataset_id: string;
  passed_count: number;
  failed_count: number;
  warning_count: number;
  not_evaluated_count: number;
  results: {
    rule_id: string;
    name: string;
    column_name?: string;
    status: string;
    failed_rows: number;
    reason?: string;
  }[];
  created_at: string;
}

export interface MappingItem {
  source_column: string;
  canonical_field: string | null;
  confirmed: boolean;
  reason: string | null;
  ambiguous: boolean;
}

export interface SchemaMappingOut {
  id: string | null;
  dataset_id: string;
  version: number;
  mappings: MappingItem[];
  unmapped_required: string[];
  net_revenue_status: string;
  net_revenue_formula: string | null;
  net_revenue_missing_inputs: string[];
  net_revenue_confirmed: boolean;
  created_at: string | null;
}

export interface PipelineNode {
  id: string;
  type: string;
  label: string;
  config: Record<string, unknown>;
}

export interface PipelineEdge {
  source: string;
  target: string;
}

export interface PipelineOut {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  version: number;
  definition: { nodes: PipelineNode[]; edges: PipelineEdge[] };
  created_at: string;
  updated_at: string;
}

export interface PipelineRunOut {
  id: string;
  pipeline_id: string;
  pipeline_version: number;
  status: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  node_stats: { node_id: string; label: string; type: string; rows_in: number; rows_out: number }[];
  rows_rejected: number;
  error_summary: string | null;
}

export interface CuratedDatasetOut {
  id: string;
  pipeline_id: string;
  pipeline_run_id: string;
  name: string;
  layer: string;
  row_count: number;
  column_count: number;
  columns: { name: string; inferred_type: string }[];
  lineage: Record<string, unknown>;
  created_at: string;
}

export interface ComputedMetricOut {
  metric_key: string;
  name: string;
  status: "available" | "unavailable";
  value: number | null;
  previous_value: number | null;
  change_pct: number | null;
  unit: string;
  formula: string;
  description: string;
  missing_dependencies: string[];
}

export interface BreakdownPoint {
  dimension: string;
  gross_revenue: number | null;
  net_revenue: number | null;
  orders: number;
}

export interface AnalyticsDashboardOut {
  dataset_id: string | null;
  dataset_name: string | null;
  data_freshness_at: string | null;
  record_count: number;
  available_dimensions: Record<string, string[]>;
  kpis: ComputedMetricOut[];
  time_series: { date: string; gross_revenue?: number; net_revenue?: number; orders?: number }[];
  by_category: BreakdownPoint[];
  by_region: BreakdownPoint[];
  by_channel: BreakdownPoint[];
  top_products: BreakdownPoint[];
  domain_availability: Record<string, { available: boolean; missing: string[] }>;
}

export interface UseCaseReadinessOut {
  use_case: string;
  label: string;
  problem_type: string;
  ready: boolean;
  missing_requirements: string[];
  recommended_target: string | null;
  recommended_features: string[];
}

export interface MlExperimentOut {
  id: string;
  dataset_id: string;
  use_case: string;
  problem_type: string;
  target_column: string | null;
  features: string[];
  status: string;
  readiness: Record<string, unknown>;
  baseline_metrics: Record<string, unknown>;
  candidate_metrics: Record<string, unknown>;
  feature_importance: { feature: string; importance: number }[];
  limitations_text: string;
  created_at: string;
}

export interface MlModelVersionOut {
  id: string;
  experiment_id: string;
  name: string;
  version: number;
  use_case: string;
  problem_type: string;
  algorithm: string;
  target_column: string | null;
  features: string[];
  metrics: Record<string, unknown>;
  approval_status: string;
  model_card: Record<string, unknown>;
  created_at: string;
}

export interface PredictResponseOut {
  model_id: string;
  model_name: string;
  version: number;
  is_estimate: boolean;
  predictions: { row_index: number; predicted_value: number; interval_low?: number; interval_high?: number }[];
  uncertainty_note: string;
}

export interface CopilotStatusOut {
  provider: string;
  external_llm_configured: boolean;
  mode: string;
  note: string;
}

export interface ConversationOut {
  id: string;
  workspace_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface CopilotMessageOut {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  evidence: {
    dataset_name?: string;
    data_freshness_at?: string;
    metric_formula?: string;
    sql_executed?: string;
    table_rows?: Record<string, unknown>[];
    chart_data?: Record<string, unknown>[];
    suggested_followups?: string[];
    assumptions_limitations?: string[];
  } | null;
  tool_calls: { tool: string; status: string }[];
  created_at: string;
}

export interface InvestigationOut {
  id: string;
  workspace_id: string;
  title: string;
  business_question: string;
  metric_key: string;
  date_from: string;
  date_to: string;
  compare_from: string;
  compare_to: string;
  observed_change: {
    metric_key?: string;
    baseline_total?: number;
    current_total?: number;
    delta?: number;
    delta_pct?: number | null;
    status?: string;
    reason?: string;
  };
  contributing_segments: {
    dimension: string;
    segment: string;
    baseline: number;
    current: number;
    delta: number;
    contribution_pct: number;
  }[];
  statistical_summary: Record<string, unknown>;
  limitations_text: string;
  confidence_label: string;
  analyst_notes: string;
  status: string;
  created_at: string;
}

export interface RecommendationOut {
  id: string;
  workspace_id: string;
  investigation_id: string | null;
  title: string;
  description: string;
  business_area: string;
  priority: string;
  expected_impact_text: string;
  assumptions_text: string;
  confidence_label: string;
  owner_name: string;
  due_date: string | null;
  approval_status: string;
  execution_status: string;
  approved_by: string | null;
  approved_at: string | null;
  decision_notes: string | null;
  created_at: string;
}

export interface ScenarioOut {
  id: string;
  workspace_id: string;
  name: string;
  method_label: string;
  inputs: Record<string, number>;
  baseline: Record<string, number | null>;
  projected: Record<string, number | null>;
  assumptions_text: string;
  created_at: string;
}
