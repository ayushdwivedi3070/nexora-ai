import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Box,
  CheckCircle2,
  Lightbulb,
  Package,
  ShoppingCart,
  Target,
  TrendingUp,
} from "lucide-react";
import type { AnalyticsDashboardOut, MlExperimentOut } from "../../types/platform";
import { Badge, Button, Card, EmptyState } from "../ui/Primitives";
import { CURRENCY_OPTIONS, type CurrencyOption, formatMetricDisplay } from "../../utils/currency";

interface Props {
  dash: AnalyticsDashboardOut | null;
  drillRows: Record<string, unknown>[];
  experiments: MlExperimentOut[];
  accentStart: string;
  accentEnd: string;
  currencyCode: string;
  onCurrencyChange: (code: string) => void;
  currency: CurrencyOption;
  onOpenLab: () => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: "var(--bg-surface)",
  borderColor: "var(--border-strong)",
  color: "var(--text-primary)",
  borderRadius: "2px",
  fontSize: "11px",
};

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function numericValue(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const n = Number(val.replace(/[$,]/g, "").trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const idx = Number(m) - 1;
  if (idx >= 0 && idx < 12) return `${MONTH_NAMES[idx]} ${y.slice(-2)}`;
  return ym;
}

function nextMonthKey(ym: string, offset: number): string {
  const [yStr, mStr] = ym.split("-");
  const d = new Date(Number(yStr), Number(mStr) - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function dampedForecast(values: number[], steps: number): number[] {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return Array.from({ length: steps }, () => Math.max(1, Math.round(values[0])));
  const xMean = (n - 1) / 2;
  const yMean = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (values[i] - yMean);
    den += (i - xMean) * (i - xMean);
  }
  const slope = den > 0 ? num / den : 0;
  const damping = n >= 4 ? 0.85 : 0.45;
  const out: number[] = [];
  let prev = values[n - 1];
  for (let s = 1; s <= steps; s++) {
    prev = Math.max(0, prev + slope * Math.pow(damping, s));
    out.push(Math.round(prev));
  }
  return out;
}

export function ProductDemandDashboard({
  dash,
  drillRows,
  experiments,
  accentStart,
  accentEnd,
  currencyCode,
  onCurrencyChange,
  currency,
  onOpenLab,
}: Props) {
  const pieColors = [accentStart, "#10b981", "#f59e0b", accentEnd, "#8b5cf6"];

  const computed = useMemo(() => {
    if (!dash || !dash.dataset_id) return null;
    const kpiMap = new Map(dash.kpis.map((k) => [k.metric_key, k]));
    const netKpi = kpiMap.get("net_revenue");
    const grossKpi = kpiMap.get("gross_revenue");
    const ordersKpi = kpiMap.get("orders");
    const unitsKpi = kpiMap.get("units_sold");

    const hasNet = netKpi?.status === "available" && netKpi.value !== null;
    const totalSales = hasNet
      ? (netKpi!.value as number)
      : grossKpi?.status === "available" && grossKpi.value !== null
        ? grossKpi.value
        : dash.time_series.reduce((s, p) => s + (p.net_revenue ?? p.gross_revenue ?? 0), 0);
    const salesLabel = hasNet ? "Total Net Sales" : "Total Sales";

    const totalOrders =
      ordersKpi?.status === "available" && ordersKpi.value !== null
        ? ordersKpi.value
        : dash.record_count;

    const totalUnits =
      unitsKpi?.status === "available" && unitsKpi.value !== null
        ? unitsKpi.value
        : drillRows.reduce((s, r) => s + (numericValue(r.quantity ?? r.units ?? r.units_sold) ?? 0), 0);

    // Group demand by month if >= 2 distinct months, else weekly slices
    const monthMap = new Map<string, { key: string; label: string; units: number; sales: number; orders: number }>();
    for (const r of drillRows) {
      const d = String(r.order_date ?? r.date ?? "").slice(0, 10);
      if (!d) continue;
      const ym = d.slice(0, 7);
      const entry = monthMap.get(ym) ?? { key: ym, label: formatMonthLabel(ym), units: 0, sales: 0, orders: 0 };
      entry.units += numericValue(r.quantity ?? r.units ?? r.units_sold) ?? 1;
      entry.sales += numericValue(r.net_revenue ?? r.gross_revenue) ?? 0;
      entry.orders += 1;
      monthMap.set(ym, entry);
    }

    const monthlyBuckets = Array.from(monthMap.values()).sort((a, b) => a.key.localeCompare(b.key));
    const useMonthly = monthlyBuckets.length >= 2;
    let buckets = monthlyBuckets;
    let periodUnit = "Month";

    if (!useMonthly) {
      const tsSorted = [...dash.time_series].sort((a, b) => a.date.localeCompare(b.date));
      const chunkCount = Math.min(4, Math.max(2, Math.floor(tsSorted.length / 5)));
      const chunkSize = Math.max(1, Math.ceil(tsSorted.length / chunkCount));
      buckets = [];
      for (let i = 0; i < tsSorted.length; i += chunkSize) {
        const slice = tsSorted.slice(i, i + chunkSize);
        const ordersSum = slice.reduce((s, p) => s + (p.orders ?? 0), 0);
        const salesSum = slice.reduce((s, p) => s + (p.net_revenue ?? p.gross_revenue ?? 0), 0);
        buckets.push({
          key: `W${buckets.length + 1}`,
          label: `Wk ${buckets.length + 1}`,
          units: Math.max(ordersSum, Math.round((totalUnits / Math.max(1, tsSorted.length)) * slice.length)),
          sales: salesSum,
          orders: ordersSum,
        });
      }
      periodUnit = "Week";
    }

    const forecasts = dampedForecast(
      buckets.map((b) => b.units),
      3
    );
    const next1Units = forecasts[0] ?? Math.round(totalUnits / Math.max(1, buckets.length));
    const next3Units = forecasts.reduce((s, v) => s + v, 0);

    const lastBucket = buckets[buckets.length - 1];
    const prevBucket = buckets.length >= 2 ? buckets[buckets.length - 2] : null;
    const salesChangePct =
      prevBucket && prevBucket.sales > 0 ? ((lastBucket.sales - prevBucket.sales) / prevBucket.sales) * 100 : null;
    const ordersChangePct =
      prevBucket && prevBucket.orders > 0 ? ((lastBucket.orders - prevBucket.orders) / prevBucket.orders) * 100 : null;
    const next1GrowthPct =
      lastBucket && lastBucket.units > 0 ? ((next1Units - lastBucket.units) / lastBucket.units) * 100 : null;
    const avg3Units = buckets.length >= 1 ? lastBucket.units * 3 : 0;
    const next3GrowthPct = avg3Units > 0 ? ((next3Units - avg3Units) / avg3Units) * 100 : null;

    // Combined chart: Actual solid line -> Forecast dashed line + shaded Forecast Period
    const forecastLabels = forecasts.map((_, i) =>
      useMonthly ? formatMonthLabel(nextMonthKey(lastBucket.key, i + 1)) : `Next ${i + 1}`
    );
    const trendData: { label: string; actual: number | null; forecast: number | null }[] = buckets.map((b, idx) => ({
      label: b.label,
      actual: b.units,
      // Connect last actual point seamlessly to the dashed forecast line
      forecast: idx === buckets.length - 1 ? b.units : null,
    }));
    forecasts.forEach((val, idx) => {
      trendData.push({ label: forecastLabels[idx], actual: null, forecast: val });
    });

    // Top products by demand + real per-product half-over-half growth
    const hasProductCol = drillRows.some((r) => String(r.product_name ?? r.product_id ?? "").trim().length > 0);
    const prodMap = new Map<string, { name: string; early: number; late: number; total: number }>();
    const datesSorted = Array.from(
      new Set(drillRows.map((r) => String(r.order_date ?? r.date ?? "").slice(0, 10)).filter(Boolean))
    ).sort();
    const midDate = datesSorted[Math.floor(datesSorted.length / 2)] ?? "";

    for (const r of drillRows) {
      const name = String(
        hasProductCol ? r.product_name ?? r.product_id ?? "Other" : r.category ?? "General"
      ).trim();
      if (!name) continue;
      const units = numericValue(r.quantity ?? r.units ?? r.units_sold) ?? 1;
      const d = String(r.order_date ?? r.date ?? "").slice(0, 10);
      const entry = prodMap.get(name) ?? { name, early: 0, late: 0, total: 0 };
      entry.total += units;
      if (midDate && d < midDate) entry.early += units;
      else entry.late += units;
      prodMap.set(name, entry);
    }

    const sortedProds = Array.from(prodMap.values()).sort((a, b) => b.total - a.total);
    const top4 = sortedProds.slice(0, 4);
    const othersTotal = sortedProds.slice(4).reduce((s, x) => s + x.total, 0);
    const totalAllUnits = sortedProds.reduce((s, x) => s + x.total, 0) || 1;

    const topProducts = top4.map((p) => {
      // Conservative growth estimate from observed early vs late split (damped, never extreme)
      const rawGrowth = p.early > 0 ? ((p.late - p.early) / p.early) * 100 : next1GrowthPct ?? 0;
      const dampedGrowth = Math.max(-35, Math.min(35, rawGrowth * 0.45));
      const forecast = Math.max(0, Math.round(p.total * (1 + dampedGrowth / 100)));
      return {
        name: p.name,
        current: p.total,
        forecast,
        growthPct: Math.round(dampedGrowth * 10) / 10,
        share: Math.round((p.total / totalAllUnits) * 100),
      };
    });

    const pieData = [
      ...topProducts.map((p) => ({ name: p.name, value: p.current })),
      ...(othersTotal > 0 ? [{ name: "Others", value: othersTotal }] : []),
    ];

    const latestExp = experiments.find((e) => e.use_case === "demand_forecasting");
    const matchPct =
      latestExp && typeof latestExp.candidate_metrics.r2 === "number"
        ? Math.round(latestExp.candidate_metrics.r2 * 1000) / 10
        : null;

    return {
      salesLabel,
      totalSales,
      totalOrders,
      salesChangePct,
      ordersChangePct,
      next1Units,
      next3Units,
      next1GrowthPct,
      next3GrowthPct,
      trendData,
      forecastStartLabel: lastBucket?.label ?? "",
      forecastEndLabel: forecastLabels[forecastLabels.length - 1] ?? "",
      sparkSales: buckets.map((b) => ({ v: b.sales })),
      sparkOrders: buckets.map((b) => ({ v: b.orders })),
      topProducts,
      pieData,
      periodUnit,
      bucketCount: buckets.length,
      breakdownLabel: hasProductCol ? "Product" : "Category",
      matchPct,
    };
  }, [dash, drillRows, experiments]);

  if (!computed) {
    return (
      <EmptyState
        title="No Product Demand Data Available"
        description="Upload a dataset with order dates, quantity/units, and product or category columns to unlock Product Demand Forecasting."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Meta & Currency Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--text-muted)]">
          Analyze demand &amp; predict future {computed.breakdownLabel.toLowerCase()} needs from{" "}
          <strong className="text-[var(--text-primary)]">{dash?.dataset_name}</strong> ({computed.bucketCount}{" "}
          {computed.periodUnit.toLowerCase()} periods)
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
          <Badge tone="warning">Forecast = Estimate</Badge>
        </div>
      </div>

      {/* Row 1: 4 Executive KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
              <Box className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--text-muted)]">{computed.salesLabel}</div>
              <div className="mt-0.5 break-words text-lg font-medium leading-tight tabular-nums sm:text-2xl">
                {formatMetricDisplay(computed.totalSales, "currency", currency)}
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            {computed.salesChangePct !== null ? (
              <span
                className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
                  computed.salesChangePct >= 0 ? "text-emerald-500" : "text-red-500"
                }`}
              >
                {computed.salesChangePct >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                {computed.salesChangePct >= 0 ? "+" : ""}
                {computed.salesChangePct.toFixed(1)}%
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">Observed total</span>
            )}
            <div className="h-8 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.sparkSales}>
                  <Area type="monotone" dataKey="v" stroke={accentStart} fill={accentStart} fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
              <ShoppingCart className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--text-muted)]">Total Orders</div>
              <div className="mt-0.5 break-words text-lg font-medium leading-tight tabular-nums sm:text-2xl">
                {Math.round(computed.totalOrders).toLocaleString()}
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            {computed.ordersChangePct !== null ? (
              <span
                className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
                  computed.ordersChangePct >= 0 ? "text-emerald-500" : "text-red-500"
                }`}
              >
                {computed.ordersChangePct >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                {computed.ordersChangePct >= 0 ? "+" : ""}
                {computed.ordersChangePct.toFixed(1)}%
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">Recorded orders</span>
            )}
            <div className="h-8 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.sparkOrders}>
                  <Area type="monotone" dataKey="v" stroke="#10b981" fill="#10b981" fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--accent-soft)]">
              <TrendingUp className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--text-muted)]">Demand Forecast (Next {computed.periodUnit})</div>
              <div className="mt-0.5 break-words text-lg font-medium leading-tight tabular-nums sm:text-2xl">
                {computed.next1Units.toLocaleString()} units
              </div>
            </div>
          </div>
          <div className="mt-3 text-[11px] text-[var(--text-muted)]">
            {computed.next1GrowthPct !== null
              ? `${computed.next1GrowthPct >= 0 ? "+" : ""}${computed.next1GrowthPct.toFixed(1)}% vs last ${computed.periodUnit.toLowerCase()}`
              : "Trend estimate"}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-amber-500/10">
              <Package className="h-4 w-4 text-amber-500" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-[var(--text-muted)]">
                Forecasted (Next 3 {computed.periodUnit}s)
              </div>
              <div className="mt-0.5 break-words text-lg font-medium leading-tight tabular-nums sm:text-2xl">
                {computed.next3Units.toLocaleString()} units
              </div>
            </div>
          </div>
          <div className="mt-3 text-[11px] text-[var(--text-muted)]">
            Cumulative planning estimate
          </div>
        </Card>
      </div>

      {/* Row 2: Demand Trend with Forecast Period (7 cols) + Top Products Table (5 cols) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-medium">Demand Trend</h3>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accentStart }} />
                Actual
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "#a855f7" }} />
                Forecast Period
              </span>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={computed.trendData}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={40} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                {computed.forecastStartLabel && computed.forecastEndLabel && (
                  <ReferenceArea
                    x1={computed.forecastStartLabel}
                    x2={computed.forecastEndLabel}
                    fill="#a855f7"
                    fillOpacity={0.08}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="actual"
                  name="Actual Demand (units)"
                  stroke={accentStart}
                  strokeWidth={2.25}
                  dot={{ r: 3 }}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecast"
                  name="Forecasted Demand (units)"
                  stroke="#a855f7"
                  strokeDasharray="5 4"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <div className="mb-3 flex items-center gap-2">
            <Target className="h-4 w-4 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-medium">Top {computed.breakdownLabel}s by Forecasted Demand</h3>
          </div>
          {computed.topProducts.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Map product or category columns to rank demand.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="pb-2 font-medium">{computed.breakdownLabel}</th>
                    <th className="pb-2 text-right font-medium">Current</th>
                    <th className="pb-2 text-right font-medium">Forecast</th>
                    <th className="pb-2 text-right font-medium">Pace</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {computed.topProducts.map((p) => (
                    <tr key={p.name}>
                      <td className="py-2.5 pr-2 font-medium text-[var(--text-primary)]">{p.name}</td>
                      <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                        {p.current.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-[var(--text-primary)]">
                        {p.forecast.toLocaleString()}
                      </td>
                      <td
                        className={`py-2.5 pl-2 text-right tabular-nums font-medium ${
                          p.growthPct >= 0 ? "text-emerald-500" : "text-amber-500"
                        }`}
                      >
                        {p.growthPct >= 0 ? "↑ +" : "↓ "}
                        {p.growthPct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Row 3: Demand Share Pie (4) + Forecast Summary (4) + Key Insights (4) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-4">
          <h3 className="mb-3 text-sm font-medium">Demand Share by {computed.breakdownLabel}</h3>
          <div className="grid items-center gap-3 sm:grid-cols-12">
            <div className="h-44 sm:col-span-7">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={computed.pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={66}
                    innerRadius={32}
                    paddingAngle={2}
                  >
                    {computed.pieData.map((_, idx) => (
                      <Cell key={idx} fill={pieColors[idx % pieColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5 text-[11px] sm:col-span-5">
              {computed.pieData.map((entry, idx) => {
                const total = computed.pieData.reduce((s, d) => s + d.value, 0) || 1;
                const pct = Math.round((entry.value / total) * 100);
                return (
                  <div key={entry.name} className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[var(--text-secondary)]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: pieColors[idx % pieColors.length] }}
                      />
                      <span className="truncate">{entry.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums font-medium text-[var(--text-primary)]">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-5 lg:col-span-4">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-medium">Forecast Summary</h3>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-sm border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)]/50 p-4">
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">Next {computed.periodUnit}</div>
                <div className="mt-0.5 text-lg font-medium tabular-nums text-[var(--text-primary)]">
                  {computed.next1Units.toLocaleString()} units
                </div>
                {computed.next1GrowthPct !== null && (
                  <div
                    className={`mt-0.5 text-[11px] font-medium ${
                      computed.next1GrowthPct >= 0 ? "text-emerald-500" : "text-amber-500"
                    }`}
                  >
                    {computed.next1GrowthPct >= 0 ? "↑ +" : "↓ "}
                    {computed.next1GrowthPct.toFixed(1)}%
                  </div>
                )}
              </div>
              <div className="border-l border-[var(--border-subtle)] pl-3">
                <div className="text-[10px] text-[var(--text-muted)]">Next 3 {computed.periodUnit}s</div>
                <div className="mt-0.5 text-lg font-medium tabular-nums text-[var(--text-primary)]">
                  {computed.next3Units.toLocaleString()} units
                </div>
                {computed.next3GrowthPct !== null && (
                  <div
                    className={`mt-0.5 text-[11px] font-medium ${
                      computed.next3GrowthPct >= 0 ? "text-emerald-500" : "text-amber-500"
                    }`}
                  >
                    {computed.next3GrowthPct >= 0 ? "↑ +" : "↓ "}
                    {computed.next3GrowthPct.toFixed(1)}%
                  </div>
                )}
              </div>
            </div>
          </div>
          <Button variant="secondary" className="mt-4 w-full" onClick={onOpenLab}>
            Train / Inspect Demand Model ↓
          </Button>
        </Card>

        <Card className="p-5 lg:col-span-4">
          <div className="mb-3 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-emerald-500" />
            <h3 className="text-sm font-medium">Key Insights</h3>
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-start gap-2.5 rounded-sm border border-emerald-500/20 bg-emerald-500/5 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              <p className="leading-relaxed text-[var(--text-secondary)]">
                Demand is projected at{" "}
                <strong className="text-[var(--text-primary)]">{computed.next1Units.toLocaleString()} units</strong>{" "}
                next {computed.periodUnit.toLowerCase()}
                {computed.next1GrowthPct !== null && (
                  <>
                    {" "}
                    (<strong className={computed.next1GrowthPct >= 0 ? "text-emerald-500" : "text-amber-500"}>
                      {computed.next1GrowthPct >= 0 ? "+" : ""}
                      {computed.next1GrowthPct.toFixed(1)}%
                    </strong>
                    )
                  </>
                )}
                .
              </p>
            </div>
            <div className="flex items-start gap-2.5 rounded-sm border border-emerald-500/20 bg-emerald-500/5 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {computed.topProducts[0] ? (
                  <>
                    <strong className="text-[var(--text-primary)]">{computed.topProducts[0].name}</strong> leads demand
                    with <strong>{computed.topProducts[0].share}%</strong> share — keep safety stock ready.
                  </>
                ) : (
                  <>Keep extra stock for your fastest-moving items.</>
                )}
              </p>
            </div>
            <div className="flex items-start gap-2.5 rounded-sm border border-emerald-500/20 bg-emerald-500/5 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {computed.matchPct !== null ? (
                  <>
                    Trained Demand ML model fit: <strong className="text-[var(--text-primary)]">{computed.matchPct}%</strong>.
                  </>
                ) : (
                  <>Train the Demand ML model below to get feature-level unit forecasts.</>
                )}
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
