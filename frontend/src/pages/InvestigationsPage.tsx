import React, { useCallback, useEffect, useState } from "react";
import {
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
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Info,
  Lightbulb,
  Plus,
  SearchCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api, ApiError } from "../services/api";
import type { InvestigationOut } from "../types/platform";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Select, Skeleton } from "../components/ui/Primitives";
import {
  CURRENCY_OPTIONS,
  type CurrencyOption,
  formatMetricDisplay,
  getCurrencyOption,
} from "../utils/currency";

const METRIC_LABELS: Record<string, string> = {
  gross_revenue: "Gross Revenue",
  gross_profit: "Gross Profit",
  orders: "Orders",
};

const DIM_LABELS: Record<string, string> = {
  channel: "By Sales Channel",
  region: "By Region",
  category: "By Product Category",
};

const CONFIDENCE_META: Record<string, { label: string; tone: "success" | "warning" | "neutral"; hint: string }> = {
  supported: {
    label: "Strong Evidence",
    tone: "success",
    hint: "Statistically meaningful difference between both periods (unlikely random noise).",
  },
  possible: {
    label: "Possible Pattern",
    tone: "warning",
    hint: "A change was observed, though sample size or variance is not yet conclusive.",
  },
  unresolved: {
    label: "Needs More Data",
    tone: "neutral",
    hint: "Not enough records in one or both periods to confirm a reliable pattern.",
  },
};

const TOOLTIP_STYLE = {
  backgroundColor: "var(--bg-surface)",
  borderColor: "var(--border-strong)",
  color: "var(--text-primary)",
  borderRadius: "2px",
  fontSize: "11px",
};

