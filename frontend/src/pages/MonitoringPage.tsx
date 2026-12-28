import React, { useCallback, useEffect, useState } from "react";
import { BellRing, Check, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../services/api";
import { Badge, Button, Card, ErrorState, Input, Select, Skeleton } from "../components/ui/Primitives";

export function MonitoringPage() {
  const { activeWorkspace } = useAuth();
  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [rules, setRules] = useState<Record<string, any>[]>([]);
  const [alerts, setAlerts] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [ruleName, setRuleName] = useState("");
  const [alertType, setAlertType] = useState("kpi_threshold");
  const [targetKey, setTargetKey] = useState("gross_revenue");
  const [threshold, setThreshold] = useState("1000");

  const loadAll = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const [ov, r, al] = await Promise.all([
        api.getMonitoringOverview(activeWorkspace.id),
        api.listAlertRules(activeWorkspace.id),
        api.listAlerts(activeWorkspace.id),
      ]);
      setOverview(ov);
      setRules(r);
      setAlerts(al);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load monitoring");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await api.createAlertRule({
      workspace_id: activeWorkspace.id,
      name: ruleName,
      alert_type: alertType,
      target_key: targetKey,
      threshold_value: alertType === "kpi_threshold" ? Number(threshold) : null,
      severity: "warning",
    });
    setRuleName("");
    await loadAll();
  };

  const handleEvaluate = async () => {
    if (!activeWorkspace) return;
    await api.evaluateAlerts(activeWorkspace.id);
    await loadAll();
  };

  const handleAlertAction = async (id: string, action: "acknowledged" | "resolved" | "muted") => {
    await api.actOnAlert(id, action);
    await loadAll();
  };

  if (loading) return <Skeleton className="h-56 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Operational Health
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Monitoring &amp; <span className="font-editorial font-normal italic gradient-text">alerts</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {overview?.notification_channel}
          </p>
        </div>
        <Button onClick={() => void handleEvaluate()}>
          <RefreshCw className="h-4 w-4" />
          Evaluate Alert Rules
        </Button>
      </div>

      {overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <div className="text-xs text-[var(--text-muted)]">Data Sources</div>
            <div className="mt-1 text-lg font-semibold">
              {overview.data_sources.active} active / {overview.data_sources.total} total
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-[var(--text-muted)]">Ingestion Health</div>
            <div className="mt-1 text-lg font-semibold">
              {overview.ingestion.failed_runs} failed ({overview.ingestion.recent_runs} recent)
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-[var(--text-muted)]">ETL Pipelines</div>
            <div className="mt-1 text-lg font-semibold">
              {overview.pipelines.total_rejected_rows} rejected rows
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-[var(--text-muted)]">Model Drift</div>
            <div className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400">
              {overview.models.drift_monitoring}
            </div>
          </Card>
        </div>
      )}

      <Card className="p-5">
        <h3 className="text-sm font-semibold">Create Alert Rule ({rules.length})</h3>
        <form onSubmit={handleAddRule} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input placeholder="Rule name" required value={ruleName} onChange={(e) => setRuleName(e.target.value)} />
          <Select value={alertType} onChange={(e) => setAlertType(e.target.value)}>
            <option value="kpi_threshold">KPI Threshold</option>
            <option value="ingestion_failure">Ingestion Failure</option>
            <option value="quality_failure">Quality Failure</option>
          </Select>
          <Input placeholder="Target key" required value={targetKey} onChange={(e) => setTargetKey(e.target.value)} />
          <Input
            placeholder="Threshold"
            type="number"
            disabled={alertType !== "kpi_threshold"}
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
          <Button type="submit">
            <Plus className="h-4 w-4" />
            Add Rule
          </Button>
        </form>
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2">
          <BellRing className="h-4 w-4 text-amber-500" />
          <h3 className="text-sm font-semibold">Alert Events ({alerts.length})</h3>
        </div>
        {alerts.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No alert events triggered.</p>
        ) : (
          <div className="space-y-2">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
              >
                <div>
                  <Badge tone={a.severity === "critical" ? "danger" : "warning"}>{a.severity}</Badge>{" "}
                  <span className="ml-1 font-medium">{a.message}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={a.status === "resolved" ? "success" : "neutral"}>{a.status}</Badge>
                  {a.status === "open" && (
                    <Button variant="secondary" onClick={() => void handleAlertAction(a.id, "resolved")}>
                      <Check className="h-3.5 w-3.5" />
                      Resolve
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
