import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Globe,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../services/api";
import type {
  DataSourceOut,
  DatasetOut,
  DatasetPreviewOut,
  IngestionRunOut,
  UploadInspectOut,
} from "../types/platform";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
} from "../components/ui/Primitives";

export function DataSourcesPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const canWrite = hasPermission("data_sources:write");

  const [tab, setTab] = useState<"sources" | "datasets" | "runs">("sources");
  const [search, setSearch] = useState("");
  const [sources, setSources] = useState<DataSourceOut[]>([]);
  const [datasets, setDatasets] = useState<DatasetOut[]>([]);
  const [runs, setRuns] = useState<IngestionRunOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Add Source / Upload Wizard State
  const [showAdd, setShowAdd] = useState(false);
  const [addMode, setAddMode] = useState<"upload" | "postgresql" | "rest_api" | "gsheets">("upload");

  // Upload wizard state
  const [inspectData, setInspectData] = useState<UploadInspectOut | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [sourceName, setSourceName] = useState("");
  const [datasetName, setDatasetName] = useState("");
  const [selectedSheet, setSelectedSheet] = useState<string | null>(null);
  const [hasHeader, setHasHeader] = useState(true);

  // DB / REST connector state
  const [connName, setConnName] = useState("");
  const [pgHost, setPgHost] = useState("");
  const [pgPort, setPgPort] = useState("5432");
  const [pgDb, setPgDb] = useState("");
  const [pgUser, setPgUser] = useState("");
  const [pgPass, setPgPass] = useState("");
  const [restUrl, setRestUrl] = useState("");
  const [restToken, setRestToken] = useState("");

  // Dataset Preview Modal
  const [preview, setPreview] = useState<DatasetPreviewOut | null>(null);

  const loadAll = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const [s, d, r] = await Promise.all([
        api.listDataSources(activeWorkspace.id, search || undefined),
        api.listDatasets(activeWorkspace.id),
        api.listIngestionRuns(activeWorkspace.id),
      ]);
      setSources(s);
      setDatasets(d);
      setRuns(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load data sources");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, search]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleFileSelect = async (file: File) => {
    if (!activeWorkspace) return;
    setUploadBusy(true);
    setActionBanner(null);
    try {
      const inspected = await api.inspectUpload(activeWorkspace.id, file, hasHeader);
      setInspectData(inspected);
      setSelectedSheet(inspected.selected_sheet);
      const base = file.name.replace(/\.[^.]+$/, "");
      setSourceName(base);
      setDatasetName(base.toLowerCase().replace(/[^a-z0-9]+/g, "_"));
    } catch (err) {
      setActionBanner({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "File inspection failed",
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleSheetOrHeaderChange = async (nextSheet: string | null, nextHeader: boolean) => {
    if (!inspectData) return;
    setSelectedSheet(nextSheet);
    setHasHeader(nextHeader);
    setUploadBusy(true);
    try {
      const updated = await api.repreviewUpload(inspectData.upload_id, nextSheet, nextHeader);
      setInspectData(updated);
    } catch (err) {
      setActionBanner({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Failed to refresh preview",
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleConfirmIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !inspectData) return;
    setUploadBusy(true);
    setActionBanner(null);
    try {
      const run = await api.ingestUpload(inspectData.upload_id, {
        workspace_id: activeWorkspace.id,
        source_name: sourceName,
        dataset_name: datasetName,
        sheet_name: selectedSheet,
        has_header: hasHeader,
        mode: "new",
      });
      setActionBanner({
        tone: "success",
        text: `Ingested ${run.rows_written} rows into '${datasetName}' (${run.duration_ms ?? 0} ms).`,
      });
      setInspectData(null);
      setShowAdd(false);
      await loadAll();
    } catch (err) {
      setActionBanner({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Ingestion failed",
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleCreateConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    setActionBanner(null);
    try {
      if (addMode === "postgresql") {
        await api.createDataSource({
          workspace_id: activeWorkspace.id,
          name: connName,
          source_type: "postgresql",
          config: { host: pgHost, port: Number(pgPort) || 5432, database: pgDb },
          credentials: { username: pgUser, password: pgPass },
        });
      } else if (addMode === "rest_api") {
        await api.createDataSource({
          workspace_id: activeWorkspace.id,
          name: connName,
          source_type: "rest_api",
          config: { base_url: restUrl },
          credentials: restToken ? { bearer_token: restToken } : {},
        });
      }
      setShowAdd(false);
      setConnName("");
      setPgPass("");
      setRestToken("");
      setActionBanner({ tone: "success", text: "Connection saved. Credentials are encrypted and masked." });
      await loadAll();
    } catch (err) {
      setActionBanner({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Failed to save connector",
      });
    }
  };

  const handleTest = async (id: string) => {
    setActionBanner(null);
    try {
      const res = await api.testDataSource(id);
      setActionBanner({ tone: res.success ? "success" : "danger", text: res.message });
      await loadAll();
    } catch (err) {
      setActionBanner({ tone: "danger", text: err instanceof ApiError ? err.message : "Test failed" });
    }
  };

  const handleTogglePause = async (ds: DataSourceOut) => {
    const next = ds.status === "paused" ? "active" : "paused";
    await api.updateDataSource(ds.id, { status: next });
    await loadAll();
  };

  const handleDelete = async (id: string) => {
    await api.deleteDataSource(id);
    await loadAll();
  };

  const openDatasetPreview = async (datasetId: string) => {
    const res = await api.previewDataset(datasetId, 25);
    setPreview(res);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Data Connectors
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Data <span className="font-editorial font-normal italic gradient-text">sources</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Connect business files, databases, and APIs for{" "}
            <span className="font-medium text-[var(--text-primary)]">{activeWorkspace?.name}</span>.
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => setShowAdd((s) => !s)}>
            <Plus className="h-4 w-4" />
            {showAdd ? "Close Wizard" : "Add Data Source"}
          </Button>
        )}
      </div>

      {actionBanner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            actionBanner.tone === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {actionBanner.text}
        </div>
      )}

      {/* Add Source / Upload Wizard */}
      {showAdd && canWrite && (
        <Card className="p-6">
          <div className="mb-5 flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-4">
            <Button
              variant={addMode === "upload" ? "primary" : "secondary"}
              onClick={() => setAddMode("upload")}
            >
              <Upload className="h-4 w-4" />
              CSV / Excel Upload
            </Button>
            <Button
              variant={addMode === "postgresql" ? "primary" : "secondary"}
              onClick={() => setAddMode("postgresql")}
            >
              <Database className="h-4 w-4" />
              PostgreSQL
            </Button>
            <Button
              variant={addMode === "rest_api" ? "primary" : "secondary"}
              onClick={() => setAddMode("rest_api")}
            >
              <Globe className="h-4 w-4" />
              REST API
            </Button>
            <Button
              variant={addMode === "gsheets" ? "primary" : "secondary"}
              onClick={() => setAddMode("gsheets")}
            >
              <FileSpreadsheet className="h-4 w-4" />
              Google Sheets
            </Button>
          </div>

          {addMode === "upload" && (
            <div className="space-y-5">
              {!inspectData ? (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-muted)] px-6 py-10 text-center hover:border-[var(--accent-primary)]">
                  <Upload className="mb-2 h-8 w-8 text-[var(--accent-primary)]" />
                  <span className="text-sm font-medium">
                    {uploadBusy ? "Inspecting file..." : "Select a .csv or .xlsx file (max 25 MB)"}
                  </span>
                  <span className="mt-1 text-xs text-[var(--text-muted)]">
                    Schema types are inferred and bounded previewed before ingestion
                  </span>
                  <input
                    type="file"
                    accept=".csv,.xlsx"
                    className="hidden"
                    disabled={uploadBusy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFileSelect(f);
                    }}
                  />
                </label>
              ) : (
                <form onSubmit={handleConfirmIngest} className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--bg-surface-muted)] p-3 text-xs">
                    <div>
                      <span className="font-semibold">{inspectData.original_filename}</span> •{" "}
                      {inspectData.row_count_estimate} rows • {inspectData.column_count} columns
                    </div>
                    <Button type="button" variant="ghost" onClick={() => setInspectData(null)}>
                      Choose another file
                    </Button>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Input
                      label="Source Name"
                      required
                      value={sourceName}
                      onChange={(e) => setSourceName(e.target.value)}
                    />
                    <Input
                      label="Dataset Name"
                      required
                      value={datasetName}
                      onChange={(e) => setDatasetName(e.target.value)}
                    />
                    {inspectData.sheets.length > 0 && (
                      <Select
                        label="Excel Sheet"
                        value={selectedSheet ?? ""}
                        onChange={(e) => void handleSheetOrHeaderChange(e.target.value, hasHeader)}
                      >
                        {inspectData.sheets.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </Select>
                    )}
                    <Select
                      label="Header Row"
                      value={String(hasHeader)}
                      onChange={(e) => void handleSheetOrHeaderChange(selectedSheet, e.target.value === "true")}
                    >
                      <option value="true">First row is header</option>
                      <option value="false">No header row</option>
                    </Select>
                  </div>

                  {inspectData.warnings.length > 0 && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                      {inspectData.warnings.join(" ")}
                    </div>
                  )}

                  {/* Inferred Schema Preview */}
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Inferred Schema
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {inspectData.inferred_schema.map((col) => (
                        <Badge key={col.name} tone="info">
                          {col.name}: {col.inferred_type} (inferred)
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {/* Sample Rows */}
                  <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                        <tr>
                          {inspectData.inferred_schema.map((col) => (
                            <th key={col.name} className="px-3 py-2 font-medium">
                              {col.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {inspectData.preview_rows.slice(0, 8).map((row, idx) => (
                          <tr key={idx}>
                            {inspectData.inferred_schema.map((col) => (
                              <td key={col.name} className="px-3 py-1.5 whitespace-nowrap">
                                {String(row[col.name] ?? "")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button type="submit" disabled={uploadBusy}>
                      <CheckCircle2 className="h-4 w-4" />
                      {uploadBusy ? "Ingesting..." : "Confirm & Ingest"}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {addMode === "postgresql" && (
            <form onSubmit={handleCreateConnector} className="grid gap-4 sm:grid-cols-2">
              <Input label="Connection Name" required value={connName} onChange={(e) => setConnName(e.target.value)} />
              <Input label="Host" required placeholder="db.example.com" value={pgHost} onChange={(e) => setPgHost(e.target.value)} />
              <Input label="Port" type="number" required value={pgPort} onChange={(e) => setPgPort(e.target.value)} />
              <Input label="Database" required value={pgDb} onChange={(e) => setPgDb(e.target.value)} />
              <Input label="Read-Only Username" required value={pgUser} onChange={(e) => setPgUser(e.target.value)} />
              <Input label="Password" type="password" required value={pgPass} onChange={(e) => setPgPass(e.target.value)} />
              <div className="sm:col-span-2">
                <Button type="submit">Save Encrypted Connection</Button>
              </div>
            </form>
          )}

          {addMode === "rest_api" && (
            <form onSubmit={handleCreateConnector} className="grid gap-4 sm:grid-cols-2">
              <Input label="Connector Name" required value={connName} onChange={(e) => setConnName(e.target.value)} />
              <Input label="Public Base URL (HTTPS)" required placeholder="https://api.example.com/v1/orders" value={restUrl} onChange={(e) => setRestUrl(e.target.value)} />
              <Input label="Bearer Token (Optional)" type="password" value={restToken} onChange={(e) => setRestToken(e.target.value)} />
              <div className="sm:col-span-2">
                <Button type="submit">Save REST Connector</Button>
              </div>
            </form>
          )}

          {addMode === "gsheets" && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
              Google Sheets integration is currently <strong>Unavailable</strong> in this environment because
              OAuth2 client credentials are not configured.
            </div>
          )}
        </Card>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button variant={tab === "sources" ? "primary" : "secondary"} onClick={() => setTab("sources")}>
            Sources ({sources.length})
          </Button>
          <Button variant={tab === "datasets" ? "primary" : "secondary"} onClick={() => setTab("datasets")}>
            Datasets ({datasets.length})
          </Button>
          <Button variant={tab === "runs" ? "primary" : "secondary"} onClick={() => setTab("runs")}>
            Ingestion History ({runs.length})
          </Button>
        </div>

        {tab === "sources" && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="search"
              placeholder="Search sources..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-9 pr-3 text-sm focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        )}
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAll} />
      ) : tab === "sources" ? (
        sources.length === 0 ? (
          <EmptyState
            title="No data sources connected"
            description="Upload a CSV or Excel workbook, or register a PostgreSQL / REST API connection to begin ingesting data."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--bg-surface-muted)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Last Successful Sync</th>
                    <th className="px-4 py-3 font-medium">Datasets</th>
                    {canWrite && <th className="px-4 py-3 font-medium text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {sources.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-medium">{s.name}</td>
                      <td className="px-4 py-3">
                        <Badge tone="neutral">{s.source_type.toUpperCase()}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={s.status === "active" ? "success" : "warning"}>{s.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {s.last_successful_sync_at
                          ? new Date(s.last_successful_sync_at).toLocaleString()
                          : "Never"}
                      </td>
                      <td className="px-4 py-3">{s.dataset_count}</td>
                      {canWrite && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1">
                            <Button variant="ghost" title="Test connection" onClick={() => void handleTest(s.id)}>
                              <RefreshCw className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              title={s.status === "paused" ? "Resume" : "Pause"}
                              onClick={() => void handleTogglePause(s)}
                            >
                              {s.status === "paused" ? (
                                <Play className="h-3.5 w-3.5" />
                              ) : (
                                <Pause className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button variant="ghost" title="Delete" onClick={() => void handleDelete(s.id)}>
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : tab === "datasets" ? (
        datasets.length === 0 ? (
          <EmptyState
            title="No datasets ingested yet"
            description="Ingest a file or sync a data source to view schemas and sample records."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--bg-surface-muted)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Dataset</th>
                    <th className="px-4 py-3 font-medium">Rows</th>
                    <th className="px-4 py-3 font-medium">Columns</th>
                    <th className="px-4 py-3 font-medium">Last Ingested</th>
                    <th className="px-4 py-3 font-medium text-right">Preview</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {datasets.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-3 font-medium">{d.name}</td>
                      <td className="px-4 py-3">{d.row_count.toLocaleString()}</td>
                      <td className="px-4 py-3">{d.column_count}</td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {d.last_ingested_at ? new Date(d.last_ingested_at).toLocaleString() : "-"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="secondary" onClick={() => void openDatasetPreview(d.id)}>
                          Inspect Schema &amp; Rows
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--bg-surface-muted)] text-xs text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Read / Written / Rejected</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium">Started</th>
                  <th className="px-4 py-3 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          r.status === "succeeded"
                            ? "success"
                            : r.status === "failed"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.rows_read} / {r.rows_written} / {r.rows_rejected}
                    </td>
                    <td className="px-4 py-3 text-xs">{r.duration_ms ?? 0} ms</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {new Date(r.started_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">{r.error_summary ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Dataset Preview Panel */}
      {preview && (
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">{preview.dataset.name} — Schema &amp; Sample Rows</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Showing up to 25 bronze rows ({preview.dataset.row_count} total)
              </p>
            </div>
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Close
            </Button>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            {preview.dataset.schema.map((col) => (
              <Badge key={col.name} tone="info">
                {col.name}: {col.inferred_type}
              </Badge>
            ))}
          </div>
          <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-surface-muted)]">
                <tr>
                  {preview.dataset.schema.map((col) => (
                    <th key={col.name} className="px-3 py-2 font-medium">
                      {col.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {preview.rows.map((row, idx) => (
                  <tr key={idx}>
                    {preview.dataset.schema.map((col) => (
                      <td key={col.name} className="px-3 py-1.5 whitespace-nowrap">
                        {String(row[col.name] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
