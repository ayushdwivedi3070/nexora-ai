import React, { useCallback, useEffect, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Package,
  Play,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api, ApiError } from "../services/api";
import type {
  AnalyticsDashboardOut,
  DatasetOut,
  MlExperimentOut,
  MlModelVersionOut,
  PredictResponseOut,
  UseCaseReadinessOut,
} from "../types/platform";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Select, Skeleton } from "../components/ui/Primitives";
import { SalesForecastDashboard } from "../components/ml/SalesForecastDashboard";
import { ProductDemandDashboard } from "../components/ml/ProductDemandDashboard";
import { CustomerSegmentsDashboard } from "../components/ml/CustomerSegmentsDashboard";
import { AnomalyDetectionDashboard } from "../components/ml/AnomalyDetectionDashboard";
import { ChurnPredictionView } from "../components/ml/MlSectionViews";
import { type CurrencyOption, getCurrencyOption } from "../utils/currency";

const USE_CASE_LABELS: Record<string, string> = {
  sales_forecasting: "Sales & Revenue Forecasting",
  demand_forecasting: "Product Demand Forecasting",
  customer_segmentation: "Customer Segmentation",
  anomaly_detection: "Anomaly Detection",
  churn_prediction: "Customer Churn Prediction",
};

const DEFAULT_MODEL_NAMES: Record<string, string> = {
  sales_forecasting: "Retail Revenue Forecaster",
  demand_forecasting: "Product Demand Forecaster",
  customer_segmentation: "Customer Segmenter",
  anomaly_detection: "KPI Anomaly Detector",
};

const FRIENDLY_FIELD_LABELS: Record<string, string> = {
  cogs: "Product Cost (COGS)",
  gross_revenue: "Gross Revenue",
  net_revenue: "Net Revenue",
  discount_amount: "Discount Amount",
  refund_amount: "Refund Amount",
  quantity: "Units Sold (Quantity)",
  unit_price: "Unit Price",
  _day_of_week: "Day of Week",
  _day_of_month: "Day of Month",
  _time_idx: "Time Trend",
};