function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function InvestigationsPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { accentColors } = useTheme();
  const canWrite = hasPermission("investigations:write");

  const [items, setItems] = useState<InvestigationOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currencyCode, setCurrencyCode] = useState("SOURCE");
  const [liveRates, setLiveRates] = useState<Record<string, number> | null>(null);

  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [metricKey, setMetricKey] = useState("gross_revenue");
  const [dateFrom, setDateFrom] = useState("2026-02-01");
  const [dateTo, setDateTo] = useState("2026-02-28");
  const [compareFrom, setCompareFrom] = useState("2026-01-01");
  const [compareTo, setCompareTo] = useState("2026-01-31");

  const baseCurrency = getCurrencyOption(currencyCode);
  const currency: CurrencyOption =
    currencyCode === "SOURCE"
      ? baseCurrency
      : { ...baseCurrency, rateFromSource: liveRates?.[currencyCode] ?? baseCurrency.rateFromSource };

  const loadAll = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const [invs, fx] = await Promise.all([
        api.listInvestigations(activeWorkspace.id),
        api.getExchangeRates().catch(() => ({
          base: "USD",
          status: "unavailable" as const,
          updated_at: null,
          rates: { USD: 1 },
        })),
      ]);
      setItems(invs);
      setLiveRates(fx.rates);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load investigations");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await api.createInvestigation({
      workspace_id: activeWorkspace.id,
      title,
      business_question: question,
      metric_key: metricKey,
      date_from: dateFrom,
      date_to: dateTo,
      compare_from: compareFrom,
      compare_to: compareTo,
    });
    setTitle("");
    setQuestion("");
    await loadAll();
  };

  if (loading) return <Skeleton className="h-56 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Diagnostic Analysis
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Root-cause <span className="font-editorial font-normal italic gradient-text">investigations</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Compare two time periods in plain English to see what changed and which channels, regions, or categories drove it.
          </p>
        </div>
        <select
          aria-label="Display currency"
          value={currencyCode}
          onChange={(e) => setCurrencyCode(e.target.value)}
          className="font-mono-tech rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
        >
          {CURRENCY_OPTIONS.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {canWrite && (
        <Card className="p-5">
          <h3 className="text-sm font-medium">Start New Investigation</h3>
          <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Title"
              placeholder="e.g. Feb Revenue Analysis"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Input
              label="Business Question"
              placeholder="e.g. Why did sales change?"
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <Select label="Metric" value={metricKey} onChange={(e) => setMetricKey(e.target.value)}>
              <option value="gross_revenue">Gross Revenue</option>
              <option value="gross_profit">Gross Profit</option>
              <option value="orders">Orders</option>
            </Select>
            <div className="hidden lg:block" />
            <Input label="Current From" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <Input label="Current To" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            <Input label="Baseline From" type="date" value={compareFrom} onChange={(e) => setCompareFrom(e.target.value)} />
            <Input label="Baseline To" type="date" value={compareTo} onChange={(e) => setCompareTo(e.target.value)} />
            <div className="sm:col-span-2 lg:col-span-4">
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Run Variance &amp; Contribution Analysis
              </Button>
            </div>
          </form>
        </Card>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No Investigations Recorded"
          description="Create an investigation above to see a visual, plain-English breakdown of what changed and why."
        />
      ) : (
        <div className="space-y-5">
          {items.map((inv) => {
            const isCurrency = inv.metric_key !== "orders";
            const fmtVal = (v: number | undefined | null) => {
              if (v === undefined || v === null) return "—";
              return isCurrency
                ? formatMetricDisplay(v, "currency", currency)
                : Math.round(v).toLocaleString();
            };

            const base = inv.observed_change.baseline_total ?? 0;
            const curr = inv.observed_change.current_total ?? 0;
            const delta = inv.observed_change.delta ?? curr - base;
            const deltaPct =
              inv.observed_change.delta_pct !== undefined && inv.observed_change.delta_pct !== null
                ? inv.observed_change.delta_pct
                : base > 0
                  ? Math.round((delta / Math.abs(base)) * 1000) / 10
                  : null;
            const isUp = delta >= 0;

            const conf = CONFIDENCE_META[inv.confidence_label] ?? CONFIDENCE_META.possible;
            const metricLabel = METRIC_LABELS[inv.metric_key] ?? inv.metric_key;

            // Group drivers cleanly by dimension so users don't add percentages across dimensions
            const grouped: Record<string, typeof inv.contributing_segments> = {};
            for (const s of inv.contributing_segments) {
              if (!grouped[s.dimension]) grouped[s.dimension] = [];
              grouped[s.dimension].push(s);
            }
            const dimKeys = Object.keys(grouped);
            const topDriver = inv.contributing_segments[0];

            const statP =
              typeof inv.statistical_summary.p_value === "number" ? inv.statistical_summary.p_value : null;
            const nCurr =
              typeof inv.statistical_summary.n_current === "number" ? inv.statistical_summary.n_current : null;
            const nBase =
              typeof inv.statistical_summary.n_baseline === "number" ? inv.statistical_summary.n_baseline : null;

            const compareChartData = [
              { label: "Baseline", value: isCurrency ? Number((base * currency.rateFromSource).toFixed(2)) : base },
              { label: "Current", value: isCurrency ? Number((curr * currency.rateFromSource).toFixed(2)) : curr },
            ];

            return (
              <Card key={inv.id} className="overflow-hidden">
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                      <SearchCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <h4 className="text-base font-medium text-[var(--text-primary)]">{inv.title}</h4>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{inv.business_question}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={conf.tone}>{conf.label}</Badge>
                    <Badge tone="neutral">{metricLabel}</Badge>
                  </div>
                </div>

                <div className="space-y-5 p-5">
                  {/* Executive Plain-English Headline Banner */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border p-4 ${
                      isUp
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-red-500/30 bg-red-500/5"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          isUp ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-400"
                        }`}
                      >
                        {isUp ? <ArrowUpRight className="h-5 w-5" /> : <ArrowDownRight className="h-5 w-5" />}
                      </span>
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          {metricLabel} {isUp ? "increased" : "decreased"} by{" "}
                          <span className={isUp ? "text-emerald-500" : "text-red-400"}>
                            {isUp ? "+" : ""}
                            {fmtVal(delta)}
                            {deltaPct !== null ? ` (${isUp ? "+" : ""}${deltaPct}%)` : ""}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          Comparing {fmtDate(inv.compare_from)} – {fmtDate(inv.compare_to)} to{" "}
                          {fmtDate(inv.date_from)} – {fmtDate(inv.date_to)}
                        </p>
                      </div>
                    </div>
                    {topDriver && (
                      <div className="text-xs text-[var(--text-secondary)]">
                        Biggest driver:{" "}
                        <strong className="text-[var(--text-primary)]">
                          {topDriver.segment} ({topDriver.dimension})
                        </strong>{" "}
                        <span className={topDriver.delta >= 0 ? "text-emerald-500" : "text-red-400"}>
                          {topDriver.delta >= 0 ? "+" : ""}
                          {fmtVal(topDriver.delta)} ({topDriver.contribution_pct}%)
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Row: 3 KPI Boxes + Before vs After Chart */}
                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
                      <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-4">
                        <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                          Baseline Period
                        </div>
                        <div className="mt-2 text-2xl font-medium tabular-nums text-[var(--text-primary)]">
                          {fmtVal(base)}
                        </div>
                        <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {nBase !== null ? `${nBase} orders` : fmtDate(inv.compare_from)}
                        </div>
                      </div>

                      <div className="rounded-sm border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)]/40 p-4">
                        <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--accent-primary)]">
                          Current Period
                        </div>
                        <div className="mt-2 text-2xl font-medium tabular-nums text-[var(--text-primary)]">
                          {fmtVal(curr)}
                        </div>
                        <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {nCurr !== null ? `${nCurr} orders` : fmtDate(inv.date_from)}
                        </div>
                      </div>

                      <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-4">
                        <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                          Net Change
                        </div>
                        <div
                          className={`mt-2 text-2xl font-medium tabular-nums ${
                            isUp ? "text-emerald-500" : "text-red-400"
                          }`}
                        >
                          {isUp ? "+" : ""}
                          {fmtVal(delta)}
                        </div>
                        <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {deltaPct !== null ? `${isUp ? "+" : ""}${deltaPct}% change` : "Total difference"}
                        </div>
                      </div>

                      <div className="flex items-start gap-2 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-3 text-[11px] text-[var(--text-secondary)] sm:col-span-3">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                        <span>
                          <strong className="text-[var(--text-primary)]">{conf.label}:</strong> {conf.hint}
                          {statP !== null && (
                            <span className="ml-1 font-mono-tech text-[10px] text-[var(--text-muted)]">
                              (p = {statP})
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-4 lg:col-span-5">
                      <div className="mb-2 text-[11px] font-medium text-[var(--text-secondary)]">
                        Before vs After Comparison
                      </div>
                      <div className="h-40 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={compareChartData}>
                            <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                            <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={48} />
                            <Tooltip contentStyle={TOOLTIP_STYLE} />
                            <Bar dataKey="value" name={metricLabel} radius={[3, 3, 0, 0]}>
                              <Cell fill="#71717a" fillOpacity={0.75} />
                              <Cell fill={isUp ? "#10b981" : accentColors.start} />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* Clean Drivers Grouped by Dimension */}
                  {dimKeys.length > 0 && (
                    <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Lightbulb className="h-4 w-4 text-amber-500" />
                          <h5 className="text-sm font-medium">What Drove This Change?</h5>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                          <Info className="h-3 w-3" />
                          Each column breaks down the same total from a different view.
                        </span>
                      </div>
                      <div className="grid gap-4 md:grid-cols-3">
                        {dimKeys.map((dim) => {
                          const list = grouped[dim];
                          const maxShare = Math.max(...list.map((s) => Math.abs(s.contribution_pct)), 1);
                          return (
                            <div
                              key={dim}
                              className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-3.5"
                            >
                              <div className="font-mono-tech mb-3 text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                                {DIM_LABELS[dim] ?? `By ${dim}`}
                              </div>
                              <div className="space-y-3">
                                {list.map((s) => {
                                  const positive = s.delta >= 0;
                                  return (
                                    <div key={s.segment} className="space-y-1 text-xs">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="truncate font-medium text-[var(--text-primary)]">
                                          {s.segment}
                                        </span>
                                        <span
                                          className={`shrink-0 tabular-nums font-medium ${
                                            positive ? "text-emerald-500" : "text-red-400"
                                          }`}
                                        >
                                          {positive ? "+" : ""}
                                          {fmtVal(s.delta)}
                                        </span>
                                      </div>
                                      <div className="h-1.5 overflow-hidden rounded-sm bg-[var(--border-subtle)]">
                                        <div
                                          className={`h-full rounded-sm ${positive ? "bg-emerald-500" : "bg-red-400"}`}
                                          style={{
                                            width: `${Math.min(100, Math.max(4, (Math.abs(s.contribution_pct) / maxShare) * 100))}%`,
                                          }}
                                        />
                                      </div>
                                      <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                                        <span className="tabular-nums">
                                          {fmtVal(s.baseline)} → {fmtVal(s.current)}
                                        </span>
                                        <span className="tabular-nums font-medium text-[var(--text-secondary)]">
                                          {s.contribution_pct}% of change
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <p className="border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)]">
                    {inv.limitations_text}
                  </p>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
