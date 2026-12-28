import { useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Coins,
  Lightbulb,
  ShoppingCart,
  Star,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { AnalyticsDashboardOut, MlExperimentOut } from "../../types/platform";
import { Badge, Button, Card, EmptyState } from "../ui/Primitives";
import { CURRENCY_OPTIONS, type CurrencyOption, formatMetricDisplay } from "../../utils/currency";

interface Props {
  dash: AnalyticsDashboardOut | null;
  experiments: MlExperimentOut[];
  accentStart: string;
  accentEnd: string;
  currencyCode: string;
  onCurrencyChange: (code: string) => void;
  currency: CurrencyOption;
  onOpenLab: () => void;
}

interface PeriodBucket {
  key: string;
  label: string;
  revenue: number;
  grossRevenue: number;
  orders: number;
}

interface ForecastBarPoint {
  label: string;
  value: number;
  type: "actual" | "forecast";
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

function dampedLinearForecast(values: number[], steps: number): number[] {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return Array.from({ length: steps }, () => Math.max(0, values[0]));

  // Simple OLS slope across observed periods, damped slightly when history is short (< 4 periods)
  const xMean = (n - 1) / 2;
  const yMean = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (values[i] - yMean);
    den += (i - xMean) * (i - xMean);
  }
  const slope = den > 0 ? num / den : 0;
  const lastVal = values[n - 1];
  const damping = n >= 4 ? 0.85 : 0.45;

  const out: number[] = [];
  let prev = lastVal;
  for (let s = 1; s <= steps; s++) {
    const stepDelta = slope * Math.pow(damping, s);
    prev = Math.max(0, prev + stepDelta);
    out.push(Number(prev.toFixed(2)));
  }
  return out;
}

function compactAxis(val: number, symbol: string): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${symbol}${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 100_000 && symbol.includes("₹")) return `${symbol}${(val / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `${symbol}${(val / 1_000).toFixed(1)}K`;
  return `${symbol}${Math.round(val)}`;
}

export function SalesForecastDashboard({
  dash,
  experiments,
  accentStart,
  accentEnd,
  currencyCode,
  onCurrencyChange,
  currency,
  onOpenLab,
}: Props) {
  const computed = useMemo(() => {
    if (!dash || !dash.dataset_id || dash.time_series.length === 0) return null;

    const kpiMap = new Map(dash.kpis.map((k) => [k.metric_key, k]));
    const netKpi = kpiMap.get("net_revenue");
    const grossKpi = kpiMap.get("gross_revenue");
    const ordersKpi = kpiMap.get("orders");

    const hasGross = dash.time_series.some((pt) => pt.gross_revenue !== undefined);
    const hasNet = dash.time_series.some((pt) => pt.net_revenue !== undefined);
    const revenueLabel = hasNet ? "Net Revenue" : "Gross Revenue";
    const revenueValue =
      hasNet && netKpi?.status === "available" && netKpi.value !== null
        ? netKpi.value
        : hasGross && grossKpi?.status === "available" && grossKpi.value !== null
          ? grossKpi.value
          : dash.time_series.reduce((sum, pt) => sum + (pt.net_revenue ?? pt.gross_revenue ?? 0), 0);

    const grossValue =
      hasGross && grossKpi?.status === "available" && grossKpi.value !== null
        ? grossKpi.value
        : dash.time_series.reduce((sum, pt) => sum + (pt.gross_revenue ?? 0), 0);

    const totalOrders =
      ordersKpi?.status === "available" && ordersKpi.value !== null
        ? ordersKpi.value
        : dash.time_series.reduce((sum, pt) => sum + (pt.orders ?? 0), 0);

    // Build period buckets (monthly if >= 2 distinct months, else weekly slices)
    const monthMap = new Map<string, PeriodBucket>();
    for (const pt of dash.time_series) {
      const ym = pt.date.slice(0, 7);
      const existing = monthMap.get(ym) ?? {
        key: ym,
        label: formatMonthLabel(ym),
        revenue: 0,
        grossRevenue: 0,
        orders: 0,
      };
      existing.revenue += pt.net_revenue ?? pt.gross_revenue ?? 0;
      existing.grossRevenue += pt.gross_revenue ?? pt.net_revenue ?? 0;
      existing.orders += pt.orders ?? 0;
      monthMap.set(ym, existing);
    }

    const monthlyBuckets = Array.from(monthMap.values()).sort((a, b) => a.key.localeCompare(b.key));
    const useMonthly = monthlyBuckets.length >= 2;
    let buckets: PeriodBucket[] = monthlyBuckets;
    let periodUnit = "Month";

    if (!useMonthly) {
      // Split single-month daily points into up to 4 sequential windows so trend & forecast remain meaningful
      const chunkCount = Math.min(4, Math.max(2, Math.floor(dash.time_series.length / 5)));
      const chunkSize = Math.ceil(dash.time_series.length / chunkCount);
      buckets = [];
      for (let i = 0; i < dash.time_series.length; i += chunkSize) {
        const slice = dash.time_series.slice(i, i + chunkSize);
        buckets.push({
          key: `W${buckets.length + 1}`,
          label: `Wk ${buckets.length + 1}`,
          revenue: slice.reduce((s, p) => s + (p.net_revenue ?? p.gross_revenue ?? 0), 0),
          grossRevenue: slice.reduce((s, p) => s + (p.gross_revenue ?? p.net_revenue ?? 0), 0),
          orders: slice.reduce((s, p) => s + (p.orders ?? 0), 0),
        });
      }
      periodUnit = "Week";
    }

    const forecastSteps = buckets.length >= 4 ? 4 : 3;
    const revForecasts = dampedLinearForecast(
      buckets.map((b) => b.revenue),
      forecastSteps
    );
    const orderForecasts = dampedLinearForecast(
      buckets.map((b) => b.orders),
      forecastSteps
    );

    const lastBucket = buckets[buckets.length - 1];
    const prevBucket = buckets.length >= 2 ? buckets[buckets.length - 2] : null;
    const revChangePct =
      prevBucket && prevBucket.revenue > 0
        ? ((lastBucket.revenue - prevBucket.revenue) / prevBucket.revenue) * 100
        : null;
    const orderChangePct =
      prevBucket && prevBucket.orders > 0
        ? ((lastBucket.orders - prevBucket.orders) / prevBucket.orders) * 100
        : null;

    const nextRevForecast = revForecasts[0] ?? lastBucket.revenue;
    const nextOrderForecast = Math.round(orderForecasts[0] ?? lastBucket.orders);
    const forecastRevDeltaPct =
      lastBucket.revenue > 0 ? ((nextRevForecast - lastBucket.revenue) / lastBucket.revenue) * 100 : null;
    const forecastOrderDeltaPct =
      lastBucket.orders > 0 ? ((nextOrderForecast - lastBucket.orders) / lastBucket.orders) * 100 : null;

    const rate = currency.rateFromSource;
    const forecastBars: ForecastBarPoint[] = [
      ...buckets.slice(-3).map((b) => ({
        label: b.label,
        value: Number((b.revenue * rate).toFixed(2)),
        type: "actual" as const,
      })),
      ...revForecasts.map((val, idx) => ({
        label: useMonthly ? formatMonthLabel(nextMonthKey(lastBucket.key, idx + 1)) : `Next ${idx + 1}`,
        value: Number((val * rate).toFixed(2)),
        type: "forecast" as const,
      })),
    ];

    const trendSeries = dash.time_series.map((pt) => ({
      date: pt.date.slice(5),
      gross: hasGross ? Number(((pt.gross_revenue ?? 0) * rate).toFixed(2)) : undefined,
      net: hasNet ? Number(((pt.net_revenue ?? 0) * rate).toFixed(2)) : undefined,
      orders: pt.orders ?? 0,
    }));

    const sparkRev = buckets.map((b) => ({ v: Number((b.revenue * rate).toFixed(2)) }));
    const sparkOrders = buckets.map((b) => ({ v: b.orders }));

    // Top products table (fallback to category if top_products is empty)
    const rawBreakdown = dash.top_products.length > 0 ? dash.top_products : dash.by_category;
    const breakdownTitle = dash.top_products.length > 0 ? "Top Products" : "Top Categories";
    const totalBreakdown = rawBreakdown.reduce(
      (sum, b) => sum + (b.net_revenue ?? b.gross_revenue ?? 0),
      0
    );
    const topRows = rawBreakdown.slice(0, 5).map((b) => {
      const rev = b.net_revenue ?? b.gross_revenue ?? 0;
      const share = totalBreakdown > 0 ? Math.round((rev / totalBreakdown) * 100) : 0;
      return { name: b.dimension, share, revenue: rev, orders: b.orders };
    });

    // Latest best ML experiment match score if available
    const trainedRevExp = experiments.find((e) => e.use_case === "sales_forecasting" || e.use_case === "demand_forecasting");
    const bestMatchPct =
      trainedRevExp && typeof trainedRevExp.candidate_metrics.r2 === "number"
        ? Math.round(trainedRevExp.candidate_metrics.r2 * 1000) / 10
        : null;

    return {
      hasGross,
      hasNet,
      revenueLabel,
      revenueValue,
      grossValue,
      totalOrders,
      revChangePct,
      orderChangePct,
      nextRevForecast,
      nextOrderForecast,
      forecastRevDeltaPct,
      forecastOrderDeltaPct,
      forecastBars,
      trendSeries,
      sparkRev,
      sparkOrders,
      topRows,
      breakdownTitle,
      periodUnit,
      bucketCount: buckets.length,
      bestMatchPct,
      trainedUseCase: trainedRevExp?.use_case ?? null,
    };
  }, [dash, experiments, currency.rateFromSource]);

  if (!dash || !dash.dataset_id || !computed) {
    return (
      <EmptyState
        title="No Sales Time-Series Data Yet"
        description="Upload a dataset with order dates and revenue columns in Data Sources and confirm its schema mapping to unlock Sales & Revenue Forecasting."
      />
    );
  }

  const formatMoney = (v: number) => formatMetricDisplay(v, "currency", currency);

  return (
    <div className="space-y-5">
      {/* Compact Currency & Dataset Meta Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--text-muted)]">
          Showing live trends &amp; estimates from{" "}
          <strong className="text-[var(--text-primary)]">{dash.dataset_name}</strong> ({dash.record_count} records ·{" "}
          {computed.bucketCount} {computed.periodUnit.toLowerCase()} periods)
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
          <Badge tone="warning">Projections = Estimate</Badge>
        </div>
      </div>

      {/* Row 1: 4 Executive KPI Cards with Sparklines */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Total Sales (Orders) */}
        <Card className="relative overflow-hidden p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
                <ShoppingCart className="h-4 w-4 text-[var(--accent-primary)]" />
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Total Orders</div>
                <div className="mt-0.5 text-2xl font-medium leading-none tabular-nums text-[var(--text-primary)]">
                  {Math.round(computed.totalOrders).toLocaleString()}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            {computed.orderChangePct !== null ? (
              <span
                className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
                  computed.orderChangePct >= 0 ? "text-emerald-500" : "text-red-500"
                }`}
              >
                {computed.orderChangePct >= 0 ? (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5" />
                )}
                {computed.orderChangePct >= 0 ? "+" : ""}
                {computed.orderChangePct.toFixed(1)}% vs prior {computed.periodUnit.toLowerCase()}
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">All recorded orders</span>
            )}
            <div className="h-8 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.sparkOrders}>
                  <Area type="monotone" dataKey="v" stroke={accentStart} fill={accentStart} fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        {/* Card 2: Total Revenue */}
        <Card className="relative overflow-hidden p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
                <Wallet className="h-4 w-4 text-emerald-500" />
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Total {computed.revenueLabel}</div>
                <div className="mt-0.5 text-2xl font-medium leading-none tabular-nums text-[var(--text-primary)]">
                  {formatMoney(computed.revenueValue)}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            {computed.revChangePct !== null ? (
              <span
                className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
                  computed.revChangePct >= 0 ? "text-emerald-500" : "text-red-500"
                }`}
              >
                {computed.revChangePct >= 0 ? (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5" />
                )}
                {computed.revChangePct >= 0 ? "+" : ""}
                {computed.revChangePct.toFixed(1)}% vs prior {computed.periodUnit.toLowerCase()}
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">Observed total</span>
            )}
            <div className="h-8 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.sparkRev}>
                  <Area type="monotone" dataKey="v" stroke="#10b981" fill="#10b981" fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        {/* Card 3: Forecasted Orders */}
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--accent-soft)]">
                <TrendingUp className="h-4 w-4 text-[var(--accent-primary)]" />
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Forecasted Orders (Next {computed.periodUnit})
                </div>
                <div className="mt-0.5 text-2xl font-medium leading-none tabular-nums text-[var(--text-primary)]">
                  {computed.nextOrderForecast.toLocaleString()}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-3 text-[11px] text-[var(--text-muted)]">
            {computed.forecastOrderDeltaPct !== null ? (
              <span className={computed.forecastOrderDeltaPct >= 0 ? "text-emerald-500" : "text-amber-500"}>
                {computed.forecastOrderDeltaPct >= 0 ? "+" : ""}
                {computed.forecastOrderDeltaPct.toFixed(1)}% expected vs last {computed.periodUnit.toLowerCase()}
              </span>
            ) : (
              "Statistical trend estimate"
            )}
          </div>
        </Card>

        {/* Card 4: Forecasted Revenue */}
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-amber-500/10">
                <Coins className="h-4 w-4 text-amber-500" />
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Forecasted Revenue (Next {computed.periodUnit})
                </div>
                <div className="mt-0.5 text-2xl font-medium leading-none tabular-nums text-[var(--text-primary)]">
                  {formatMoney(computed.nextRevForecast)}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-3 text-[11px] text-[var(--text-muted)]">
            {computed.forecastRevDeltaPct !== null ? (
              <span className={computed.forecastRevDeltaPct >= 0 ? "text-emerald-500" : "text-amber-500"}>
                {computed.forecastRevDeltaPct >= 0 ? "+" : ""}
                {computed.forecastRevDeltaPct.toFixed(1)}% expected vs last {computed.periodUnit.toLowerCase()}
              </span>
            ) : (
              "Statistical trend estimate"
            )}
          </div>
        </Card>
      </div>

      {/* Row 2: Sales & Revenue Trend (8 cols) + Forecast Summary (4 cols) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-medium">Sales &amp; Revenue Trend</h3>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
              {computed.hasGross && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accentStart }} />
                  Gross
                </span>
              )}
              {computed.hasNet && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "#10b981" }} />
                  Net
                </span>
              )}
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={computed.trendSeries}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis
                  tick={{ fontSize: 10, fill: "var(--text-muted)" }}
                  tickFormatter={(v) => compactAxis(v, currency.symbol.trim())}
                  width={54}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                    borderRadius: "2px",
                    fontSize: "11px",
                  }}
                />
                {computed.hasGross && (
                  <Line
                    type="monotone"
                    dataKey="gross"
                    name={`Gross Revenue (${currency.symbol.trim()})`}
                    stroke={accentStart}
                    strokeWidth={2}
                    dot={{ r: 2 }}
                  />
                )}
                {computed.hasNet && (
                  <Line
                    type="monotone"
                    dataKey="net"
                    name={`Net Revenue (${currency.symbol.trim()})`}
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ r: 2 }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-5 lg:col-span-4">
          <div>
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-medium">Forecast Summary</h3>
            </div>
            <div className="mt-4 rounded-sm border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)]/50 p-4">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Next {computed.periodUnit} Predictions
              </div>
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[11px] text-[var(--text-secondary)]">Orders</div>
                  <div className="mt-0.5 text-xl font-medium tabular-nums text-[var(--text-primary)]">
                    {computed.nextOrderForecast.toLocaleString()}
                  </div>
                  {computed.forecastOrderDeltaPct !== null && (
                    <div
                      className={`mt-0.5 text-[11px] font-medium ${
                        computed.forecastOrderDeltaPct >= 0 ? "text-emerald-500" : "text-amber-500"
                      }`}
                    >
                      {computed.forecastOrderDeltaPct >= 0 ? "↑ +" : "↓ "}
                      {computed.forecastOrderDeltaPct.toFixed(1)}%
                    </div>
                  )}
                </div>
                <div className="border-l border-[var(--border-subtle)] pl-4">
                  <div className="text-[11px] text-[var(--text-secondary)]">Revenue</div>
                  <div className="mt-0.5 text-xl font-medium tabular-nums text-[var(--text-primary)]">
                    {formatMoney(computed.nextRevForecast)}
                  </div>
                  {computed.forecastRevDeltaPct !== null && (
                    <div
                      className={`mt-0.5 text-[11px] font-medium ${
                        computed.forecastRevDeltaPct >= 0 ? "text-emerald-500" : "text-amber-500"
                      }`}
                    >
                      {computed.forecastRevDeltaPct >= 0 ? "↑ +" : "↓ "}
                      {computed.forecastRevDeltaPct.toFixed(1)}%
                    </div>
                  )}
                </div>
              </div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-muted)]">
              Estimated from a damped linear trend across {computed.bucketCount} observed{" "}
              {computed.periodUnit.toLowerCase()} periods. More months of history improves forecast stability.
            </p>
          </div>
            <Button variant="secondary" className="mt-4 w-full" onClick={onOpenLab}>
              Train / Inspect Model ↓
            </Button>
        </Card>
      </div>

      {/* Row 3: Top Products (4) + Revenue Forecast Bars (4) + Key Insights (4) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-4">
          <div className="mb-3 flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-medium">{computed.breakdownTitle}</h3>
          </div>
          {computed.topRows.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Map product or category columns to see top contributors.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="pb-2 font-medium">Name</th>
                    <th className="pb-2 text-right font-medium">Share</th>
                    <th className="pb-2 text-right font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {computed.topRows.map((row) => (
                    <tr key={row.name}>
                      <td className="py-2.5 pr-2 font-medium text-[var(--text-primary)]">{row.name}</td>
                      <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">{row.share}%</td>
                      <td className="py-2.5 pl-2 text-right tabular-nums text-[var(--text-primary)]">
                        {formatMoney(row.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-5 lg:col-span-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Revenue Forecast</h3>
            <div className="flex items-center gap-2.5 text-[10px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: accentStart }} />
                Actual
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs opacity-40" style={{ backgroundColor: accentEnd }} />
                Forecast
              </span>
            </div>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={computed.forecastBars}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis
                  tick={{ fontSize: 10, fill: "var(--text-muted)" }}
                  tickFormatter={(v) => compactAxis(v, currency.symbol.trim())}
                  width={48}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                    borderRadius: "2px",
                    fontSize: "11px",
                  }}
                />
                <Bar dataKey="value" name={`Revenue (${currency.symbol.trim()})`} radius={[2, 2, 0, 0]}>
                  {computed.forecastBars.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.type === "actual" ? accentStart : accentEnd}
                      fillOpacity={entry.type === "actual" ? 0.95 : 0.35}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-4">
          <div className="mb-3 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-medium">Key Insights</h3>
          </div>
          <div className="space-y-3 text-xs">
            <div className="flex items-start gap-2.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                <TrendingUp className="h-3.5 w-3.5" />
              </div>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {computed.revChangePct !== null ? (
                  <>
                    Revenue is{" "}
                    <strong className={computed.revChangePct >= 0 ? "text-emerald-500" : "text-red-500"}>
                      {computed.revChangePct >= 0 ? "up" : "down"} {Math.abs(computed.revChangePct).toFixed(1)}%
                    </strong>{" "}
                    compared to the prior {computed.periodUnit.toLowerCase()}.
                  </>
                ) : (
                  <>
                    Recorded <strong className="text-[var(--text-primary)]">{formatMoney(computed.revenueValue)}</strong>{" "}
                    total {computed.revenueLabel.toLowerCase()} across {Math.round(computed.totalOrders)} orders.
                  </>
                )}
              </p>
            </div>

            <div className="flex items-start gap-2.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                <Target className="h-3.5 w-3.5" />
              </div>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                Next {computed.periodUnit.toLowerCase()} revenue is projected at{" "}
                <strong className="text-[var(--text-primary)]">{formatMoney(computed.nextRevForecast)}</strong>
                {computed.forecastRevDeltaPct !== null && (
                  <>
                    {" "}
                    ({computed.forecastRevDeltaPct >= 0 ? "+" : ""}
                    {computed.forecastRevDeltaPct.toFixed(1)}% vs latest period)
                  </>
                )}
                .
              </p>
            </div>

            <div className="flex items-start gap-2.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
                <Star className="h-3.5 w-3.5" />
              </div>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {computed.topRows[0] ? (
                  <>
                    <strong className="text-[var(--text-primary)]">{computed.topRows[0].name}</strong> is the top
                    contributor at <strong>{computed.topRows[0].share}%</strong> of revenue.
                  </>
                ) : (
                  <>Add product or category mapping to highlight your top revenue driver.</>
                )}
                {computed.bestMatchPct !== null && (
                  <>
                    {" "}
                    Latest ML model fit: <strong>{computed.bestMatchPct}%</strong>.
                  </>
                )}
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
