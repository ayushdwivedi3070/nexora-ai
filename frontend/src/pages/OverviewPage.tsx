import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  ArrowUpRight,
  DollarSign,
  Info,
  Package,
  Percent,
  ShoppingBag,
  TrendingUp,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api } from "../services/api";
import type { AnalyticsDashboardOut, ComputedMetricOut, HealthResponse } from "../types/platform";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "../components/ui/Primitives";
import {
  CURRENCY_OPTIONS,
  type CurrencyOption,
  formatMetricDisplay,
  getCurrencyOption,
} from "../utils/currency";

function AnimatedMetricValue({
  metric,
  currency,
}: {
  metric: ComputedMetricOut;
  currency: CurrencyOption;
}) {
  const target = metric.status === "available" && metric.value !== null ? metric.value : null;
  const [display, setDisplay] = useState<number>(target ?? 0);

  useEffect(() => {
    if (target === null) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const duration = 380;
    const start = performance.now();

    const step = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplay(target);
      }
    };

    setDisplay(0);
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  if (target === null) {
    return <span className="text-sm font-normal text-[var(--text-muted)] sm:text-base">Unavailable</span>;
  }
  const finalText = formatMetricDisplay(target, metric.unit, currency);
  const currentText = formatMetricDisplay(display, metric.unit, currency);
  const len = finalText.length;
  const sizeClass =
    len >= 15
      ? "text-[13px] sm:text-[18px] xl:text-xl"
      : len >= 12
        ? "text-[15px] sm:text-[20px] xl:text-[22px]"
        : "text-xl sm:text-2xl";
  return (
    <span
      title={finalText}
      className={`block whitespace-normal break-words font-semibold leading-tight tracking-tight tabular-nums ${sizeClass}`}
    >
      {currentText}
    </span>
  );
}

function getKpiIcon(key: string) {
  if (key.includes("revenue") || key.includes("profit") || key === "aov") return DollarSign;
  if (key === "orders") return ShoppingBag;
  if (key === "units_sold") return Package;
  if (key.includes("margin") || key.includes("discount") || key.includes("refund")) return Percent;
  if (key.includes("customer")) return Users;
  return TrendingUp;
}

