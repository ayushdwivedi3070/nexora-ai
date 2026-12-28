import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Play, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../services/api";
import type {
  CuratedDatasetOut,
  DatasetOut,
  DatasetProfileOut,
  MappingItem,
  PipelineNode,
  PipelineOut,
  PipelineRunOut,
  QualityRuleOut,
  QualityRunOut,
  SchemaMappingOut,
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

const CANONICAL_OPTIONS = [
  "",
  "order_id",
  "order_date",
  "customer_id",
  "product_id",
  "category",
  "region",
  "channel",
  "quantity",
  "unit_price",
  "gross_revenue",
  "discount_amount",
  "refund_amount",
  "cogs",
  "net_revenue",
];

export function DataEngineeringPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const canWrite = hasPermission("data_engineering:write");

  const [tab, setTab] = useState<"profile" | "mapping" | "pipelines" | "curated">("profile");
  const [datasets, setDatasets] = useState<DatasetOut[]>([]);
  const [selectedDsId, setSelectedDsId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Profile & Quality
  const [profile, setProfile] = useState<DatasetProfileOut | null>(null);
  const [rules, setRules] = useState<QualityRuleOut[]>([]);
  const [qRuns, setQRuns] = useState<QualityRunOut[]>([]);
  const [ruleName, setRuleName] = useState("");
  const [ruleCol, setRuleCol] = useState("");
  const [ruleType, setRuleType] = useState("not_null");

  // Mapping
  const [mapping, setMapping] = useState<SchemaMappingOut | null>(null);
  const [mappingItems, setMappingItems] = useState<MappingItem[]>([]);
  const [netFormula, setNetFormula] = useState("");
  const [netConfirmed, setNetConfirmed] = useState(false);

  // Pipelines & Curated
  const [pipelines, setPipelines] = useState<PipelineOut[]>([]);
  const [curated, setCurated] = useState<CuratedDatasetOut[]>([]);
  const [pipeName, setPipeName] = useState("");
  const [dedup, setDedup] = useState(true);
  const [reqCol, setReqCol] = useState("");
  const [calcCol, setCalcCol] = useState("");
  const [calcExpr, setCalcExpr] = useState("");
  const [destLayer, setDestLayer] = useState<"silver" | "gold">("silver");
  const [destName, setDestName] = useState("");
  const [lastRun, setLastRun] = useState<PipelineRunOut | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const [ds, pipes, cur] = await Promise.all([
        api.listDatasets(activeWorkspace.id),
        api.listPipelines(activeWorkspace.id),
        api.listCuratedDatasets(activeWorkspace.id),
      ]);
      setDatasets(ds);
      setPipelines(pipes);
      setCurated(cur);
      if (ds.length > 0 && !ds.some((d) => d.id === selectedDsId)) {
        setSelectedDsId(ds[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load Data Engineering workspace");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, selectedDsId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const loadDatasetDetails = useCallback(async () => {
    if (!selectedDsId) return;
    try {
      const [p, r, qr, m] = await Promise.all([
        api.getProfile(selectedDsId),
        api.listQualityRules(selectedDsId),
        api.listQualityRuns(selectedDsId),
        api.getMapping(selectedDsId),
      ]);
      setProfile(p);
      setRules(r);
      setQRuns(qr);
      setMapping(m);
      setMappingItems(m.mappings);
      const mappedCanonical = new Set(m.mappings.map((item) => item.canonical_field).filter(Boolean));
      let autoFormula = m.net_revenue_formula ?? "";
      if (!autoFormula && !mappedCanonical.has("net_revenue") && mappedCanonical.has("gross_revenue")) {
        const parts = ["gross_revenue"];
        if (mappedCanonical.has("discount_amount")) parts.push("discount_amount");
        if (mappedCanonical.has("refund_amount")) parts.push("refund_amount");
        autoFormula = parts.join(" - ");
      }
      setNetFormula(autoFormula);
      setNetConfirmed(m.net_revenue_confirmed);
      if (m.mappings.length > 0 && !ruleCol) {
        setRuleCol(m.mappings[0].source_column);
      }
    } catch (err) {
      setBanner({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Failed to load dataset metadata",
      });
    }
  }, [selectedDsId, ruleCol]);

  useEffect(() => {
    void loadDatasetDetails();
  }, [loadDatasetDetails]);

  const handleGenerateProfile = async () => {
    if (!selectedDsId) return;
    setBanner(null);
    const p = await api.generateProfile(selectedDsId);
    setProfile(p);
    setBanner({ tone: "success", text: `Profiled ${p.row_count} rows across ${p.column_count} columns.` });
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDsId) return;
    await api.createQualityRule(selectedDsId, {
      name: ruleName,
      rule_type: ruleType,
      column_name: ruleCol,
      severity: "error",
    });
    setRuleName("");
    await loadDatasetDetails();
  };

  const handleRunQuality = async () => {
    if (!selectedDsId) return;
    const res = await api.runQualityChecks(selectedDsId);
    setBanner({
      tone: res.failed_count === 0 ? "success" : "danger",
      text: `Quality Run: ${res.passed_count} passed, ${res.failed_count} failed, ${res.warning_count} warnings.`,
    });
    await loadDatasetDetails();
  };

  const handleSaveMapping = async () => {
    if (!selectedDsId) return;
    const res = await api.saveMapping(selectedDsId, {
      mappings: mappingItems,
      net_revenue_formula: netFormula || null,
      net_revenue_confirmed: netConfirmed,
    });
    setMapping(res);
    setBanner({
      tone: "success",
      text: `Saved mapping v${res.version}. Net revenue status: ${res.net_revenue_status}.`,
    });
  };

  const handleCreatePipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !selectedDsId) return;
    const nodes: PipelineNode[] = [
      { id: "n1", type: "source", label: "Bronze Source", config: { dataset_id: selectedDsId } },
      { id: "n2", type: "clean", label: "Clean & Trim", config: { trim_whitespace: true, drop_duplicates: dedup } },
    ];
    if (reqCol) {
      nodes.push({ id: "n3", type: "validation", label: "Validate Required", config: { not_null_column: reqCol } });
    }
    if (calcCol && calcExpr) {
      nodes.push({
        id: "n4",
        type: "calculated_field",
        label: `Calc ${calcCol}`,
        config: { output_column: calcCol, expression: calcExpr },
      });
    }
    nodes.push({
      id: "n5",
      type: "destination",
      label: `${destLayer.toUpperCase()} Output`,
      config: { dataset_name: destName || `${pipeName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`, layer: destLayer },
    });

    const edges = nodes.slice(0, -1).map((n, i) => ({ source: n.id, target: nodes[i + 1].id }));
    await api.createPipeline({
      workspace_id: activeWorkspace.id,
      name: pipeName,
      definition: { nodes, edges },
    });
    setPipeName("");
    setBanner({ tone: "success", text: "Pipeline created and validated." });
    await loadWorkspaceData();
  };

  const handleExecutePipeline = async (pid: string) => {
    const run = await api.executePipeline(pid);
    setLastRun(run);
    setBanner({
      tone: run.status === "succeeded" ? "success" : "danger",
      text: `Pipeline ${run.status} in ${run.duration_ms ?? 0} ms (rejected rows: ${run.rows_rejected}).`,
    });
    await loadWorkspaceData();
  };

  if (loading) return <Skeleton className="h-56 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadWorkspaceData} />;
  if (datasets.length === 0) {
    return (
      <EmptyState
        title="No Bronze Datasets Available"
        description="Upload a CSV or Excel dataset in Data Sources before profiling, mapping schemas, or building ETL pipelines."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Pipeline Studio
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Data <span className="font-editorial font-normal italic gradient-text">engineering</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Profile Bronze datasets, enforce quality rules, map canonical schemas, and run Bronze → Silver/Gold pipelines.
          </p>
        </div>
        <div className="w-64">
          <Select
            aria-label="Active dataset"
            value={selectedDsId}
            onChange={(e) => setSelectedDsId(e.target.value)}
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.row_count} rows)
              </option>
            ))}
          </Select>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            banner.tone === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant={tab === "profile" ? "primary" : "secondary"} onClick={() => setTab("profile")}>
          Profile &amp; Quality
        </Button>
        <Button variant={tab === "mapping" ? "primary" : "secondary"} onClick={() => setTab("mapping")}>
          Schema Mapping &amp; Net Revenue
        </Button>
        <Button variant={tab === "pipelines" ? "primary" : "secondary"} onClick={() => setTab("pipelines")}>
          ETL Pipeline Studio ({pipelines.length})
        </Button>
        <Button variant={tab === "curated" ? "primary" : "secondary"} onClick={() => setTab("curated")}>
          Silver / Gold Outputs ({curated.length})
        </Button>
      </div>

      {tab === "profile" && (
        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Dataset Profile</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {profile
                    ? `${profile.row_count} rows • ${profile.column_count} cols • ${profile.duplicate_row_count} duplicate rows`
                    : "No profile generated yet."}
                </p>
              </div>
              {canWrite && (
                <Button onClick={() => void handleGenerateProfile()}>
                  <RefreshCw className="h-4 w-4" />
                  Run Profiler
                </Button>
              )}
            </div>

            {profile && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-3 py-2">Column</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Null %</th>
                      <th className="px-3 py-2">Unique</th>
                      <th className="px-3 py-2">Min / Max</th>
                      <th className="px-3 py-2">Mean / Median</th>
                      <th className="px-3 py-2">Outliers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {profile.columns.map((c) => (
                      <tr key={c.name}>
                        <td className="px-3 py-2 font-medium">{c.name}</td>
                        <td className="px-3 py-2">
                          <Badge tone="info">{c.inferred_type}</Badge>
                        </td>
                        <td className="px-3 py-2">{c.null_pct}%</td>
                        <td className="px-3 py-2">{c.unique_count}</td>
                        <td className="px-3 py-2">
                          {c.min_value !== null ? `${c.min_value} → ${c.max_value}` : "-"}
                        </td>
                        <td className="px-3 py-2">
                          {c.mean !== null ? `${c.mean} / ${c.median}` : "-"}
                        </td>
                        <td className="px-3 py-2">{c.outlier_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">Data Quality Rules ({rules.length})</h3>
              {canWrite && rules.length > 0 && (
                <Button variant="secondary" onClick={() => void handleRunQuality()}>
                  <Play className="h-4 w-4" />
                  Execute Rules
                </Button>
              )}
            </div>

            {canWrite && (
              <form onSubmit={handleAddRule} className="mt-4 grid gap-3 sm:grid-cols-4">
                <Input placeholder="Rule name" required value={ruleName} onChange={(e) => setRuleName(e.target.value)} />
                <Select value={ruleCol} onChange={(e) => setRuleCol(e.target.value)}>
                  {datasets
                    .find((d) => d.id === selectedDsId)
                    ?.schema.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                </Select>
                <Select value={ruleType} onChange={(e) => setRuleType(e.target.value)}>
                  <option value="not_null">Not Null</option>
                  <option value="unique">Unique</option>
                  <option value="date_valid">Valid Date</option>
                </Select>
                <Button type="submit">
                  <Plus className="h-4 w-4" />
                  Add Rule
                </Button>
              </form>
            )}

            {qRuns.length > 0 && (
              <div className="mt-4 space-y-2">
                <div className="text-xs font-medium text-[var(--text-secondary)]">
                  Latest Quality Run: {qRuns[0].passed_count} passed • {qRuns[0].failed_count} failed
                </div>
                {qRuns[0].results.map((r) => (
                  <div
                    key={r.rule_id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs"
                  >
                    <span>
                      <strong>{r.name}</strong> ({r.column_name})
                    </span>
                    <Badge tone={r.status === "passed" ? "success" : "danger"}>
                      {r.status} ({r.failed_rows} failing rows)
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "mapping" && mapping && (
        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Net Revenue Readiness</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  NEXORA AI never invents net revenue or silently equates it with gross sales.
                </p>
              </div>
              <Badge
                tone={
                  mapping.net_revenue_status.startsWith("available")
                    ? "success"
                    : mapping.net_revenue_status === "confirmation_required"
                      ? "warning"
                      : "danger"
                }
              >
                {mapping.net_revenue_status}
              </Badge>
            </div>
            {mapping.net_revenue_missing_inputs.length > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Missing: {mapping.net_revenue_missing_inputs.join(", ")}</span>
              </div>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Input
                label="Approved Net Revenue Formula (if derived)"
                placeholder="gross_revenue - discount_amount - refund_amount"
                value={netFormula}
                onChange={(e) => setNetFormula(e.target.value)}
              />
              <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={netConfirmed}
                  onChange={(e) => setNetConfirmed(e.target.checked)}
                />
                Confirm accounting definition &amp; formula
              </label>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
              <h3 className="text-sm font-semibold">Canonical Field Mapping (v{mapping.version})</h3>
              {canWrite && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() =>
                      setMappingItems((prev) =>
                        prev.map((item) => (item.canonical_field ? { ...item, confirmed: true } : item))
                      )
                    }
                  >
                    Confirm All Suggested
                  </Button>
                  <Button onClick={() => void handleSaveMapping()}>
                    <ShieldCheck className="h-4 w-4" />
                    Save &amp; Confirm Mapping
                  </Button>
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-surface-muted)]">
                  <tr>
                    <th className="px-4 py-2.5">Source Column</th>
                    <th className="px-4 py-2.5">Canonical Field</th>
                    <th className="px-4 py-2.5">Suggestion Reason</th>
                    <th className="px-4 py-2.5">Confirmed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {mappingItems.map((item, idx) => (
                    <tr key={item.source_column}>
                      <td className="px-4 py-2 font-medium">{item.source_column}</td>
                      <td className="px-4 py-2">
                        <select
                          value={item.canonical_field ?? ""}
                          onChange={(e) => {
                            const next = [...mappingItems];
                            next[idx] = { ...item, canonical_field: e.target.value || null };
                            setMappingItems(next);
                          }}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1"
                        >
                          {CANONICAL_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt || "-- Unmapped --"}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2 text-[var(--text-muted)]">{item.reason ?? "-"}</td>
                      <td className="px-4 py-2">
                        <input
                          type="checkbox"
                          checked={item.confirmed}
                          onChange={(e) => {
                            const next = [...mappingItems];
                            next[idx] = { ...item, confirmed: e.target.checked };
                            setMappingItems(next);
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === "pipelines" && (
        <div className="space-y-6">
          {canWrite && (
            <Card className="p-5">
              <h3 className="text-sm font-semibold">Build ETL Pipeline</h3>
              <form onSubmit={handleCreatePipeline} className="mt-4 grid gap-3 sm:grid-cols-3">
                <Input label="Pipeline Name" required value={pipeName} onChange={(e) => setPipeName(e.target.value)} />
                <Input label="Quarantine Null Column (Optional)" placeholder="order_id" value={reqCol} onChange={(e) => setReqCol(e.target.value)} />
                <Select label="Destination Layer" value={destLayer} onChange={(e) => setDestLayer(e.target.value as "silver" | "gold")}>
                  <option value="silver">Silver (Cleaned)</option>
                  <option value="gold">Gold (Business-Ready)</option>
                </Select>
                <Input label="Calculated Column (Optional)" placeholder="net_sales" value={calcCol} onChange={(e) => setCalcCol(e.target.value)} />
                <Input label="Safe Expression (Optional)" placeholder="gross_sales - discount - refund" value={calcExpr} onChange={(e) => setCalcExpr(e.target.value)} />
                <Input label="Output Dataset Name" placeholder="silver_sales" value={destName} onChange={(e) => setDestName(e.target.value)} />
                <label className="flex items-center gap-2 text-xs sm:col-span-2">
                  <input type="checkbox" checked={dedup} onChange={(e) => setDedup(e.target.checked)} />
                  Trim whitespace &amp; deduplicate exact rows
                </label>
                <div className="flex justify-end">
                  <Button type="submit">Create Pipeline</Button>
                </div>
              </form>
            </Card>
          )}

          <div className="grid gap-4">
            {pipelines.map((p) => (
              <Card key={p.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold">
                      {p.name} <Badge tone="neutral">v{p.version}</Badge>
                    </h4>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                      {p.definition.nodes.map((n, i) => (
                        <span key={n.id} className="inline-flex items-center gap-1.5">
                          <Badge tone="info">{n.label}</Badge>
                          {i < p.definition.nodes.length - 1 && <span>→</span>}
                        </span>
                      ))}
                    </div>
                  </div>
                  {canWrite && (
                    <Button onClick={() => void handleExecutePipeline(p.id)}>
                      <Play className="h-4 w-4" />
                      Execute
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {lastRun && (
            <Card className="p-5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Latest Run ({lastRun.status}) — {lastRun.duration_ms ?? 0} ms • Rejected: {lastRun.rows_rejected}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {lastRun.node_stats.map((ns) => (
                  <Badge key={ns.node_id} tone="neutral">
                    {ns.label}: {ns.rows_in} → {ns.rows_out} rows
                  </Badge>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === "curated" && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--bg-surface-muted)] text-xs text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Curated Dataset</th>
                  <th className="px-4 py-3 font-medium">Layer</th>
                  <th className="px-4 py-3 font-medium">Rows / Cols</th>
                  <th className="px-4 py-3 font-medium">Source Lineage</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {curated.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-medium">{c.name}</td>
                    <td className="px-4 py-3">
                      <Badge tone={c.layer === "gold" ? "warning" : "info"}>{c.layer.toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {c.row_count} rows • {c.column_count} cols
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)]">
                      v{String(c.lineage.pipeline_version ?? 1)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {new Date(c.created_at).toLocaleString()}
                    </td>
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
