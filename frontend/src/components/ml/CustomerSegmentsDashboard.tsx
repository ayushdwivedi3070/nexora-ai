import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  Crown,
  Repeat,
  ShoppingBag,
  UserPlus,
  Users,
  Wallet,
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

interface SegmentRow {
  id: string;
  name: string;
  description: string;
  count: number;
  revenue: number;
  sharePct: number;
  avgValue: number;
  color: string;
  icon: "new" | "returning" | "vip" | "atrisk";
  members: { label: string; orders: number; spend: number; lastDate: string }[];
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

function renderSegIcon(icon: SegmentRow["icon"], color: string) {
  const cls = "h-3.5 w-3.5";
  return (
    <span
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm"
      style={{ backgroundColor: `${color}22`, color }}
    >
      {icon === "vip" ? (
        <Crown className={cls} />
      ) : icon === "returning" ? (
        <Repeat className={cls} />
      ) : icon === "atrisk" ? (
        <AlertTriangle className={cls} />
      ) : (
        <UserPlus className={cls} />
      )}
    </span>
  );
}

export function CustomerSegmentsDashboard({
  dash,
  drillRows,
  experiments,
  accentStart,
  currencyCode,
  onCurrencyChange,
  currency,
  onOpenLab,
}: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const computed = useMemo(() => {
    if (!dash || !dash.dataset_id) return null;

    const palette = [accentStart, "#10b981", "#8b5cf6", "#f59e0b"];
    const hasCustomerCol = drillRows.some((r) => String(r.customer_id ?? "").trim().length > 0);

    // Sparkline from real time_series
    const sparkOrders = dash.time_series.map((p) => ({ v: p.orders ?? 0 }));
    const sparkRev = dash.time_series.map((p) => ({ v: p.net_revenue ?? p.gross_revenue ?? 0 }));

    let segments: SegmentRow[] = [];
    let totalEntities = 0;
    let activeCount = 0;
    let repeatCount = 0;
    let totalRevenue = 0;
    let entityLabel = "Customers";

    if (hasCustomerCol) {
      const custMap = new Map<string, { id: string; orders: number; spend: number; lastDate: string }>();
      let maxTime = 0;
      let minTime = Infinity;

      for (const r of drillRows) {
        const cid = String(r.customer_id ?? "").trim();
        if (!cid) continue;
        const spend = numVal(r.net_revenue ?? r.gross_revenue) ?? 0;
        const dStr = String(r.order_date ?? r.date ?? "").slice(0, 10);
        const t = dStr ? Date.parse(dStr) : NaN;
        if (!Number.isNaN(t)) {
          if (t > maxTime) maxTime = t;
          if (t < minTime) minTime = t;
        }
        const prev = custMap.get(cid) ?? { id: cid, orders: 0, spend: 0, lastDate: dStr };
        prev.orders += 1;
        prev.spend += spend;
        if (dStr && (!prev.lastDate || dStr > prev.lastDate)) prev.lastDate = dStr;
        custMap.set(cid, prev);
      }

      const customers = Array.from(custMap.values());
      totalEntities = customers.length;
      repeatCount = customers.filter((c) => c.orders >= 2).length;
      totalRevenue = customers.reduce((s, c) => s + c.spend, 0);

      const spends = customers.map((c) => c.spend).sort((a, b) => a - b);
      const vipCutoff = spends.length > 0 ? spends[Math.floor(spends.length * 0.75)] : 0;
      const spanDays = maxTime > minTime && minTime < Infinity ? (maxTime - minTime) / 86_400_000 : 0;
      const inactiveCutoffDays = spanDays >= 45 ? 30 : Math.max(14, Math.floor(spanDays * 0.5));

      const vip: typeof customers = [];
      const returning: typeof customers = [];
      const atrisk: typeof customers = [];
      const newer: typeof customers = [];

      for (const c of customers) {
        const daysSince = c.lastDate && maxTime > 0 ? (maxTime - Date.parse(c.lastDate)) / 86_400_000 : 0;
        if (c.spend >= vipCutoff && c.spend > 0) {
          vip.push(c);
        } else if (c.orders >= 2) {
          returning.push(c);
        } else if (spanDays >= 21 && daysSince > inactiveCutoffDays) {
          atrisk.push(c);
        } else {
          newer.push(c);
        }
      }
      activeCount = vip.length + returning.length + newer.length;

      const buildRow = (
        id: string,
        name: string,
        description: string,
        list: typeof customers,
        color: string,
        icon: SegmentRow["icon"]
      ): SegmentRow => {
        const rev = list.reduce((s, c) => s + c.spend, 0);
        return {
          id,
          name,
          description,
          count: list.length,
          revenue: rev,
          sharePct: totalEntities > 0 ? Math.round((list.length / totalEntities) * 1000) / 10 : 0,
          avgValue: list.length > 0 ? rev / list.length : 0,
          color,
          icon,
          members: list
            .sort((a, b) => b.spend - a.spend)
            .slice(0, 6)
            .map((c) => ({ label: c.id, orders: c.orders, spend: c.spend, lastDate: c.lastDate || "—" })),
        };
      };

      segments = [
        buildRow("new", "New Customers", "Single-purchase recent customers.", newer, palette[0], "new"),
        buildRow(
          "returning",
          "Returning Customers",
          "Customers who have purchased more than once.",
          returning,
          palette[1],
          "returning"
        ),
        buildRow(
          "vip",
          "VIP Customers",
          `Top-value buyers (spend ≥ ${formatMetricDisplay(vipCutoff, "currency", currency)}).`,
          vip,
          palette[2],
          "vip"
        ),
        buildRow(
          "atrisk",
          "At-Risk Customers",
          `Inactive for more than ${inactiveCutoffDays} days in this dataset.`,
          atrisk,
          palette[3],
          "atrisk"
        ),
      ].filter((s) => s.count > 0);
    } else {
      // Honest fallback when customer_id column isn't present
      entityLabel = "Orders";
      const src = dash.by_channel.length > 0 ? dash.by_channel : dash.by_region.length > 0 ? dash.by_region : dash.by_category;
      const srcLabel = dash.by_channel.length > 0 ? "channel" : dash.by_region.length > 0 ? "region" : "category";
      totalEntities = src.reduce((s, b) => s + b.orders, 0);
      activeCount = src.length;
      totalRevenue = src.reduce((s, b) => s + (b.net_revenue ?? b.gross_revenue ?? 0), 0);

      segments = src.slice(0, 4).map((b, idx) => {
        const rev = b.net_revenue ?? b.gross_revenue ?? 0;
        const icons: SegmentRow["icon"][] = ["new", "returning", "vip", "atrisk"];
        return {
          id: b.dimension,
          name: b.dimension,
          description: `Orders grouped by ${srcLabel} dimension (map customer_id for buyer-level RFM).`,
          count: b.orders,
          revenue: rev,
          sharePct: totalEntities > 0 ? Math.round((b.orders / totalEntities) * 1000) / 10 : 0,
          avgValue: b.orders > 0 ? rev / b.orders : 0,
          color: palette[idx % palette.length],
          icon: icons[idx % icons.length],
          members: [],
        };
      });
    }

    const clusterExp = experiments.find((e) => e.use_case === "customer_segmentation");
    const sil =
      clusterExp && typeof clusterExp.candidate_metrics.silhouette_score === "number"
        ? clusterExp.candidate_metrics.silhouette_score
        : null;
    const k = clusterExp && typeof clusterExp.candidate_metrics.k === "number" ? clusterExp.candidate_metrics.k : null;

    return {
      hasCustomerCol,
      entityLabel,
      totalEntities,
      activeCount,
      repeatCount,
      totalRevenue,
      segments,
      sparkOrders,
      sparkRev,
      sil,
      k,
    };
  }, [dash, drillRows, experiments, accentStart, currency]);

  if (!computed) {
    return (
      <EmptyState
        title="No Segmentation Data Yet"
        description="Upload a dataset with customer_id, order_date, and revenue columns to discover customer segments."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Meta & Currency Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--text-muted)]">
          Discover &amp; manage {computed.hasCustomerCol ? "customer" : "order"} segments from{" "}
          <strong className="text-[var(--text-primary)]">{dash?.dataset_name}</strong>
          {!computed.hasCustomerCol && " (map customer_id for buyer-level retention segments)"}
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
          {computed.sil !== null && (
            <Badge tone="success">
              KMeans Clarity: {computed.sil.toFixed(2)} (k={computed.k ?? 2})
            </Badge>
          )}
        </div>
      </div>

      {/* Row 1: 4 Executive KPI Cards with Sparklines */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--accent-soft)]">
              <Users className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div>
              <div className="text-2xl font-medium leading-none tabular-nums">
                {computed.totalEntities.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">Total {computed.entityLabel}</div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className="text-[11px] text-emerald-500">Observed unique</span>
            <div className="h-7 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.sparkOrders}>
                  <Area type="monotone" dataKey="v" stroke={accentStart} fill={accentStart} fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-emerald-500/20 bg-emerald-500/10">
              <ShoppingBag className="h-4 w-4 text-emerald-500" />
            </div>
            <div>
              <div className="text-2xl font-medium leading-none tabular-nums">
                {computed.activeCount.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                {computed.hasCustomerCol ? "Active Customers" : "Active Segments"}
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className="text-[11px] text-emerald-500">
              {computed.hasCustomerCol && computed.totalEntities > 0
                ? `${Math.round((computed.activeCount / computed.totalEntities) * 100)}% of base`
                : "From mapped data"}
            </span>
            <div className="h-7 w-20">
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
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-violet-500/20 bg-violet-500/10">
              <Repeat className="h-4 w-4 text-violet-400" />
            </div>
            <div>
              <div className="text-2xl font-medium leading-none tabular-nums">
                {computed.hasCustomerCol ? computed.repeatCount.toLocaleString() : "Unavailable"}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">Repeat Buyers</div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className="text-[11px] text-[var(--text-muted)]">
              {computed.hasCustomerCol
                ? `${computed.totalEntities > 0 ? Math.round((computed.repeatCount / computed.totalEntities) * 100) : 0}% repeat rate`
                : "Needs customer_id"}
            </span>
            <div className="h-7 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.sparkOrders}>
                  <Area type="monotone" dataKey="v" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-amber-500/20 bg-amber-500/10">
              <Wallet className="h-4 w-4 text-amber-500" />
            </div>
            <div className="min-w-0">
              <div className="break-words text-lg font-medium leading-tight tabular-nums sm:text-2xl">
                {formatMetricDisplay(computed.totalRevenue, "currency", currency)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">Revenue from Segments</div>
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className="text-[11px] text-amber-500">Observed sum</span>
            <div className="h-7 w-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={computed.sparkRev}>
                  <Area type="monotone" dataKey="v" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.18} strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>
      </div>

      {/* Row 2: Donut Overview (6 cols) + Segments Performance Bars (6 cols) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-6">
          <h3 className="mb-3 text-sm font-medium">Customer Segments Overview</h3>
          <div className="grid items-center gap-4 sm:grid-cols-12">
            <div className="relative h-52 sm:col-span-6">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={computed.segments}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {computed.segments.map((s) => (
                      <Cell key={s.id} fill={s.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-medium tabular-nums text-[var(--text-primary)]">
                  {computed.totalEntities.toLocaleString()}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Total</span>
              </div>
            </div>
            <div className="space-y-2.5 text-xs sm:col-span-6">
              {computed.segments.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-2 truncate text-[var(--text-secondary)]">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                    <span className="truncate">{s.name}</span>
                  </span>
                  <span className="shrink-0 tabular-nums font-medium text-[var(--text-primary)]">
                    {s.sharePct.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-6">
          <h3 className="mb-3 text-sm font-medium">Segments Performance</h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={computed.segments}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={36} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name={computed.entityLabel} radius={[3, 3, 0, 0]}>
                  {computed.segments.map((s) => (
                    <Cell key={s.id} fill={s.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Row 3: Customer Segment List Table */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h3 className="text-sm font-medium">Customer Segment List</h3>
          <Button onClick={onOpenLab}>Run KMeans Clustering ↓</Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                <th className="px-5 py-3 font-medium">Segment Name</th>
                <th className="px-4 py-3 font-medium">Description</th>
                <th className="px-4 py-3 text-right font-medium">{computed.entityLabel}</th>
                <th className="px-4 py-3 text-right font-medium">Avg Spend</th>
                <th className="px-5 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {computed.segments.map((s) => {
                const isOpen = expandedId === s.id;
                return (
                  <tr key={s.id} className="align-top transition-colors hover:bg-[var(--bg-surface-muted)]/30">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        {renderSegIcon(s.icon, s.color)}
                        <span className="font-medium text-[var(--text-primary)]">{s.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      <div>{s.description}</div>
                      {isOpen && s.members.length > 0 && (
                        <div className="mt-2.5 grid gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70 p-2.5 sm:grid-cols-2">
                          {s.members.map((m) => (
                            <div key={m.label} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-mono-tech text-[var(--text-primary)]">{m.label}</span>
                              <span className="tabular-nums text-[var(--text-muted)]">
                                {m.orders} orders · {formatMetricDisplay(m.spend, "currency", currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-[var(--text-primary)]">
                      {s.count.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--text-secondary)]">
                      {formatMetricDisplay(s.avgValue, "currency", currency)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button
                        variant="secondary"
                        disabled={s.members.length === 0}
                        onClick={() => setExpandedId(isOpen ? null : s.id)}
                      >
                        {isOpen ? "Hide Details" : "View Details"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
