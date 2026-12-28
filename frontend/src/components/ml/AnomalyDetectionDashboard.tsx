import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Cpu,
  Info,
  Lightbulb,
  RotateCcw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { AnalyticsDashboardOut, MlExperimentOut } from "../../types/platform";
import { Badge, Button, Card, EmptyState } from "../ui/Primitives";
import { CURRENCY_OPTIONS, type CurrencyOption, formatMetricDisplay } from "../../utils/currency";

interface Props {
  dash: AnalyticsDashboardOut | null;
  drillRows: Record<string, unknown>[];
  experiments: MlExperimentOut[];
  accentStart: string;
  currencyCode: string;
  onCurrencyChange: (code: string) => void;
  currency: CurrencyOption;
  onOpenLab: () => void;
}

interface AnomalyItem {
  id: string;
  type: "Order Spike" | "Revenue Drop" | "High Refund" | "High Discount" | "Unusual Order";
  description: string;
  impact: "High" | "Medium" | "Low";
  date: string;
  value: number | null;
  details: Record<string, unknown>;
}

const TOOLTIP_STYLE = {
  backgroundColor: "var(--bg-surface)",
  borderColor: "var(--border-strong)",
  color: "var(--text-primary)",
  borderRadius: "2px",
  fontSize: "11px",
};

function numVal(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/[$,]/g, "").trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function renderTypeIcon(type: AnomalyItem["type"]) {
  if (type === "Order Spike") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-red-500/15 text-red-400">
        <TrendingUp className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (type === "Revenue Drop") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-amber-500/15 text-amber-400">
        <TrendingDown className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (type === "High Refund") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-violet-500/15 text-violet-400">
        <RotateCcw className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-amber-500/15 text-amber-400">
      <AlertTriangle className="h-3.5 w-3.5" />
    </span>
  );
}

