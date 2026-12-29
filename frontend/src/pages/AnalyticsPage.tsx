import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download, RotateCcw } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api, ApiError } from "../services/api";
import type { AnalyticsDashboardOut } from "../types/platform";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Select, Skeleton } from "../components/ui/Primitives";

const DOMAINS = ["sales", "financial", "customer", "product", "marketing", "inventory", "operations"] as const;

export function AnalyticsPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { accentColors } = useTheme();
  const canExport = hasPermission("reports:export");

  const [domain, setDomain] = useState<(typeof DOMAINS)[number]>("sales");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [comparePrev, setComparePrev] = useState(false);
  const [region, setRegion] = useState("");
  const [channel, setChannel] = useState("");
  const [category, setCategory] = useState("");

  const [dash, setDash] = useState<AnalyticsDashboardOut | null>(null);
  const [drillRows, setDrillRows] = useState<Record<string, unknown>[]>([]);
  const [drillTotal, setDrillTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const params = {
        workspace_id: activeWorkspace.id,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        compare_previous: comparePrev,
        region: region || undefined,
        channel: channel || undefined,
        category: category || undefined,
      };
      const [d, drill] = await Promise.all([
        api.getAnalyticsDashboard(params),
        api.getAnalyticsDrilldown({ ...params, limit: 25 }),
      ]);
      setDash(d);
      setDrillRows(drill.rows);
      setDrillTotal(drill.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace, dateFrom, dateTo, comparePrev, region, channel, category]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const resetFilters = () => {
    setDateFrom("");
    setDateTo("");
    setComparePrev(false);
    setRegion("");
    setChannel("");
    setCategory("");
  };

  if (loading) return <Skeleton className="h-64 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadAnalytics} />;
  if (!dash || !dash.dataset_id) {
    return (
      <EmptyState
        title="No Mapped Dataset for Analytics"
        description="Ingest a dataset and confirm its canonical schema mapping in Data Engineering to unlock Analytics."
      />
    );
  }

  const domainStatus = dash.domain_availability[domain];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            Governed Telemetry
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Analytics
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Dataset: <strong className="text-[var(--text-primary)]">{dash.dataset_name}</strong> ({dash.record_count} matching records)
          </p>
        </div>
        {canExport && activeWorkspace && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => void api.downloadAnalyticsExport(activeWorkspace.id, "csv")}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            <Button variant="secondary" onClick={() => void api.downloadAnalyticsExport(activeWorkspace.id, "xlsx")}>
              <Download className="h-4 w-4" />
              Export XLSX
            </Button>
          </div>
        )}
      </div>

      {/* Global Filter Bar (only renders dimensions that exist in the dataset) */}
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Input label="From Date" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          <Input label="To Date" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          {dash.available_dimensions.region && (
            <Select label="Region" value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">All Regions</option>
              {dash.available_dimensions.region.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          )}
          {dash.available_dimensions.channel && (
            <Select label="Channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="">All Channels</option>
              {dash.available_dimensions.channel.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          )}
          {dash.available_dimensions.category && (
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All Categories</option>
              {dash.available_dimensions.category.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          )}
          <div className="flex items-end gap-2">
            <label className="flex items-center gap-1.5 pb-2 text-xs">
              <input
                type="checkbox"
                checked={comparePrev}
                onChange={(e) => setComparePrev(e.target.checked)}
              />
              Compare Prior
            </label>
            <Button variant="ghost" onClick={resetFilters} title="Reset filters">
              <RotateCcw className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Domain Tabs */}
      <div className="flex flex-wrap gap-2">
        {DOMAINS.map((d) => (
          <Button key={d} variant={domain === d ? "primary" : "secondary"} onClick={() => setDomain(d)}>
            <span className="capitalize">{d}</span>
          </Button>
        ))}
      </div>

      {domainStatus && !domainStatus.available ? (
        <EmptyState
          title={`${domain.charAt(0).toUpperCase() + domain.slice(1)} Analytics Unavailable`}
          description={`Required canonical fields are missing from the active dataset mapping: ${domainStatus.missing.join(", ")}.`}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {dash.kpis.map((k) => {
              const valStr =
                k.status === "available" && k.value !== null
                  ? k.unit === "currency"
                    ? `$${k.value.toLocaleString()}`
                    : k.unit === "percent"
                      ? `${k.value}%`
                      : k.value.toLocaleString()
                  : "Unavailable";
              const sizeClass =
                valStr.length >= 14
                  ? "text-[14px] sm:text-lg"
                  : valStr.length >= 11
                    ? "text-[16px] sm:text-xl"
                    : "text-lg sm:text-xl";
              return (
                <Card key={k.metric_key} className="min-w-0 p-3.5 sm:p-4">
                  <div className="text-[11px] font-medium leading-tight text-[var(--text-muted)] sm:text-xs">{k.name}</div>
                  <div className={`mt-1.5 break-words font-semibold leading-tight tabular-nums ${sizeClass}`}>
                    {valStr}
                  </div>
                  {k.change_pct !== null && (
                    <div className="mt-1.5">
                      <Badge tone={k.change_pct >= 0 ? "success" : "danger"}>
                        {k.change_pct >= 0 ? "+" : ""}
                        {k.change_pct}% vs prior
                      </Badge>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>

          <div className="grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-2">
            <Card className="min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
              <div className="mb-3">
                <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                  01 / Time Series
                </span>
                <h3 className="mt-0.5 truncate text-sm font-medium">Revenue Trend</h3>
              </div>
              <div className="h-56 w-full min-w-0 overflow-hidden sm:h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart margin={{ top: 8, right: 8, left: -12, bottom: 0 }} data={dash.time_series}>
                    <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                    <XAxis dataKey="date" tick={{ fontSize: 9, fill: "var(--text-muted)" }} minTickGap={18} />
                    <YAxis width={52} tick={{ fontSize: 9, fill: "var(--text-muted)" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-strong)",
                        color: "var(--text-primary)",
                        borderRadius: "10px",
                        fontSize: "11px",
                      }}
                    />
                    {dash.time_series.some((pt) => pt.gross_revenue !== undefined) && (
                      <Line type="monotone" dataKey="gross_revenue" name="Gross ($)" stroke={accentColors.start} strokeWidth={1.75} />
                    )}
                    {dash.time_series.some((pt) => pt.net_revenue !== undefined) && (
                      <Line type="monotone" dataKey="net_revenue" name="Net ($)" stroke={accentColors.end} strokeWidth={1.75} />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
              <div className="mb-3">
                <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                  02 / Segment Breakdown
                </span>
                <h3 className="mt-0.5 truncate text-sm font-medium">Top Products / Categories</h3>
              </div>
              <div className="h-56 w-full min-w-0 overflow-hidden sm:h-64">
                {(() => {
                  const barData = domain === "product" ? dash.top_products : dash.by_category;
                  const useNet =
                    barData.every((pt) => pt.gross_revenue === null) &&
                    barData.some((pt) => pt.net_revenue !== null);
                  return (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart margin={{ top: 8, right: 8, left: -12, bottom: 0 }} data={barData}>
                        <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                        <XAxis
                          dataKey="dimension"
                          tick={{ fontSize: 9, fill: "var(--text-muted)" }}
                          interval={0}
                          tickFormatter={(v: string) => (String(v).length > 10 ? `${String(v).slice(0, 9)}…` : String(v))}
                        />
                        <YAxis width={52} tick={{ fontSize: 9, fill: "var(--text-muted)" }} />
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
                          dataKey={useNet ? "net_revenue" : "gross_revenue"}
                          name={useNet ? "Net Revenue ($)" : "Gross Revenue ($)"}
                          fill={accentColors.start}
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  );
                })()}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Drill-down Table */}
      <Card className="overflow-hidden">
        <div className="border-b border-[var(--border-subtle)] px-5 py-3">
          <h3 className="text-sm font-semibold">
            Drill-Down Records (showing {drillRows.length} of {drillTotal})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-surface-muted)]">
              <tr>
                {drillRows[0] &&
                  Object.keys(drillRows[0]).map((col) => (
                    <th key={col} className="px-3 py-2 font-medium">
                      {col}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {drillRows.map((r, i) => (
                <tr key={i}>
                  {Object.keys(drillRows[0]).map((col) => (
                    <td key={col} className="px-3 py-2 whitespace-nowrap">
                      {String(r[col] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
