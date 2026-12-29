import { useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  Package,
  ShieldAlert,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { AnalyticsDashboardOut, MlExperimentOut } from "../../types/platform";
import { Badge, Button, Card, EmptyState } from "../ui/Primitives";
import { type CurrencyOption, formatMetricDisplay } from "../../utils/currency";

interface CommonProps {
  dash: AnalyticsDashboardOut | null;
  drillRows: Record<string, unknown>[];
  experiments: MlExperimentOut[];
  accentStart: string;
  accentEnd: string;
  currency: CurrencyOption;
  onOpenLab: (useCase?: string) => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: "var(--bg-surface)",
  borderColor: "var(--border-strong)",
  color: "var(--text-primary)",
  borderRadius: "2px",
  fontSize: "11px",
};

function numericValue(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const n = Number(val.replace(/[$,]/g, "").trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  2. PRODUCT DEMAND FORECASTING                                             */
/* -------------------------------------------------------------------------- */
export function DemandForecastView({
  dash,
  drillRows,
  experiments,
  accentStart,
  accentEnd,
  onOpenLab,
}: CommonProps) {
  const data = useMemo(() => {
    if (!dash || !dash.dataset_id) return null;
    const kpiMap = new Map(dash.kpis.map((k) => [k.metric_key, k]));
    const unitsKpi = kpiMap.get("units_sold");
    const ordersKpi = kpiMap.get("orders");

    const totalUnits =
      unitsKpi?.status === "available" && unitsKpi.value !== null
        ? unitsKpi.value
        : drillRows.reduce((s, r) => s + (numericValue(r.quantity ?? r.units ?? r.units_sold) ?? 0), 0);
    const totalOrders =
      ordersKpi?.status === "available" && ordersKpi.value !== null ? ordersKpi.value : dash.record_count;
    const avgUnitsPerOrder = totalOrders > 0 ? totalUnits / totalOrders : 0;

    // Daily demand trend from drillRows if quantity + date exist, else orders from time_series
    const dailyMap = new Map<string, { date: string; units: number; orders: number }>();
    for (const r of drillRows) {
      const rawDate = String(r.order_date ?? r.date ?? "").slice(0, 10);
      if (!rawDate) continue;
      const entry = dailyMap.get(rawDate) ?? { date: rawDate, units: 0, orders: 0 };
      entry.units += numericValue(r.quantity ?? r.units ?? r.units_sold) ?? 0;
      entry.orders += 1;
      dailyMap.set(rawDate, entry);
    }

    const dailySeries =
      dailyMap.size >= 2
        ? Array.from(dailyMap.values())
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((p) => ({ label: p.date.slice(5), units: p.units, orders: p.orders }))
        : dash.time_series.map((p) => ({
            label: p.date.slice(5),
            units: p.orders ?? 0,
            orders: p.orders ?? 0,
          }));

    const hasExplicitUnits = dailyMap.size >= 2 && Array.from(dailyMap.values()).some((d) => d.units > 0);
    const half = Math.max(1, Math.floor(dailySeries.length / 2));
    const firstHalfAvg =
      dailySeries.slice(0, half).reduce((s, p) => s + p.units, 0) / Math.max(1, half);
    const secondHalfAvg =
      dailySeries.slice(half).reduce((s, p) => s + p.units, 0) / Math.max(1, dailySeries.length - half);
    const trendPct = firstHalfAvg > 0 ? ((secondHalfAvg - firstHalfAvg) / firstHalfAvg) * 100 : null;
    const projectedNextPeriodUnits = Math.max(0, Math.round(totalUnits * (trendPct !== null ? 1 + Math.max(-0.5, Math.min(0.5, trendPct / 100)) : 1)));

    // Demand share by product / category from drillRows
    const prodMap = new Map<string, { name: string; units: number; orders: number }>();
    for (const r of drillRows) {
      const name = String(r.product_name ?? r.product_id ?? r.category ?? "").trim();
      if (!name) continue;
      const entry = prodMap.get(name) ?? { name, units: 0, orders: 0 };
      entry.units += numericValue(r.quantity ?? r.units ?? r.units_sold) ?? 1;
      entry.orders += 1;
      prodMap.set(name, entry);
    }
    const topDemand = Array.from(prodMap.values())
      .sort((a, b) => b.units - a.units)
      .slice(0, 6);
    const demandTotal = topDemand.reduce((s, x) => s + x.units, 0) || 1;

    const latestExp = experiments.find((e) => e.use_case === "demand_forecasting");
    const matchPct =
      latestExp && typeof latestExp.candidate_metrics.r2 === "number"
        ? Math.round(latestExp.candidate_metrics.r2 * 1000) / 10
        : null;

    return {
      totalUnits,
      totalOrders,
      avgUnitsPerOrder,
      dailySeries,
      hasExplicitUnits,
      trendPct,
      projectedNextPeriodUnits,
      topDemand: topDemand.map((d) => ({ ...d, share: Math.round((d.units / demandTotal) * 100) })),
      matchPct,
    };
  }, [dash, drillRows, experiments]);

  if (!data) {
    return (
      <EmptyState
        title="No Demand Data Available"
        description="Upload a dataset with order dates and quantity/units columns to view Product Demand Forecasting."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
              <Package className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Total Units Sold</div>
              <div className="mt-0.5 text-2xl font-medium tabular-nums">{Math.round(data.totalUnits).toLocaleString()}</div>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">Across {Math.round(data.totalOrders)} orders</p>
        </Card>

        <Card className="p-4">
          <div className="text-[11px] text-[var(--text-muted)]">Avg Units / Order</div>
          <div className="mt-1 text-2xl font-medium tabular-nums">{data.avgUnitsPerOrder.toFixed(2)}</div>
          <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">Average basket size</p>
        </Card>

        <Card className="p-4">
          <div className="text-[11px] text-[var(--text-muted)]">Projected Demand (Next Cycle)</div>
          <div className="mt-1 text-2xl font-medium tabular-nums text-[var(--accent-primary)]">
            {data.projectedNextPeriodUnits.toLocaleString()} units
          </div>
          <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
            {data.trendPct !== null
              ? `${data.trendPct >= 0 ? "+" : ""}${data.trendPct.toFixed(1)}% pace vs earlier half`
              : "Estimate from current period"}
          </p>
        </Card>

        <Card className="p-4">
          <div className="text-[11px] text-[var(--text-muted)]">Demand ML Model Fit</div>
          <div className="mt-1 text-2xl font-medium tabular-nums">
            {data.matchPct !== null ? `${data.matchPct}%` : "Not Trained"}
          </div>
          <button
            type="button"
            onClick={() => onOpenLab("demand_forecasting")}
            className="mt-2.5 inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
          >
            {data.matchPct !== null ? "Inspect Backtest ↓" : "Train Demand Model ↓"}
          </button>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium">
              {data.hasExplicitUnits ? "Daily Units Demand Trend" : "Daily Order Activity"}
            </h3>
            <Badge tone="info">{data.dailySeries.length} dates</Badge>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.dailySeries}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={36} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="units"
                  name={data.hasExplicitUnits ? "Units" : "Orders"}
                  stroke={accentStart}
                  fill={accentStart}
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium">Top Demand Contributors</h3>
            <span className="text-[10px] text-[var(--text-muted)]">Share of units</span>
          </div>
          {data.topDemand.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Map product or category columns to rank demand.</p>
          ) : (
            <div className="space-y-3">
              {data.topDemand.map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-medium text-[var(--text-primary)]">{item.name}</span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {item.units} units ({item.share}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-sm bg-[var(--border-subtle)]">
                    <div
                      className="h-full rounded-sm"
                      style={{ width: `${item.share}%`, backgroundColor: accentEnd }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. CUSTOMER SEGMENTATION (CLUSTERING)                                     */
/* -------------------------------------------------------------------------- */
export function CustomerSegmentationView({
  dash,
  experiments,
  accentStart,
  accentEnd,
  currency,
  onOpenLab,
}: CommonProps) {
  const data = useMemo(() => {
    if (!dash || !dash.dataset_id) return null;
    const regions = dash.by_region;
    const channels = dash.by_channel;
    const categories = dash.by_category;
    const primary = channels.length > 0 ? channels : regions.length > 0 ? regions : categories;
    const primaryLabel = channels.length > 0 ? "Channel" : regions.length > 0 ? "Region" : "Category";
    const totalRev = primary.reduce((s, p) => s + (p.net_revenue ?? p.gross_revenue ?? 0), 0) || 1;
    const segments = primary.map((p) => {
      const rev = p.net_revenue ?? p.gross_revenue ?? 0;
      return {
        name: p.dimension,
        orders: p.orders,
        revenue: rev,
        avgOrder: p.orders > 0 ? rev / p.orders : 0,
        share: Math.round((rev / totalRev) * 100),
      };
    });

    const clusterExp = experiments.find((e) => e.use_case === "customer_segmentation");
    const sil =
      clusterExp && typeof clusterExp.candidate_metrics.silhouette_score === "number"
        ? clusterExp.candidate_metrics.silhouette_score
        : null;
    const k = clusterExp && typeof clusterExp.candidate_metrics.k === "number" ? clusterExp.candidate_metrics.k : null;

    return { segments, primaryLabel, secondary: regions.length > 0 && primaryLabel !== "Region" ? regions : categories, sil, k };
  }, [dash, experiments]);

  if (!data) {
    return (
      <EmptyState
        title="No Segmentation Data Yet"
        description="Upload a dataset with customer/channel/region or numeric columns to inspect segments."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
              <Users className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Active Segments ({data.primaryLabel})</div>
              <div className="mt-0.5 text-2xl font-medium tabular-nums">{data.segments.length}</div>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-[var(--text-muted)]">Top Segment</div>
          <div className="mt-1 break-words text-base font-medium leading-tight sm:text-xl">{data.segments[0]?.name ?? "—"}</div>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            {data.segments[0]?.share ?? 0}% of total revenue
          </p>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-[var(--text-muted)]">ML Cluster Clarity</div>
          <div className="mt-1 text-2xl font-medium tabular-nums">
            {data.sil !== null ? data.sil.toFixed(2) : "Not Run"}
          </div>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            {data.sil !== null ? `KMeans (${data.k ?? 2} groups) · closer to 1 = clearer` : "Run clustering in Lab"}
          </p>
        </Card>
        <Card className="flex flex-col justify-between p-4">
          <div className="text-[11px] text-[var(--text-muted)]">AI Clustering Lab</div>
          <Button variant="secondary" className="mt-2 w-full" onClick={() => onOpenLab("customer_segmentation")}>
            Run KMeans Below ↓
          </Button>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-6">
          <h3 className="mb-3 text-sm font-medium">Revenue by {data.primaryLabel} Segment</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.segments}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={48} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="revenue" name="Revenue" radius={[2, 2, 0, 0]}>
                  {data.segments.map((_, idx) => (
                    <Cell key={idx} fill={idx === 0 ? accentStart : accentEnd} fillOpacity={idx === 0 ? 1 : 0.6} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-6">
          <h3 className="mb-3 text-sm font-medium">Segment Breakdown Table</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="pb-2">Segment</th>
                  <th className="pb-2 text-right">Orders</th>
                  <th className="pb-2 text-right">Avg Order</th>
                  <th className="pb-2 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.segments.map((s) => (
                  <tr key={s.name}>
                    <td className="py-2.5 font-medium text-[var(--text-primary)]">{s.name}</td>
                    <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">{s.orders}</td>
                    <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                      {formatMetricDisplay(s.avgOrder, "currency", currency)}
                    </td>
                    <td className="py-2.5 text-right tabular-nums font-medium text-[var(--accent-primary)]">{s.share}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  4. TRANSACTION & KPI ANOMALY DETECTION                                    */
/* -------------------------------------------------------------------------- */
export function AnomalyDetectionView({
  dash,
  drillRows,
  experiments,
  accentStart,
  currency,
  onOpenLab,
}: CommonProps) {
  const analysis = useMemo(() => {
    if (!dash || !dash.dataset_id) return null;
    // Detect real statistical outliers using IQR on primary revenue column
    const metricKey = drillRows.some((r) => numericValue(r.net_revenue) !== null)
      ? "net_revenue"
      : drillRows.some((r) => numericValue(r.gross_revenue) !== null)
        ? "gross_revenue"
        : null;

    const vals = metricKey
      ? drillRows.map((r) => numericValue(r[metricKey])).filter((v): v is number => v !== null).sort((a, b) => a - b)
      : [];

    let lower = 0;
    let upper = Infinity;
    let outliers: { id: string; date: string; value: number; reason: string; severity: "high" | "medium" }[] = [];

    if (vals.length >= 6 && metricKey) {
      const q1 = vals[Math.floor(vals.length * 0.25)];
      const q3 = vals[Math.floor(vals.length * 0.75)];
      const iqr = Math.max(1, q3 - q1);
      lower = Math.max(0, q1 - 1.5 * iqr);
      upper = q3 + 1.5 * iqr;

      outliers = drillRows
        .map((r, idx) => {
          const val = numericValue(r[metricKey]);
          if (val === null) return null;
          if (val > upper) {
            return {
              id: String(r.order_id ?? `Row #${idx + 1}`),
              date: String(r.order_date ?? r.date ?? "—").slice(0, 10),
              value: val,
              reason: `Above normal range (${formatMetricDisplay(upper, "currency", currency)})`,
              severity: "high" as const,
            };
          }
          if (val < lower) {
            return {
              id: String(r.order_id ?? `Row #${idx + 1}`),
              date: String(r.order_date ?? r.date ?? "—").slice(0, 10),
              value: val,
              reason: `Below normal range (${formatMetricDisplay(lower, "currency", currency)})`,
              severity: "medium" as const,
            };
          }
          return null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
    }

    const anomExp = experiments.find((e) => e.use_case === "anomaly_detection");
    const mlFlagged =
      anomExp && typeof anomExp.candidate_metrics.anomalies_flagged === "number"
        ? anomExp.candidate_metrics.anomalies_flagged
        : null;
    const mlRate =
      anomExp && typeof anomExp.candidate_metrics.anomaly_rate_pct === "number"
        ? anomExp.candidate_metrics.anomaly_rate_pct
        : null;

    const chartPoints = dash.time_series.map((pt) => {
      const val = pt.net_revenue ?? pt.gross_revenue ?? 0;
      return { date: pt.date.slice(5), value: val, flagged: val > upper || val < lower };
    });

    return {
      totalChecked: vals.length || dash.record_count,
      metricKey,
      lower,
      upper,
      outliers,
      outlierRate: vals.length > 0 ? Math.round((outliers.length / vals.length) * 1000) / 10 : 0,
      mlFlagged,
      mlRate,
      chartPoints,
    };
  }, [dash, drillRows, experiments, currency]);

  if (!analysis) {
    return (
      <EmptyState
        title="No Transaction Data for Anomaly Checks"
        description="Upload a dataset with numeric revenue or transaction amounts to detect outliers."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-sm border border-amber-500/30 bg-amber-500/10">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Statistical Outliers Found</div>
              <div className="mt-0.5 text-2xl font-medium tabular-nums">{analysis.outliers.length}</div>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-[var(--text-muted)]">
            {analysis.outlierRate}% of {analysis.totalChecked} checked rows
          </p>
        </Card>

        <Card className="p-4">
          <div className="text-[11px] text-[var(--text-muted)]">Normal Expected Range</div>
          <div className="mt-1 text-base font-medium tabular-nums">
            {Number.isFinite(analysis.upper)
              ? `${formatMetricDisplay(analysis.lower, "currency", currency)} – ${formatMetricDisplay(analysis.upper, "currency", currency)}`
              : "Insufficient rows"}
          </div>
          <p className="mt-2 text-[11px] text-[var(--text-muted)]">IQR outlier threshold</p>
        </Card>

        <Card className="p-4">
          <div className="text-[11px] text-[var(--text-muted)]">IsolationForest ML Scan</div>
          <div className="mt-1 text-2xl font-medium tabular-nums">
            {analysis.mlFlagged !== null ? `${analysis.mlFlagged} flagged` : "Not Run"}
          </div>
          <p className="mt-2 text-[11px] text-[var(--text-muted)]">
            {analysis.mlRate !== null ? `${analysis.mlRate}% anomaly rate` : "Run detector in Lab"}
          </p>
        </Card>

        <Card className="flex flex-col justify-between p-4">
          <div className="text-[11px] text-[var(--text-muted)]">ML Detector</div>
          <Button variant="secondary" className="mt-2 w-full" onClick={() => onOpenLab("anomaly_detection")}>
            Run IsolationForest Below ↓
          </Button>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-6">
          <h3 className="mb-3 text-sm font-medium">Daily Values &amp; Spike Monitor</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analysis.chartPoints}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={48} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" name="Daily Revenue" radius={[2, 2, 0, 0]}>
                  {analysis.chartPoints.map((pt, idx) => (
                    <Cell key={idx} fill={pt.flagged ? "#ef4444" : accentStart} fillOpacity={pt.flagged ? 0.95 : 0.65} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-6">
          <h3 className="mb-3 text-sm font-medium">Flagged Transactions for Review</h3>
          {analysis.outliers.length === 0 ? (
            <div className="flex items-center gap-2 rounded-sm border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-500">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              All checked records fall inside the normal statistical range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="pb-2">Order</th>
                    <th className="pb-2">Date</th>
                    <th className="pb-2 text-right">Amount</th>
                    <th className="pb-2 pl-3">Why Flagged</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {analysis.outliers.slice(0, 8).map((o) => (
                    <tr key={`${o.id}-${o.date}`}>
                      <td className="py-2 font-medium text-[var(--text-primary)]">{o.id}</td>
                      <td className="py-2 text-[var(--text-muted)]">{o.date}</td>
                      <td className="py-2 text-right tabular-nums text-[var(--text-primary)]">
                        {formatMetricDisplay(o.value, "currency", currency)}
                      </td>
                      <td className="py-2 pl-3">
                        <Badge tone={o.severity === "high" ? "danger" : "warning"}>{o.severity}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  5. CUSTOMER CHURN PREDICTION (HONEST READINESS VIEW)                      */
/* -------------------------------------------------------------------------- */
export function ChurnPredictionView({ dash }: CommonProps) {
  const requirements = [
    {
      label: "Unique Customer ID (`customer_id`)",
      ok: Boolean(dash && dash.dataset_id),
      note: "Needed to track repeat vs inactive customers over time.",
    },
    {
      label: "Longitudinal Customer History (6+ months)",
      ok: false,
      note: "Multiple purchase cycles are required to distinguish loyal vs churned users.",
    },
    {
      label: "Labeled Churn Outcome Column (`churned`: 0/1)",
      ok: false,
      note: "Historical examples of customers who actually stayed vs left.",
    },
  ];

  return (
    <div className="space-y-5">
      <Card className="border-amber-500/30 bg-amber-500/5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-amber-500/30 bg-amber-500/10">
              <ShieldAlert className="h-5 w-5 text-amber-500" />
            </div>
            <div>
              <h3 className="text-base font-medium text-[var(--text-primary)]">
                Customer Churn Prediction is Currently Unavailable
              </h3>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)]">
                NEXORA never fabricates churn probabilities. To accurately predict which customers are likely to stop
                buying, upload a dataset with repeat customer history and a labeled churn column.
              </p>
            </div>
          </div>
          <Badge tone="warning">Missing Required Data</Badge>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <h3 className="mb-4 text-sm font-medium">Readiness Checklist</h3>
          <div className="space-y-3">
            {requirements.map((req) => (
              <div
                key={req.label}
                className="flex items-start gap-3 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3.5 text-xs"
              >
                {req.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                )}
                <div>
                  <div className="font-medium text-[var(--text-primary)]">{req.label}</div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{req.note}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4">
            <Link to="/data-sources">
              <Button variant="secondary">
                Upload Customer History Dataset <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <div className="mb-3 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-medium">Example Columns to Include</h3>
          </div>
          <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
            <li>• <code className="font-mono-tech text-[11px] text-[var(--accent-primary)]">customer_id</code> — unique customer identifier</li>
            <li>• <code className="font-mono-tech text-[11px] text-[var(--accent-primary)]">signup_date</code> &amp; <code className="font-mono-tech text-[11px] text-[var(--accent-primary)]">last_order_date</code></li>
            <li>• <code className="font-mono-tech text-[11px] text-[var(--accent-primary)]">total_orders</code> &amp; <code className="font-mono-tech text-[11px] text-[var(--accent-primary)]">total_spend</code></li>
            <li>• <code className="font-mono-tech text-[11px] text-[var(--accent-primary)]">support_tickets</code> or <code className="font-mono-tech text-[11px] text-[var(--accent-primary)]">refund_count</code></li>
            <li>• <code className="font-mono-tech text-[11px] text-[var(--accent-primary)]">churned</code> — <strong className="text-[var(--text-primary)]">1</strong> (left) or <strong className="text-[var(--text-primary)]">0</strong> (active)</li>
          </ul>
          <div className="mt-4 flex items-center gap-2 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3 text-[11px] text-[var(--text-muted)]">
            <TrendingUp className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            Once uploaded, this section unlocks churn risk scores, retention insights, and high-risk customer alerts.
          </div>
        </Card>
      </div>
    </div>
  );
}