export function OverviewPage() {
  const { auth, activeWorkspace } = useAuth();
  const { accentColors } = useTheme();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [dash, setDash] = useState<AnalyticsDashboardOut | null>(() => {
    if (!activeWorkspace) return null;
    try {
      const raw = localStorage.getItem(`nexora_dash_cache_${activeWorkspace.id}`);
      return raw ? (JSON.parse(raw) as AnalyticsDashboardOut) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!activeWorkspace) return true;
    try {
      return !localStorage.getItem(`nexora_dash_cache_${activeWorkspace.id}`);
    } catch {
      return true;
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [currencyCode, setCurrencyCode] = useState("SOURCE");
  const [liveRates, setLiveRates] = useState<Record<string, number> | null>(null);
  const [fxStatus, setFxStatus] = useState<"live" | "unavailable" | "loading">("loading");

  const baseCurrency = getCurrencyOption(currencyCode);
  const currency: CurrencyOption =
    currencyCode === "SOURCE"
      ? baseCurrency
      : {
          ...baseCurrency,
          rateFromSource: liveRates?.[currencyCode] ?? baseCurrency.rateFromSource,
        };

  const loadData = useCallback(async () => {
    if (!activeWorkspace) return;
    const cacheKey = `nexora_dash_cache_${activeWorkspace.id}`;
    let hasCached = false;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        setDash(JSON.parse(cached) as AnalyticsDashboardOut);
        setLoading(false);
        hasCached = true;
      }
    } catch {
      // ignore invalid cache
    }
    if (!hasCached) setLoading(true);
    setError(null);

    // Fetch auxiliary signals independently so dashboard never waits for them
    void api
      .health()
      .then(setHealth)
      .catch(() => undefined);
    void api
      .getExchangeRates()
      .then((fx) => {
        setLiveRates(fx.rates);
        setFxStatus(fx.status);
      })
      .catch(() => setFxStatus("unavailable"));

    try {
      const d = await api.getAnalyticsDashboard({ workspace_id: activeWorkspace.id });
      setDash(d);
      try {
        localStorage.setItem(cacheKey, JSON.stringify(d));
      } catch {
        // ignore storage quota errors
      }
    } catch (err) {
      if (!hasCached) {
        setError(err instanceof Error ? err.message : "Failed to load overview");
      }
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    void loadData();
    const onSync = () => void loadData();
    window.addEventListener("nexora:sync", onSync);
    return () => window.removeEventListener("nexora:sync", onSync);
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div className="min-w-0">
          <p className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            {activeWorkspace?.industry ?? "Enterprise"} Telemetry
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Overview
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {activeWorkspace?.name} · {auth?.organization.name}
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <select
            aria-label="Display currency"
            value={currencyCode}
            onChange={(e) => setCurrencyCode(e.target.value)}
            className="font-mono-tech rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-[11px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            {CURRENCY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
          {currency.code !== "SOURCE" && currency.code !== "USD" && (
            <Badge tone={fxStatus === "live" ? "info" : "warning"}>
              {fxStatus === "live"
                ? `1 USD = ${currency.rateFromSource.toFixed(4)} ${currency.code}`
                : "FX unavailable"}
            </Badge>
          )}
          {health && <Badge tone="success">SYS {health.status}</Badge>}
          {dash?.data_freshness_at && (
            <Badge tone="neutral">
              {new Date(dash.data_freshness_at).toLocaleDateString()}
            </Badge>
          )}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : !dash || !dash.dataset_id ? (
        <EmptyState
          title="No Mapped Analytical Dataset Yet"
          description="Upload a dataset in Data Sources and confirm its schema mapping in Data Engineering to compute governed Executive KPIs."
          action={
            <Link to="/data-sources">
              <Button>
                Go to Data Sources <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          {/* Flat Hairline KPI Grid (2x2 on phone app, 4-col on desktop) */}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--border-subtle)] lg:grid-cols-4">
            {dash.kpis.slice(0, 8).map((kpi, idx) => {
              const Icon = getKpiIcon(kpi.metric_key);
              return (
                <div
                  key={kpi.metric_key}
                  style={{ animationDelay: `${idx * 30}ms` }}
                  className="animate-card-enter min-w-0 bg-[var(--bg-surface)] p-3.5 transition-colors hover:bg-[var(--bg-surface-muted)]/60 sm:p-5"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-mono-tech flex min-w-0 items-start gap-1.5 text-[10px] font-medium uppercase leading-tight tracking-[0.06em] text-[var(--text-muted)]">
                      <Icon className="mt-[1px] h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                      <span className="break-words">{kpi.name}</span>
                    </span>
                    <span className="hidden shrink-0 sm:inline-flex" title={`${kpi.formula} — ${kpi.description}`}>
                      <Info className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    </span>
                  </div>

                  <div className="mt-2.5 min-w-0 text-[var(--text-primary)] sm:mt-3">
                    <AnimatedMetricValue metric={kpi} currency={currency} />
                  </div>

                  <div className="mt-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                    {kpi.status === "unavailable" ? (
                      <span className="text-amber-500">
                        Missing: {kpi.missing_dependencies.join(", ")}
                      </span>
                    ) : (
                      <span className="line-clamp-2">{kpi.description}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid min-w-0 gap-4 sm:gap-5 lg:grid-cols-2">
            <Card className="min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
              <div className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    01 / Time Series
                  </span>
                  <h3 className="mt-0.5 truncate text-sm font-medium">
                    Revenue Trend ({dash.dataset_name})
                  </h3>
                </div>
                <Link
                  to="/analytics"
                  className="inline-flex shrink-0 items-center gap-1 text-xs text-[var(--accent-primary)] hover:underline"
                >
                  Analytics <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {dash.time_series.length > 0 ? (
                <div className="h-56 w-full min-w-0 overflow-hidden sm:h-64">
                  {(() => {
                    const useNet =
                      dash.time_series.every((pt) => pt.gross_revenue === undefined) &&
                      dash.time_series.some((pt) => pt.net_revenue !== undefined);
                    const seriesKey = useNet ? "net_revenue" : "gross_revenue";
                    const seriesLabel = useNet ? "Net Revenue" : "Gross Revenue";
                    return (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                          data={dash.time_series.map((pt) => ({
                            ...pt,
                            [seriesKey]:
                              pt[seriesKey] !== undefined
                                ? Number(((pt[seriesKey] ?? 0) * currency.rateFromSource).toFixed(2))
                                : undefined,
                          }))}
                        >
                          <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                          <defs>
                            <linearGradient id="nexoraAreaGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={accentColors.start} stopOpacity={0.16} />
                              <stop offset="95%" stopColor={accentColors.start} stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <XAxis
                            dataKey="date"
                            tick={{ fontSize: 9, fill: "var(--text-muted)" }}
                            minTickGap={18}
                          />
                          <YAxis
                            width={52}
                            tick={{ fontSize: 9, fill: "var(--text-muted)" }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-strong)",
                              color: "var(--text-primary)",
                              borderRadius: "10px",
                              fontSize: "11px",
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey={seriesKey}
                            name={`${seriesLabel} (${currency.symbol.trim()})`}
                            stroke={accentColors.start}
                            strokeWidth={1.75}
                            fill="url(#nexoraAreaGrad)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    );
                  })()}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">Map order_date to view time-series trends.</p>
              )}
            </Card>

            <Card className="min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
              <div className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    02 / Breakdown
                  </span>
                  <h3 className="mt-0.5 truncate text-sm font-medium">Sales by Category</h3>
                </div>
              </div>
              {dash.by_category.length > 0 ? (
                <div className="h-56 w-full min-w-0 overflow-hidden sm:h-64">
                  {(() => {
                    const useNet =
                      dash.by_category.every((pt) => pt.gross_revenue === null) &&
                      dash.by_category.some((pt) => pt.net_revenue !== null);
                    const barKey = useNet ? "net_revenue" : "gross_revenue";
                    const barLabel = useNet ? "Net Revenue" : "Gross Revenue";
                    return (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                          data={dash.by_category.map((pt) => ({
                            ...pt,
                            [barKey]:
                              pt[barKey] !== null
                                ? Number(((pt[barKey] ?? 0) * currency.rateFromSource).toFixed(2))
                                : null,
                          }))}
                        >
                          <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                          <XAxis
                            dataKey="dimension"
                            tick={{ fontSize: 9, fill: "var(--text-muted)" }}
                            interval={0}
                            tickFormatter={(v: string) => (String(v).length > 10 ? `${String(v).slice(0, 9)}…` : String(v))}
                          />
                          <YAxis
                            width={52}
                            tick={{ fontSize: 9, fill: "var(--text-muted)" }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-strong)",
                              color: "var(--text-primary)",
                              borderRadius: "10px",
                              fontSize: "11px",
                            }}
                          />
                          <Bar
                            dataKey={barKey}
                            name={`${barLabel} (${currency.symbol.trim()})`}
                            fill={accentColors.start}
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    );
                  })()}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">Map category to view category breakdown.</p>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