export function AnomalyDetectionDashboard({
  dash,
  drillRows,
  experiments,
  accentStart,
  currencyCode,
  onCurrencyChange,
  currency,
  onOpenLab,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const computed = useMemo(() => {
    if (!dash || !dash.dataset_id) return null;

    const rate = currency.rateFromSource;
    const revKey = drillRows.some((r) => numVal(r.net_revenue) !== null)
      ? "net_revenue"
      : drillRows.some((r) => numVal(r.gross_revenue) !== null)
        ? "gross_revenue"
        : null;

    // 1. Daily time-series outlier detection (IQR)
    const dailyVals = dash.time_series
      .map((p) => (p.net_revenue ?? p.gross_revenue ?? 0) * rate)
      .sort((a, b) => a - b);
    const dQ1 = dailyVals.length >= 4 ? dailyVals[Math.floor(dailyVals.length * 0.25)] : 0;
    const dQ3 = dailyVals.length >= 4 ? dailyVals[Math.floor(dailyVals.length * 0.75)] : Infinity;
    const dIqr = Number.isFinite(dQ3) ? Math.max(1, dQ3 - dQ1) : 1;
    const dUpper = Number.isFinite(dQ3) ? dQ3 + 1.5 * dIqr : Infinity;
    const dLower = Number.isFinite(dQ3) ? Math.max(0, dQ1 - 1.5 * dIqr) : 0;
    const dMean = dailyVals.length > 0 ? dailyVals.reduce((s, v) => s + v, 0) / dailyVals.length : 0;

    const trendPoints = dash.time_series.map((p) => {
      const val = Number(((p.net_revenue ?? p.gross_revenue ?? 0) * rate).toFixed(2));
      const isSpike = dailyVals.length >= 6 && val > dUpper;
      const isDrop = dailyVals.length >= 6 && val < dLower;
      return {
        fullDate: p.date,
        label: p.date.slice(5),
        value: val,
        isAnomaly: isSpike || isDrop,
        kind: isSpike ? "spike" : isDrop ? "drop" : "normal",
      };
    });

    // 2. Row-level anomalies (revenue spikes, drops, refunds, high discounts)
    const anomalies: AnomalyItem[] = [];
    if (revKey) {
      const revVals = drillRows
        .map((r) => numVal(r[revKey]))
        .filter((v): v is number => v !== null)
        .sort((a, b) => a - b);
      const q1 = revVals.length >= 6 ? revVals[Math.floor(revVals.length * 0.25)] : 0;
      const q3 = revVals.length >= 6 ? revVals[Math.floor(revVals.length * 0.75)] : Infinity;
      const iqr = Number.isFinite(q3) ? Math.max(1, q3 - q1) : 1;
      const upper = Number.isFinite(q3) ? q3 + 1.5 * iqr : Infinity;
      const lower = Number.isFinite(q3) ? Math.max(0, q1 - 1.5 * iqr) : 0;
      const meanRev = revVals.length > 0 ? revVals.reduce((s, v) => s + v, 0) / revVals.length : 0;

      drillRows.forEach((r, idx) => {
        const ord = String(r.order_id ?? `Row #${idx + 1}`);
        const dStr = String(r.order_date ?? r.date ?? "—").slice(0, 10);
        const rev = numVal(r[revKey]);
        const refund = numVal(r.refund_amount) ?? 0;
        const disc = numVal(r.discount_amount) ?? 0;
        const gross = numVal(r.gross_revenue) ?? rev ?? 0;

        if (rev !== null && revVals.length >= 6 && rev > upper) {
          const pct = meanRev > 0 ? Math.round(((rev - meanRev) / meanRev) * 100) : 0;
          anomalies.push({
            id: `${ord}-spike-${idx}`,
            type: "Order Spike",
            description: `${ord} value is ${pct}% above average (${formatMetricDisplay(rev, "currency", currency)}).`,
            impact: "High",
            date: dStr,
            value: rev,
            details: r,
          });
        } else if (rev !== null && revVals.length >= 6 && rev < lower) {
          const pct = meanRev > 0 ? Math.round(((meanRev - rev) / meanRev) * 100) : 0;
          anomalies.push({
            id: `${ord}-drop-${idx}`,
            type: "Revenue Drop",
            description: `${ord} is ${pct}% below average (${formatMetricDisplay(rev, "currency", currency)}).`,
            impact: "Medium",
            date: dStr,
            value: rev,
            details: r,
          });
        } else if (refund > 0) {
          anomalies.push({
            id: `${ord}-refund-${idx}`,
            type: "High Refund",
            description: `Refund recorded on ${ord} (${formatMetricDisplay(refund, "currency", currency)}).`,
            impact: gross > 0 && refund / gross >= 0.4 ? "High" : "Medium",
            date: dStr,
            value: refund,
            details: r,
          });
        } else if (gross > 0 && disc / gross >= 0.2) {
          anomalies.push({
            id: `${ord}-disc-${idx}`,
            type: "High Discount",
            description: `${ord} received a ${Math.round((disc / gross) * 100)}% discount.`,
            impact: "Low",
            date: dStr,
            value: disc,
            details: r,
          });
        }
      });
    }

    // Add daily spikes that might not be captured by row anomalies
    const dailyAnoms = trendPoints.filter((t) => t.isAnomaly);
    dailyAnoms.forEach((t, i) => {
      if (!anomalies.some((a) => a.date === t.fullDate && (a.type === "Order Spike" || a.type === "Revenue Drop"))) {
        const pct = dMean > 0 ? Math.round(Math.abs(((t.value - dMean) / dMean) * 100)) : 0;
        anomalies.unshift({
          id: `day-${t.fullDate}-${i}`,
          type: t.kind === "spike" ? "Order Spike" : "Revenue Drop",
          description: `Daily total ${t.kind === "spike" ? "spiked" : "dropped"} ${pct}% vs daily average.`,
          impact: t.kind === "spike" ? "High" : "Medium",
          date: t.fullDate,
          value: t.value / Math.max(0.0001, rate),
          details: { date: t.fullDate, daily_revenue: t.value, average: Math.round(dMean) },
        });
      }
    });

    const totalChecked = drillRows.length || dash.record_count;
    const normalRate =
      totalChecked > 0 ? Math.max(0, Math.min(100, ((totalChecked - anomalies.length) / totalChecked) * 100)) : 100;

    const anomExp = experiments.find((e) => e.use_case === "anomaly_detection");
    const mlFlagged =
      anomExp && typeof anomExp.candidate_metrics.anomalies_flagged === "number"
        ? anomExp.candidate_metrics.anomalies_flagged
        : null;
    const mlRate =
      anomExp && typeof anomExp.candidate_metrics.anomaly_rate_pct === "number"
        ? anomExp.candidate_metrics.anomaly_rate_pct
        : null;

    const highCount = anomalies.filter((a) => a.impact === "High").length;
    const refundCount = anomalies.filter((a) => a.type === "High Refund").length;

    return {
      totalChecked,
      anomalies,
      dailyAnomalyCount: dailyAnoms.length,
      normalRate,
      mlFlagged,
      mlRate,
      trendPoints,
      dUpper: Number.isFinite(dUpper) ? dUpper : null,
      highCount,
      refundCount,
    };
  }, [dash, drillRows, experiments, currency]);

  if (!computed) {
    return (
      <EmptyState
        title="No Data Available for Anomaly Monitoring"
        description="Upload a dataset with order dates and revenue/amount columns to monitor unusual spikes, drops, and refunds."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Meta & Currency Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--text-muted)]">
          Monitor unusual spikes, drops, discounts &amp; refunds in{" "}
          <strong className="text-[var(--text-primary)]">{dash?.dataset_name}</strong>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Display currency"
            value={currencyCode}
            onChange={(e) => onCurrencyChange(e.target.value)}
            className="font-mono-tech rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            {CURRENCY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
          <Badge tone={computed.highCount > 0 ? "danger" : "success"}>
            {computed.highCount > 0 ? `${computed.highCount} High Impact` : "Healthy Pattern"}
          </Badge>
        </div>
      </div>

      {/* Row 1: 4 Executive KPI Cards with Sparklines */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--accent-soft)]">
              <BarChart3 className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div>
              <div className="text-2xl font-medium leading-none tabular-nums">
                {computed.totalChecked.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">Total Events Analyzed</div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className="text-[11px] text-emerald-500">Live scan complete</span>
            <div className="h-7 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.trendPoints}>
                  <Area type="monotone" dataKey="value" stroke={accentStart} fill={accentStart} fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-red-500/20 bg-red-500/10">
              <AlertTriangle className="h-4 w-4 text-red-400" />
            </div>
            <div>
              <div className="text-2xl font-medium leading-none tabular-nums">
                {computed.anomalies.length.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">Anomalies Detected</div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className={`text-[11px] ${computed.anomalies.length > 0 ? "text-red-400" : "text-emerald-500"}`}>
              {computed.highCount} high impact
            </span>
            <div className="h-7 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.trendPoints}>
                  <Area type="monotone" dataKey="value" stroke="#ef4444" fill="#ef4444" fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-emerald-500/20 bg-emerald-500/10">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
            </div>
            <div>
              <div className="text-2xl font-medium leading-none tabular-nums">
                {computed.normalRate.toFixed(1)}%
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">Normal Pattern Rate</div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className="text-[11px] text-emerald-500">Within IQR range</span>
            <div className="h-7 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.trendPoints}>
                  <Area type="monotone" dataKey="value" stroke="#10b981" fill="#10b981" fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-violet-500/20 bg-violet-500/10">
              <Cpu className="h-4 w-4 text-violet-400" />
            </div>
            <div>
              <div className="text-2xl font-medium leading-none tabular-nums">
                {computed.mlFlagged !== null ? computed.mlFlagged : "Not Run"}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">IsolationForest Flagged</div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className="text-[11px] text-[var(--text-muted)]">
              {computed.mlRate !== null ? `${computed.mlRate}% ML rate` : "Run ML scan below"}
            </span>
            <div className="h-7 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.trendPoints}>
                  <Area type="monotone" dataKey="value" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>
      </div>

      {/* Row 2: Anomaly Trend (8 cols) + Recent Alerts (4 cols) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-medium">Anomaly Trend</h3>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accentStart }} />
                Normal Activity
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                Anomalies
              </span>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={computed.trendPoints}>
                <defs>
                  <linearGradient id="nexoraAnomGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={accentStart} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={accentStart} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={48} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                {computed.dUpper !== null && (
                  <ReferenceLine
                    y={computed.dUpper}
                    stroke="#ef4444"
                    strokeDasharray="4 4"
                    strokeOpacity={0.6}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="value"
                  name={`Daily Value (${currency.symbol.trim()})`}
                  stroke={accentStart}
                  strokeWidth={2}
                  fill="url(#nexoraAnomGrad)"
                  dot={(dotProps: any) => {
                    const { cx, cy, payload, index } = dotProps;
                    if (payload?.isAnomaly) {
                      return (
                        <circle
                          key={`anom-${index}`}
                          cx={cx}
                          cy={cy}
                          r={5.5}
                          fill="#ef4444"
                          stroke="#0a0a0a"
                          strokeWidth={1.5}
                        />
                      );
                    }
                    return (
                      <circle
                        key={`norm-${index}`}
                        cx={cx}
                        cy={cy}
                        r={2.5}
                        fill={accentStart}
                      />
                    );
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="flex flex-col p-5 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium">Recent Alerts</h3>
            <button
              type="button"
              onClick={onOpenLab}
              className="cursor-pointer text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
            >
              Run ML Scan ↓
            </button>
          </div>
          {computed.anomalies.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-sm border border-emerald-500/20 bg-emerald-500/5 p-5 text-center text-xs text-emerald-500">
              <CheckCircle2 className="mb-2 h-6 w-6" />
              No unusual spikes, drops, or refunds detected.
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto">
              {computed.anomalies.slice(0, 4).map((a) => (
                <div
                  key={a.id}
                  className="flex items-start gap-2.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-2.5 text-xs"
                >
                  {renderTypeIcon(a.type)}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-[var(--text-primary)]">{a.type}</span>
                      <span className="shrink-0 font-mono-tech text-[10px] text-[var(--text-muted)]">{a.date}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">{a.description}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Row 3: Detected Anomalies Table (8 cols) + Insights (4 cols) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-8">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
            <h3 className="text-sm font-medium">Detected Anomalies</h3>
            <Badge tone="neutral">{computed.anomalies.length} found</Badge>
          </div>
          {computed.anomalies.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--text-muted)]">
              All records fall inside expected statistical thresholds.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium">Description</th>
                    <th className="px-4 py-2.5 font-medium">Impact</th>
                    <th className="px-4 py-2.5 font-medium">Detected</th>
                    <th className="px-5 py-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {computed.anomalies.slice(0, 6).map((a) => {
                    const isOpen = selectedId === a.id;
                    return (
                      <tr key={a.id} className="align-top transition-colors hover:bg-[var(--bg-surface-muted)]/30">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            {renderTypeIcon(a.type)}
                            <span className="whitespace-nowrap font-medium text-[var(--text-primary)]">{a.type}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[var(--text-secondary)]">
                          <div>{a.description}</div>
                          {isOpen && (
                            <div className="mt-2 grid gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5 text-[11px] sm:grid-cols-2">
                              {Object.entries(a.details)
                                .slice(0, 8)
                                .map(([k, v]) => (
                                  <div key={k} className="flex justify-between gap-2">
                                    <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">{k}</span>
                                    <span className="truncate font-medium text-[var(--text-primary)]">{String(v ?? "—")}</span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={a.impact === "High" ? "danger" : a.impact === "Medium" ? "warning" : "success"}>
                            {a.impact}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono-tech text-[11px] text-[var(--text-muted)]">
                          {a.date}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Button variant="secondary" onClick={() => setSelectedId(isOpen ? null : a.id)}>
                            {isOpen ? "Hide" : "View"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="flex flex-col justify-between p-5 lg:col-span-4">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-emerald-500" />
              <h3 className="text-sm font-medium">Insights</h3>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  Scanned <strong className="text-[var(--text-primary)]">{computed.totalChecked}</strong> records —{" "}
                  <strong>{computed.dailyAnomalyCount}</strong> daily spike/drop date(s) crossed the normal threshold.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  {computed.refundCount > 0 ? (
                    <>
                      Detected <strong className="text-[var(--text-primary)]">{computed.refundCount}</strong> refund
                      event(s) worth reviewing for quality or fulfillment issues.
                    </>
                  ) : (
                    <>No refund anomalies detected in the current dataset.</>
                  )}
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  {computed.mlFlagged !== null ? (
                    <>
                      IsolationForest flagged <strong className="text-[var(--text-primary)]">{computed.mlFlagged}</strong>{" "}
                      row(s) ({computed.mlRate}%).
                    </>
                  ) : (
                    <>Run the IsolationForest model below for multi-column ML detection.</>
                  )}
                </p>
              </div>
            </div>
          </div>

          <Link
            to="/investigations"
            className="mt-4 flex items-center justify-between gap-2 rounded-sm border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)] px-3.5 py-3 text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
          >
            <span className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
              <span>Investigate root causes of flagged spikes &amp; drops.</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          </Link>
        </Card>
      </div>
    </div>
  );
}
