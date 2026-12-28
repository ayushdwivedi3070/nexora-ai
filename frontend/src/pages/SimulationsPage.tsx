import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { api, ApiError } from "../services/api";
import type { ScenarioOut } from "../types/platform";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Skeleton } from "../components/ui/Primitives";
import {
  CURRENCY_OPTIONS,
  type CurrencyOption,
  formatMetricDisplay,
  getCurrencyOption,
} from "../utils/currency";

const TOOLTIP_STYLE = {
  backgroundColor: "var(--bg-surface)",
  borderColor: "var(--border-strong)",
  color: "var(--text-primary)",
  borderRadius: "2px",
  fontSize: "11px",
};

const INPUT_LABELS: Record<string, string> = {
  price_change_pct: "Price",
  volume_change_pct: "Volume",
  discount_change_pct: "Discount",
  cost_change_pct: "Cost",
};

export function SimulationsPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { accentColors } = useTheme();
  const canWrite = hasPermission("simulations:write");

  const [scenarios, setScenarios] = useState<ScenarioOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currencyCode, setCurrencyCode] = useState("SOURCE");
  const [liveRates, setLiveRates] = useState<Record<string, number> | null>(null);

  const [name, setName] = useState("");
  const [pricePct, setPricePct] = useState("5");
  const [discountPct, setDiscountPct] = useState("0");
  const [volumePct, setVolumePct] = useState("0");
  const [costPct, setCostPct] = useState("0");
  const [assumptions, setAssumptions] = useState("Linear price/volume sensitivity without demand elasticity model.");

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
      const [sc, fx] = await Promise.all([
        api.listScenarios(activeWorkspace.id),
        api.getExchangeRates().catch(() => ({
          base: "USD",
          status: "unavailable" as const,
          updated_at: null,
          rates: { USD: 1 },
        })),
      ]);
      setScenarios(sc);
      setLiveRates(fx.rates);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load scenarios");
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
    await api.createScenario({
      workspace_id: activeWorkspace.id,
      name,
      price_change_pct: Number(pricePct) || 0,
      discount_change_pct: Number(discountPct) || 0,
      volume_change_pct: Number(volumePct) || 0,
      cost_change_pct: Number(costPct) || 0,
      assumptions_text: assumptions,
    });
    setName("");
    await loadAll();
  };

  if (loading) return <Skeleton className="h-56 w-full" />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  const fmtMoney = (v: number | null | undefined) => {
    if (v === null || v === undefined) return "—";
    return formatMetricDisplay(v, "currency", currency);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--accent-primary)]">
            What-If Modeling
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
            Scenario <span className="font-editorial font-normal italic gradient-text">simulator</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Test price, volume, discount, and cost changes safely without altering your real business data.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
          <Badge tone="warning">What-If Estimate</Badge>
        </div>
      </div>

      {canWrite && (
        <Card className="p-5">
          <h3 className="text-sm font-medium">Run What-If Scenario</h3>
          <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              label="Scenario Name"
              placeholder="e.g. 5% Price Increase Test"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input label="Price Change (%)" type="number" step="0.5" value={pricePct} onChange={(e) => setPricePct(e.target.value)} />
            <Input label="Volume Change (%)" type="number" step="0.5" value={volumePct} onChange={(e) => setVolumePct(e.target.value)} />
            <Input label="Discount Change (%)" type="number" step="0.5" value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} />
            <Input label="Cost Change (%)" type="number" step="0.5" value={costPct} onChange={(e) => setCostPct(e.target.value)} />
            <Input label="Assumptions" required value={assumptions} onChange={(e) => setAssumptions(e.target.value)} />
            <div className="sm:col-span-2 lg:col-span-3">
              <Button type="submit">
                <SlidersHorizontal className="h-4 w-4" />
                Calculate &amp; Save Scenario
              </Button>
            </div>
          </form>
        </Card>
      )}

      {scenarios.length === 0 ? (
        <EmptyState
          title="No Saved Scenarios"
          description="Run a scenario above to compare projected revenue, profit, and margin against your current baseline."
        />
      ) : (
        <div className="space-y-5">
          {scenarios.map((s) => {
            const baseGross = Number(s.baseline.gross_revenue ?? 0);
            const projGross = Number(s.projected.gross_revenue ?? 0);
            const revDelta = Number(s.projected.revenue_delta ?? projGross - baseGross);
            const revDeltaPct = baseGross > 0 ? (revDelta / baseGross) * 100 : null;

            const hasProfit = s.baseline.gross_profit !== null && s.projected.gross_profit !== null;
            const baseProfit = Number(s.baseline.gross_profit ?? 0);
            const projProfit = Number(s.projected.gross_profit ?? 0);
            const profitDelta = projProfit - baseProfit;
            const profitDeltaPct = baseProfit > 0 ? (profitDelta / baseProfit) * 100 : null;

            const baseMargin = baseGross > 0 && hasProfit ? (baseProfit / baseGross) * 100 : null;
            const projMargin = projGross > 0 && hasProfit ? (projProfit / projGross) * 100 : null;

            const hasDisc = s.baseline.discounts !== null && s.projected.discounts !== null;
            const hasCogs = s.baseline.cogs !== null && s.projected.cogs !== null;

            const chartData = [
              {
                metric: "Revenue",
                Baseline: Number((baseGross * currency.rateFromSource).toFixed(2)),
                Projected: Number((projGross * currency.rateFromSource).toFixed(2)),
              },
              ...(hasProfit
                ? [
                    {
                      metric: "Profit",
                      Baseline: Number((baseProfit * currency.rateFromSource).toFixed(2)),
                      Projected: Number((projProfit * currency.rateFromSource).toFixed(2)),
                    },
                  ]
                : []),
            ];

            const isPositive = (hasProfit ? profitDelta : revDelta) >= 0;

            return (
              <Card key={s.id} className="overflow-hidden">
                {/* Card Header + Input Chips */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
                  <div>
                    <h4 className="text-base font-medium text-[var(--text-primary)]">{s.name}</h4>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {Object.entries(s.inputs).map(([k, v]) => {
                        const lbl = INPUT_LABELS[k] ?? k;
                        const num = Number(v);
                        return (
                          <span
                            key={k}
                            className="font-mono-tech rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                          >
                            {lbl}:{" "}
                            <strong
                              className={
                                num > 0
                                  ? "text-emerald-500"
                                  : num < 0
                                    ? "text-red-400"
                                    : "text-[var(--text-primary)]"
                              }
                            >
                              {num > 0 ? `+${num}%` : `${num}%`}
                            </strong>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <Badge tone="warning">What-If Estimate</Badge>
                </div>

                <div className="space-y-5 p-5">
                  {/* Plain-English Outcome Banner */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border p-3.5 ${
                      isPositive
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-red-500/30 bg-red-500/5"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 text-xs">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          isPositive ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-400"
                        }`}
                      >
                        {isPositive ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                      </span>
                      <div>
                        <div className="font-medium text-[var(--text-primary)]">
                          Revenue {revDelta >= 0 ? "gains" : "drops"}{" "}
                          <span className={revDelta >= 0 ? "text-emerald-500" : "text-red-400"}>
                            {revDelta >= 0 ? "+" : ""}
                            {fmtMoney(revDelta)}
                            {revDeltaPct !== null ? ` (${revDelta >= 0 ? "+" : ""}${revDeltaPct.toFixed(1)}%)` : ""}
                          </span>
                          {hasProfit && (
                            <>
                              {" "}
                              · Profit {profitDelta >= 0 ? "gains" : "drops"}{" "}
                              <span className={profitDelta >= 0 ? "text-emerald-500" : "text-red-400"}>
                                {profitDelta >= 0 ? "+" : ""}
                                {fmtMoney(profitDelta)}
                                {profitDeltaPct !== null
                                  ? ` (${profitDelta >= 0 ? "+" : ""}${profitDeltaPct.toFixed(1)}%)`
                                  : ""}
                              </span>
                            </>
                          )}
                        </div>
                        {baseMargin !== null && projMargin !== null && (
                          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            Profit margin moves from <strong>{baseMargin.toFixed(1)}%</strong> to{" "}
                            <strong>{projMargin.toFixed(1)}%</strong> (
                            {(projMargin - baseMargin) >= 0 ? "+" : ""}
                            {(projMargin - baseMargin).toFixed(1)} pts)
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Table (7 cols) + Chart (5 cols) */}
                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="overflow-x-auto lg:col-span-7">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                            <th className="pb-2 font-medium">Metric</th>
                            <th className="pb-2 text-right font-medium">Current</th>
                            <th className="pb-2 text-right font-medium">Projected</th>
                            <th className="pb-2 text-right font-medium">Impact</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          <tr>
                            <td className="py-2.5 font-medium text-[var(--text-primary)]">Gross Revenue</td>
                            <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                              {fmtMoney(baseGross)}
                            </td>
                            <td className="py-2.5 text-right tabular-nums font-medium text-[var(--text-primary)]">
                              {fmtMoney(projGross)}
                            </td>
                            <td
                              className={`py-2.5 text-right tabular-nums font-medium ${
                                revDelta >= 0 ? "text-emerald-500" : "text-red-400"
                              }`}
                            >
                              {revDelta >= 0 ? "+" : ""}
                              {fmtMoney(revDelta)}
                            </td>
                          </tr>
                          {hasProfit && (
                            <tr>
                              <td className="py-2.5 font-medium text-[var(--text-primary)]">Gross Profit</td>
                              <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                                {fmtMoney(baseProfit)}
                              </td>
                              <td className="py-2.5 text-right tabular-nums font-medium text-[var(--text-primary)]">
                                {fmtMoney(projProfit)}
                              </td>
                              <td
                                className={`py-2.5 text-right tabular-nums font-medium ${
                                  profitDelta >= 0 ? "text-emerald-500" : "text-red-400"
                                }`}
                              >
                                {profitDelta >= 0 ? "+" : ""}
                                {fmtMoney(profitDelta)}
                              </td>
                            </tr>
                          )}
                          {hasDisc && (
                            <tr>
                              <td className="py-2.5 text-[var(--text-secondary)]">Discounts</td>
                              <td className="py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                                {fmtMoney(s.baseline.discounts)}
                              </td>
                              <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                                {fmtMoney(s.projected.discounts)}
                              </td>
                              <td className="py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                                {Number(s.projected.discounts) - Number(s.baseline.discounts) >= 0 ? "+" : ""}
                                {fmtMoney(Number(s.projected.discounts) - Number(s.baseline.discounts))}
                              </td>
                            </tr>
                          )}
                          {hasCogs && (
                            <tr>
                              <td className="py-2.5 text-[var(--text-secondary)]">Product Cost (COGS)</td>
                              <td className="py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                                {fmtMoney(s.baseline.cogs)}
                              </td>
                              <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                                {fmtMoney(s.projected.cogs)}
                              </td>
                              <td className="py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                                {Number(s.projected.cogs) - Number(s.baseline.cogs) >= 0 ? "+" : ""}
                                {fmtMoney(Number(s.projected.cogs) - Number(s.baseline.cogs))}
                              </td>
                            </tr>
                          )}
                          {baseMargin !== null && projMargin !== null && (
                            <tr>
                              <td className="py-2.5 font-medium text-[var(--text-primary)]">Profit Margin</td>
                              <td className="py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                                {baseMargin.toFixed(1)}%
                              </td>
                              <td className="py-2.5 text-right tabular-nums font-medium text-[var(--text-primary)]">
                                {projMargin.toFixed(1)}%
                              </td>
                              <td
                                className={`py-2.5 text-right tabular-nums font-medium ${
                                  projMargin - baseMargin >= 0 ? "text-emerald-500" : "text-red-400"
                                }`}
                              >
                                {projMargin - baseMargin >= 0 ? "+" : ""}
                                {(projMargin - baseMargin).toFixed(1)} pts
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-3.5 lg:col-span-5">
                      <div className="mb-2 text-[11px] font-medium text-[var(--text-secondary)]">
                        Current vs Projected Comparison
                      </div>
                      <div className="h-44 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={chartData}>
                            <CartesianGrid strokeDasharray="2 4" stroke="var(--border-subtle)" />
                            <XAxis dataKey="metric" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                            <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} width={48} />
                            <Tooltip contentStyle={TOOLTIP_STYLE} />
                            <Legend wrapperStyle={{ fontSize: "10px" }} />
                            <Bar dataKey="Baseline" name="Current" fill="#71717a" radius={[2, 2, 0, 0]} />
                            <Bar dataKey="Projected" name="Projected" fill={accentColors.start} radius={[2, 2, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  <p className="border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)]">
                    Assumption: {s.assumptions_text}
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