function friendlyField(name: string): string {
  if (FRIENDLY_FIELD_LABELS[name]) return FRIENDLY_FIELD_LABELS[name];
  return name
    .replace(/^_/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const METRIC_META: Record<string, { label: string; hint: string; format: (v: unknown) => string }> = {
  mae: {
    label: "Avg. Error",
    hint: "Lower is better · MAE",
    format: (v) => (typeof v === "number" ? v.toFixed(2) : String(v ?? "—")),
  },
  rmse: {
    label: "Big-Error Score",
    hint: "Lower is better · RMSE",
    format: (v) => (typeof v === "number" ? v.toFixed(2) : String(v ?? "—")),
  },
  r2: {
    label: "Match Score",
    hint: "Closer to 100% is better · R²",
    format: (v) => (typeof v === "number" ? `${(v * 100).toFixed(1)}%` : String(v ?? "—")),
  },
  silhouette_score: {
    label: "Group Clarity",
    hint: "Closer to 1.0 is better",
    format: (v) => (typeof v === "number" ? v.toFixed(2) : String(v ?? "—")),
  },
  anomalies_flagged: {
    label: "Unusual Records",
    hint: "Review manually",
    format: (v) => (typeof v === "number" ? v.toLocaleString() : String(v ?? "—")),
  },
  anomaly_rate_pct: {
    label: "Share Flagged",
    hint: "% of total rows",
    format: (v) => (typeof v === "number" ? `${v}%` : String(v ?? "—")),
  },
  k: {
    label: "Groups Found",
    hint: "Distinct segments",
    format: (v) => String(v ?? "—"),
  },
  method: {
    label: "Compared Against",
    hint: "Baseline check",
    format: (v) => String(v ?? "—"),
  },
};

function getTargetUnit(useCase: string): string {
  if (useCase === "demand_forecasting") return "units";
  if (useCase === "sales_forecasting") return "revenue";
  return "value";
}

function getPlainVerdict(exp: MlExperimentOut): {
  badge: string;
  tone: "success" | "warning" | "info";
  headline: string;
  detail: string;
  fitPct: number | null;
  deltaPct: number | null;
} {
  const unit = getTargetUnit(exp.use_case);
  if (exp.problem_type === "forecasting") {
    const baseMae = typeof exp.baseline_metrics.mae === "number" ? exp.baseline_metrics.mae : null;
    const candMae = typeof exp.candidate_metrics.mae === "number" ? exp.candidate_metrics.mae : null;
    const baseRmse = typeof exp.baseline_metrics.rmse === "number" ? exp.baseline_metrics.rmse : null;
    const candRmse = typeof exp.candidate_metrics.rmse === "number" ? exp.candidate_metrics.rmse : null;
    const r2 = typeof exp.candidate_metrics.r2 === "number" ? exp.candidate_metrics.r2 : null;
    const deltaPct =
      baseRmse && candRmse !== null && baseRmse > 0
        ? Math.round(((baseRmse - candRmse) / baseRmse) * 1000) / 10
        : null;
    const fitPct = r2 !== null ? Math.max(0, Math.min(100, Math.round(r2 * 1000) / 10)) : null;

    let badge = "Moderate";
    let tone: "success" | "warning" | "info" = "info";
    if (r2 !== null && r2 >= 0.75 && (deltaPct === null || deltaPct > 0)) {
      badge = "Strong Result";
      tone = "success";
    } else if (r2 !== null && r2 >= 0.45 && (deltaPct === null || deltaPct > 0)) {
      badge = "Good / Usable";
      tone = "info";
    } else if (deltaPct !== null && deltaPct <= 0) {
      badge = "Needs Improvement";
      tone = "warning";
    } else {
      badge = "Fair Estimate";
      tone = "warning";
    }

    const headline =
      deltaPct !== null && deltaPct > 0
        ? `${deltaPct}% more accurate than simply guessing the average.`
        : deltaPct !== null && deltaPct < 0
          ? `Did not beat the simple average guess (${Math.abs(deltaPct)}% higher error).`
          : "Model trained and benchmarked against a simple average guess.";

    const parts: string[] = [];
    if (candMae !== null) {
      parts.push(
        `Typically off by ~${candMae.toFixed(2)} ${unit === "units" ? "units per order" : ""}${
          baseMae !== null ? ` (improved from ${baseMae.toFixed(2)})` : ""
        }.`.replace("  ", " ")
      );
    }
    if (fitPct !== null) {
      parts.push(`Captures ${fitPct}% of the pattern in your historical data.`);
    }
    return { badge, tone, headline, detail: parts.join(" "), fitPct, deltaPct };
  }

  if (exp.problem_type === "clustering") {
    const k = typeof exp.candidate_metrics.k === "number" ? exp.candidate_metrics.k : null;
    const sil = typeof exp.candidate_metrics.silhouette_score === "number" ? exp.candidate_metrics.silhouette_score : null;
    const badge = sil !== null && sil >= 0.5 ? "Clear Groups" : sil !== null && sil >= 0.25 ? "Usable Groups" : "Overlapping Groups";
    const tone: "success" | "warning" | "info" = sil !== null && sil >= 0.5 ? "success" : sil !== null && sil >= 0.25 ? "info" : "warning";
    return {
      badge,
      tone,
      headline: `Grouped your records into ${k ?? "multiple"} similar segments.`,
      detail:
        sil !== null
          ? `Group separation score is ${sil.toFixed(2)} (above 0.50 means clear groups, below 0.25 means groups overlap).`
          : "Review the resulting groups with your business team.",
      fitPct: null,
      deltaPct: null,
    };
  }

  const flagged = typeof exp.candidate_metrics.anomalies_flagged === "number" ? exp.candidate_metrics.anomalies_flagged : 0;
  const rate = typeof exp.candidate_metrics.anomaly_rate_pct === "number" ? exp.candidate_metrics.anomaly_rate_pct : 0;
  return {
    badge: flagged > 0 ? "Review Needed" : "All Normal",
    tone: flagged > 0 ? "warning" : "success",
    headline: `Found ${flagged} unusual record(s) (${rate}% of data).`,
    detail: "These records look different from your usual patterns — check them for errors, fraud, or special events.",
    fitPct: null,
    deltaPct: null,
  };
}

function MetricEntries({ metrics }: { metrics: Record<string, unknown> }) {
  const entries = Object.entries(metrics).filter(([k]) => k !== "model");
  if (entries.length === 0) {
    return <span className="text-[11px] text-[var(--text-muted)]">No metrics recorded</span>;
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {entries.map(([k, v]) => {
        const meta = METRIC_META[k];
        return (
          <div
            key={k}
            className="min-w-0 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2"
          >
            <div className="truncate text-[10px] font-medium text-[var(--text-secondary)]">
              {meta?.label ?? friendlyField(k)}
            </div>
            <div className="mt-0.5 truncate text-sm font-medium tabular-nums text-[var(--text-primary)]">
              {meta ? meta.format(v) : String(v ?? "—")}
            </div>
            {meta?.hint && (
              <div className="mt-0.5 truncate text-[9px] text-[var(--text-muted)]">{meta.hint}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

type MlSectionTab =
  | "sales_forecasting"
  | "demand_forecasting"
  | "customer_segmentation"
  | "anomaly_detection"
  | "churn_prediction";

const SECTION_TABS: { id: MlSectionTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "sales_forecasting", label: "Sales & Revenue", icon: TrendingUp },
  { id: "demand_forecasting", label: "Product Demand", icon: Package },
  { id: "customer_segmentation", label: "Customer Segments", icon: Users },
  { id: "anomaly_detection", label: "Anomaly Detection", icon: AlertTriangle },
  { id: "churn_prediction", label: "Churn Prediction", icon: ShieldAlert },
];

export function MlCenterPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { accentColors } = useTheme();
  const canTrain = hasPermission("ml:train");

  const [viewTab, setViewTab] = useState<MlSectionTab>("sales_forecasting");
  const [dash, setDash] = useState<AnalyticsDashboardOut | null>(null);
  const [drillRows, setDrillRows] = useState<Record<string, unknown>[]>([]);
  const [currencyCode, setCurrencyCode] = useState("SOURCE");
  const [liveRates, setLiveRates] = useState<Record<string, number> | null>(null);

  const [datasets, setDatasets] = useState<DatasetOut[]>([]);
  const [selectedDsId, setSelectedDsId] = useState("");
  const [useCases, setUseCases] = useState<UseCaseReadinessOut[]>([]);
  const [experiments, setExperiments] = useState<MlExperimentOut[]>([]);
  const [models, setModels] = useState<MlModelVersionOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Train form
  const [selectedUc, setSelectedUc] = useState("sales_forecasting");
  const [modelName, setModelName] = useState("Retail Revenue Forecaster");
  const [targetCol, setTargetCol] = useState("");
  const [featuresText, setFeaturesText] = useState("");
  const [training, setTraining] = useState(false);

  // Inference
  const [activeModel, setActiveModel] = useState<MlModelVersionOut | null>(null);
  const [inferValues, setInferValues] = useState<Record<string, string>>({});
  const [showRawJson, setShowRawJson] = useState(false);
  const [inferJson, setInferJson] = useState("{}");
  const [predResult, setPredResult] = useState<PredictResponseOut | null>(null);

  const loadAll = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const [ds, exps, mods, analyticsDash, drillRes, fx] = await Promise.all([
        api.listMlDatasets(activeWorkspace.id),
        api.listMlExperiments(activeWorkspace.id),
        api.listMlModels(activeWorkspace.id),
        api.getAnalyticsDashboard({ workspace_id: activeWorkspace.id }).catch(() => null),
        api.getAnalyticsDrilldown({ workspace_id: activeWorkspace.id, limit: 200 }).catch(() => ({ rows: [], total: 0 })),
        api.getExchangeRates().catch(() => ({
          base: "USD",
          status: "unavailable" as const,
          updated_at: null,
          rates: { USD: 1 },
        })),
      ]);
      setDatasets(ds);
      setExperiments(exps);
      setModels(mods);
      setDash(analyticsDash);
      setDrillRows(drillRes.rows);
      setLiveRates(fx.rates);
      if (ds.length > 0 && !ds.some((d) => d.id === selectedDsId)) {
        setSelectedDsId(ds[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load ML Center");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, selectedDsId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedDsId) return;
    void api.getMlUseCases(selectedDsId).then((ucs) => {
      setUseCases(ucs);
    });
  }, [selectedDsId]);

  // Sync trainer form whenever active section tab or readiness catalog updates
  useEffect(() => {
    if (viewTab === "churn_prediction") return;
    const match = useCases.find((u) => u.use_case === viewTab);
    setSelectedUc(viewTab);
    setModelName(DEFAULT_MODEL_NAMES[viewTab] ?? "NEXORA Model");
    setActiveModel(null);
    setPredResult(null);
    setBanner(null);
    if (match) {
      setTargetCol(match.recommended_target ?? "");
      setFeaturesText(match.recommended_features.join(", "));
    }
  }, [viewTab, useCases]);

  const handleTrain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !selectedDsId) return;
    setTraining(true);
    setBanner(null);
    try {
      const feats = featuresText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const exp = await api.trainMlExperiment({
        workspace_id: activeWorkspace.id,
        dataset_id: selectedDsId,
        use_case: selectedUc,
        target_column: targetCol || null,
        features: feats,
        model_name: modelName,
      });
      setBanner({
        tone: "success",
        text: `Experiment trained (${exp.problem_type}). Baseline vs candidate metrics recorded.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({ tone: "danger", text: err instanceof ApiError ? err.message : "Training failed" });
    } finally {
      setTraining(false);
    }
  };

  const handleApprove = async (modelId: string) => {
    await api.approveMlModel(modelId);
    await loadAll();
  };

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModel) return;
    try {
      let records: Record<string, unknown>[];
      if (showRawJson) {
        const parsed = JSON.parse(inferJson);
        records = Array.isArray(parsed) ? parsed : [parsed];
      } else {
        const row: Record<string, number> = {};
        for (const [k, v] of Object.entries(inferValues)) {
          row[k] = Number(v || 0);
        }
        records = [row];
      }
      const res = await api.predictMlModel(activeModel.id, records);
      setPredResult(res);
    } catch (err) {
      setBanner({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Invalid input or prediction error",
      });
    }
  };

  if (loading) return <Skeleton className="h-56 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;
  if (datasets.length === 0) {
    return (
      <EmptyState
        title="No Datasets Available for ML"
        description="Ingest a dataset in Data Sources before checking ML readiness or training models."
      />
    );
  }

  const baseCurrency = getCurrencyOption(currencyCode);
  const currency: CurrencyOption =
    currencyCode === "SOURCE"
      ? baseCurrency
      : { ...baseCurrency, rateFromSource: liveRates?.[currencyCode] ?? baseCurrency.rateFromSource };

  const scrollToLab = () => {
    document.getElementById("section-ml-lab")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const activeUcInfo = useCases.find((u) => u.use_case === viewTab);
  const sectionExperiments = experiments.filter((e) => e.use_case === viewTab);
  const sectionModels = models.filter((m) => m.use_case === viewTab);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Predictive Engine
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            AI &amp; ML <span className="font-editorial font-normal italic gradient-text">intelligence</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Each section includes its own live dashboard, model trainer, backtest results, and quick estimate calculator.
          </p>
        </div>
        <div className="w-60">
          <Select aria-label="Dataset" value={selectedDsId} onChange={(e) => setSelectedDsId(e.target.value)}>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.row_count} rows)
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* One-Click Dedicated Section Switcher (5 Sections) */}
      <div className="flex flex-wrap gap-2">
        {SECTION_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = viewTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewTab(tab.id)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-sm border px-3.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? "text-[var(--accent-primary)]" : ""}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Dedicated Section Dashboard */}
      {viewTab === "sales_forecasting" && (
        <SalesForecastDashboard
          dash={dash}
          experiments={experiments}
          accentStart={accentColors.start}
          accentEnd={accentColors.end}
          currencyCode={currencyCode}
          onCurrencyChange={setCurrencyCode}
          currency={currency}
          onOpenLab={scrollToLab}
        />
      )}
      {viewTab === "demand_forecasting" && (
        <ProductDemandDashboard
          dash={dash}
          drillRows={drillRows}
          experiments={experiments}
          accentStart={accentColors.start}
          accentEnd={accentColors.end}
          currencyCode={currencyCode}
          onCurrencyChange={setCurrencyCode}
          currency={currency}
          onOpenLab={scrollToLab}
        />
      )}
      {viewTab === "customer_segmentation" && (
        <CustomerSegmentsDashboard
          dash={dash}
          drillRows={drillRows}
          experiments={experiments}
          accentStart={accentColors.start}
          accentEnd={accentColors.end}
          currencyCode={currencyCode}
          onCurrencyChange={setCurrencyCode}
          currency={currency}
          onOpenLab={scrollToLab}
        />
      )}
      {viewTab === "anomaly_detection" && (
        <AnomalyDetectionDashboard
          dash={dash}
          drillRows={drillRows}
          experiments={experiments}
          accentStart={accentColors.start}
          currencyCode={currencyCode}
          onCurrencyChange={setCurrencyCode}
          currency={currency}
          onOpenLab={scrollToLab}
        />
      )}
      {viewTab === "churn_prediction" && (
        <ChurnPredictionView
          dash={dash}
          drillRows={drillRows}
          experiments={experiments}
          accentStart={accentColors.start}
          accentEnd={accentColors.end}
          currency={currency}
          onOpenLab={scrollToLab}
        />
      )}

      {/* Embedded Section-Specific ML Trainer, Backtests, Saved Models & Quick Calculator */}
      {viewTab !== "churn_prediction" && (
        <div id="section-ml-lab" className="space-y-5 border-t border-[var(--border-subtle)] pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[var(--accent-primary)]">
                Built-in AI Model &amp; Lab
              </p>
              <h3 className="mt-0.5 text-lg font-medium tracking-tight">
                {USE_CASE_LABELS[viewTab] ?? viewTab} — Model Training &amp; Backtests
              </h3>
            </div>
            {activeUcInfo && (
              <Badge tone={activeUcInfo.ready ? "success" : "warning"}>
                {activeUcInfo.ready ? "Dataset Ready" : "Missing Data"}
              </Badge>
            )}
          </div>

          {banner && (
            <div
              className={`rounded-sm border px-4 py-3 text-xs ${
                banner.tone === "success"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                  : "border-red-500/30 bg-red-500/10 text-red-500"
              }`}
            >
              {banner.text}
            </div>
          )}

          {/* Section-scoped Trainer */}
          {canTrain && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-medium">Train {USE_CASE_LABELS[viewTab]} Model</h4>
                {activeUcInfo && !activeUcInfo.ready && (
                  <span className="text-xs text-amber-500">
                    Missing: {activeUcInfo.missing_requirements.join("; ")}
                  </span>
                )}
              </div>
              <form onSubmit={handleTrain} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Input label="Model Name" required value={modelName} onChange={(e) => setModelName(e.target.value)} />
                {(viewTab === "sales_forecasting" || viewTab === "demand_forecasting") && (
                  <Input
                    label="Target Column (What to predict)"
                    required
                    value={targetCol}
                    onChange={(e) => setTargetCol(e.target.value)}
                  />
                )}
                <Input
                  label="Input Columns (comma-separated)"
                  required
                  value={featuresText}
                  onChange={(e) => setFeaturesText(e.target.value)}
                />
                <div className="sm:col-span-2 lg:col-span-3">
                  <Button type="submit" disabled={training || (activeUcInfo ? !activeUcInfo.ready : false)}>
                    <Cpu className="h-4 w-4" />
                    {training ? "Training..." : `Run ${USE_CASE_LABELS[viewTab]} Model`}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Section-scoped Backtests & Saved Models */}
          <div className="grid items-start gap-6 lg:grid-cols-12">
            <Card className="min-w-0 p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    01 / Backtest Analysis
                  </span>
                  <h4 className="mt-0.5 text-sm font-medium">
                    Performance History ({sectionExperiments.length})
                  </h4>
                </div>
              </div>
              {sectionExperiments.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No models trained for <strong>{USE_CASE_LABELS[viewTab]}</strong> yet. Click{" "}
                  <strong>Run {USE_CASE_LABELS[viewTab]} Model</strong> above to test your data.
                </p>
              ) : (
                <div className="space-y-5">
                  {sectionExperiments.map((exp) => {
                const verdict = getPlainVerdict(exp);
                const maxImp = Math.max(...exp.feature_importance.map((f) => f.importance), 0.0001);
                const totalImp = exp.feature_importance.reduce((acc, f) => acc + f.importance, 0) || 1;
                const hasSameOrderInputs =
                  exp.use_case === "demand_forecasting" &&
                  exp.feature_importance.some((f) => f.feature === "cogs" || f.feature === "gross_revenue");
                const backtestPoints = Array.isArray(exp.readiness?.backtest_points)
                  ? (exp.readiness.backtest_points as { label: string; actual: number; predicted: number; baseline: number }[])
                  : [];
                const splitSummary = exp.readiness?.split_summary as
                  | { train_rows?: number; test_rows?: number }
                  | undefined;

                return (
                  <div
                    key={exp.id}
                    className="min-w-0 overflow-hidden rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {USE_CASE_LABELS[exp.use_case] ?? exp.use_case.replace(/_/g, " ")}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {splitSummary?.train_rows && splitSummary?.test_rows
                            ? `Learned from ${splitSummary.train_rows} past records · tested on ${splitSummary.test_rows} newer records`
                            : "Learned from past records & tested on newer records"}
                        </p>
                      </div>
                      <Badge tone={verdict.tone}>{verdict.badge}</Badge>
                    </div>

                    {/* Plain-English Verdict Summary */}
                    <div className="mt-3 rounded-sm border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)]/50 p-3.5">
                      <div className="text-xs font-medium text-[var(--text-primary)]">{verdict.headline}</div>
                      {verdict.detail && (
                        <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                          {verdict.detail}
                        </p>
                      )}
                      {verdict.fitPct !== null && (
                        <div className="mt-2.5">
                          <div className="relative h-2 w-full overflow-hidden rounded-sm bg-[var(--border-subtle)]">
                            <div
                              className="h-full rounded-sm bg-[var(--accent-primary)] transition-all duration-300"
                              style={{ width: `${verdict.fitPct}%` }}
                            />
                          </div>
                          <div className="mt-1 flex justify-between text-[9px] text-[var(--text-muted)]">
                            <span>0% Weak</span>
                            <span>50% Fair</span>
                            <span>75% Strong</span>
                            <span>100%</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Actual vs AI Forecast Chart (Real Holdout Test Data) */}
                    {backtestPoints.length >= 2 && (
                      <div className="mt-4 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-[var(--text-primary)]">
                            Actual vs AI Forecast (Test Period)
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            Closer lines = more accurate predictions
                          </span>
                        </div>
                        <div className="h-48 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={backtestPoints}>
                              <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                              <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={40} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: "var(--bg-surface)",
                                  borderColor: "var(--border-strong)",
                                  color: "var(--text-primary)",
                                  borderRadius: "2px",
                                  fontSize: "11px",
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: "10px" }} />
                              <Line
                                type="monotone"
                                dataKey="actual"
                                name="Actual"
                                stroke="#e4e4e7"
                                strokeWidth={2}
                                dot={{ r: 2.5 }}
                              />
                              <Line
                                type="monotone"
                                dataKey="predicted"
                                name="AI Forecast"
                                stroke={accentColors.start}
                                strokeWidth={2}
                                dot={{ r: 2.5 }}
                              />
                              <Line
                                type="monotone"
                                dataKey="baseline"
                                name="Simple Avg"
                                stroke="#71717a"
                                strokeDasharray="4 4"
                                strokeWidth={1.5}
                                dot={false}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {/* Clean Side-by-Side Comparison */}
                    <div className="mt-4 space-y-2.5">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--accent-primary)]">
                            AI Model Score
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {typeof exp.candidate_metrics.model === "string" ? exp.candidate_metrics.model : "Candidate"}
                          </span>
                        </div>
                        <MetricEntries metrics={exp.candidate_metrics} />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                            Simple Average Guess (For Comparison)
                          </span>
                        </div>
                        <MetricEntries metrics={exp.baseline_metrics} />
                      </div>
                    </div>

                    {exp.feature_importance.length > 0 && (
                      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
                        <div className="text-[11px] font-medium text-[var(--text-primary)]">
                          Key Drivers Behind This Forecast
                        </div>
                        <p className="mb-2 text-[10px] text-[var(--text-muted)]">
                          Shows linked patterns from past records, not proven causes.
                        </p>
                        <div className="space-y-1.5">
                          {exp.feature_importance.slice(0, 4).map((fi) => {
                            const pct = Math.round((fi.importance / totalImp) * 100);
                            return (
                              <div key={fi.feature} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                                <span className="col-span-5 truncate text-[11px] text-[var(--text-secondary)]">
                                  {friendlyField(fi.feature)}
                                </span>
                                <div className="col-span-5 h-1.5 overflow-hidden rounded-sm bg-[var(--border-subtle)]">
                                  <div
                                    className="h-full rounded-sm bg-[var(--accent-primary)]"
                                    style={{ width: `${Math.max(4, (fi.importance / maxImp) * 100)}%` }}
                                  />
                                </div>
                                <span className="col-span-2 text-right text-[10px] font-medium tabular-nums text-[var(--text-primary)]">
                                  {pct}%
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {hasSameOrderInputs && (
                      <div className="mt-3 rounded-sm border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-500">
                        <strong>Heads up:</strong> Cost (COGS) and Gross Revenue rise naturally when an order has more
                        units. To forecast future demand <em>before</em> orders happen, try removing them from Features.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="min-w-0 p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div>
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                02 / Model Actions
              </span>
              <h4 className="mt-0.5 text-sm font-medium">Saved Models ({sectionModels.length})</h4>
            </div>
          </div>
          {sectionModels.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              No saved models for this section yet.
            </p>
          ) : (
            <div className="space-y-3">
              {sectionModels.map((m) => {
                const isApproved = m.approval_status === "approved";
                const mae = typeof m.metrics.mae === "number" ? m.metrics.mae.toFixed(2) : null;
                const r2 = typeof m.metrics.r2 === "number" ? `${(m.metrics.r2 * 100).toFixed(1)}%` : null;
                const sil =
                  typeof m.metrics.silhouette_score === "number" ? m.metrics.silhouette_score.toFixed(2) : null;
                const flagged =
                  typeof m.metrics.anomalies_flagged === "number" ? m.metrics.anomalies_flagged : null;

                return (
                  <div
                    key={m.id}
                    className="min-w-0 overflow-hidden rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-[var(--text-primary)]">{m.name}</span>
                      <Badge tone="neutral">v{m.version}</Badge>
                      <Badge tone={isApproved ? "success" : "warning"}>
                        {isApproved ? "Approved" : "Needs Approval"}
                      </Badge>
                    </div>

                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {USE_CASE_LABELS[m.use_case] ?? friendlyField(m.use_case)}
                    </p>

                    {/* Single clean summary line — no duplicated metric cards */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                      {r2 && (
                        <span>
                          Match: <strong className="text-[var(--text-primary)]">{r2}</strong>
                        </span>
                      )}
                      {mae && (
                        <span>
                          Avg error: <strong className="text-[var(--text-primary)]">±{mae}</strong>
                        </span>
                      )}
                      {sil && (
                        <span>
                          Group clarity: <strong className="text-[var(--text-primary)]">{sil}</strong>
                        </span>
                      )}
                      {flagged !== null && (
                        <span>
                          Flagged: <strong className="text-[var(--text-primary)]">{flagged}</strong>
                        </span>
                      )}
                      {!r2 && !mae && !sil && flagged === null && (
                        <span>{isApproved ? "Ready to use" : "Waiting for review"}</span>
                      )}
                    </div>

                    {m.features.filter((f) => !f.startsWith("_")).length > 0 && (
                      <div className="mt-3">
                        <div className="mb-1.5 text-[10px] text-[var(--text-muted)]">Required inputs:</div>
                        <div className="flex flex-wrap gap-1.5">
                          {m.features
                            .filter((f) => !f.startsWith("_"))
                            .map((f) => (
                              <span
                                key={f}
                                className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                              >
                                {friendlyField(f)}
                              </span>
                            ))}
                        </div>
                      </div>
                    )}

                    <div className="mt-3.5 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                      {canTrain && !isApproved && (
                        <Button variant="secondary" onClick={() => void handleApprove(m.id)}>
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Approve Model
                        </Button>
                      )}
                      <Button
                        variant={activeModel?.id === m.id ? "primary" : "secondary"}
                        onClick={() => {
                          setActiveModel(m);
                          const vals: Record<string, string> = {};
                          const sample: Record<string, number> = {};
                          m.features
                            .filter((f) => !f.startsWith("_"))
                            .forEach((f) => {
                              vals[f] = "10";
                              sample[f] = 10;
                            });
                          setInferValues(vals);
                          setInferJson(JSON.stringify(sample, null, 2));
                          setPredResult(null);
                        }}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Try Estimate
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Prediction Panel */}
      {activeModel && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                03 / Quick Calculator
              </span>
              <h3 className="mt-0.5 text-sm font-medium">
                Try an Estimate — {activeModel.name} (v{activeModel.version})
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRawJson((s) => !s)}
                className="text-[11px] text-[var(--text-muted)] underline hover:text-[var(--text-primary)]"
              >
                {showRawJson ? "Use simple form" : "Advanced JSON"}
              </button>
              <Badge tone="warning">Estimate Only</Badge>
            </div>
          </div>
          <form onSubmit={handlePredict} className="mt-4 space-y-4">
            {showRawJson ? (
              <div>
                <label className="font-mono-tech mb-1.5 block text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  Input Feature Payload (JSON object or array)
                </label>
                <textarea
                  rows={4}
                  value={inferJson}
                  onChange={(e) => setInferJson(e.target.value)}
                  className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3 font-mono-tech text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <p className="mb-3 text-xs text-[var(--text-muted)]">
                  Enter sample values below to see what the model estimates.
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {activeModel.features
                    .filter((f) => !f.startsWith("_"))
                    .map((f) => (
                      <Input
                        key={f}
                        label={friendlyField(f)}
                        type="number"
                        step="any"
                        value={inferValues[f] ?? ""}
                        onChange={(e) =>
                          setInferValues((prev) => ({ ...prev, [f]: e.target.value }))
                        }
                      />
                    ))}
                </div>
              </div>
            )}
            <Button type="submit">
              <Play className="h-3.5 w-3.5" />
              Calculate Estimate
            </Button>
          </form>
          {predResult && (
            <div className="mt-4 rounded-sm border border-emerald-500/30 bg-emerald-500/5 p-4 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-emerald-500">
                <CheckCircle2 className="h-4 w-4" />
                Estimated Result
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {predResult.predictions.map((p) => (
                  <div
                    key={p.row_index}
                    className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                  >
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Expected {getTargetUnit(activeModel.use_case) === "units" ? "Units Sold" : "Value"}
                    </div>
                    <div className="mt-1 text-2xl font-medium tabular-nums text-[var(--text-primary)]">
                      {p.predicted_value.toLocaleString()}
                    </div>
                    {p.interval_low !== undefined && p.interval_high !== undefined && (
                      <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                        Likely range:{" "}
                        <strong className="text-[var(--text-secondary)]">
                          {p.interval_low.toLocaleString()} to {p.interval_high.toLocaleString()}
                        </strong>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-[var(--text-muted)]">
                This is a statistical estimate based on past data — not a guaranteed outcome.
              </p>
            </div>
          )}
        </Card>
      )}
        </div>
      )}
    </div>
  );
}
