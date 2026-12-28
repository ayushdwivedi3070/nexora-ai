from collections import defaultdict
from typing import Any
from scipy import stats
from sqlalchemy.orm import Session
from app.services.analytics_engine import _filter_rows, load_mapped_workspace_data
from app.services.profiling import _try_float


def run_investigation_analysis(
    db: Session,
    organization_id: str,
    workspace_id: str,
    *,
    metric_key: str,
    date_from: str,
    date_to: str,
    compare_from: str,
    compare_to: str,
) -> dict[str, Any]:
    loaded = load_mapped_workspace_data(db, organization_id, workspace_id)
    rows = loaded["rows"]
    confirmed = loaded["confirmed_fields"]

    if not rows:
        return {
            "observed_change": {"status": "unavailable", "reason": "No mapped dataset rows available."},
            "contributing_segments": [],
            "statistical_summary": {"test": "none", "reason": "No data"},
            "limitations_text": "No mapped analytical dataset found in this workspace.",
            "confidence_label": "unresolved",
        }

    curr_rows = _filter_rows(rows, date_from=date_from, date_to=date_to)
    base_rows = _filter_rows(rows, date_from=compare_from, date_to=compare_to)

    def _row_metric_val(r: dict[str, Any]) -> float:
        if metric_key == "gross_profit" and "cogs" in confirmed:
            return (_try_float(r.get("gross_revenue")) or 0.0) - (_try_float(r.get("cogs")) or 0.0)
        if metric_key == "orders":
            return 1.0
        return _try_float(r.get(metric_key if metric_key in confirmed else "gross_revenue")) or 0.0

    curr_vals = [_row_metric_val(r) for r in curr_rows]
    base_vals = [_row_metric_val(r) for r in base_rows]
    curr_total = round(sum(curr_vals), 2)
    base_total = round(sum(base_vals), 2)
    delta = round(curr_total - base_total, 2)
    delta_pct = round((delta / abs(base_total)) * 100, 2) if base_total != 0 else None

    # Dimension contribution analysis
    segments: list[dict[str, Any]] = []
    for dim in ("category", "region", "channel"):
        if dim not in confirmed:
            continue
        c_map: dict[str, float] = defaultdict(float)
        b_map: dict[str, float] = defaultdict(float)
        for r in curr_rows:
            c_map[str(r.get(dim) or "Unspecified")] += _row_metric_val(r)
        for r in base_rows:
            b_map[str(r.get(dim) or "Unspecified")] += _row_metric_val(r)
        for seg_val in set(c_map.keys()) | set(b_map.keys()):
            seg_delta = round(c_map[seg_val] - b_map[seg_val], 2)
            share_pct = round((seg_delta / delta) * 100, 1) if delta != 0 else 0.0
            segments.append(
                {
                    "dimension": dim,
                    "segment": seg_val,
                    "baseline": round(b_map[seg_val], 2),
                    "current": round(c_map[seg_val], 2),
                    "delta": seg_delta,
                    "contribution_pct": share_pct,
                }
            )
    segments.sort(key=lambda s: abs(s["delta"]), reverse=True)

    # Welch's t-test when sample size permits
    if len(curr_vals) >= 5 and len(base_vals) >= 5:
        t_stat, p_val = stats.ttest_ind(curr_vals, base_vals, equal_var=False)
        stat_summary = {
            "test": "Welch two-sample t-test",
            "n_current": len(curr_vals),
            "n_baseline": len(base_vals),
            "t_statistic": round(float(t_stat), 4),
            "p_value": round(float(p_val), 4),
            "interpretation": (
                "Statistically significant difference in per-record distribution (p < 0.05); association only, not causal proof."
                if p_val < 0.05
                else "Difference is not statistically significant at alpha=0.05."
            ),
        }
        confidence = "supported" if p_val < 0.05 else "possible"
    else:
        stat_summary = {
            "test": "Welch two-sample t-test (skipped)",
            "n_current": len(curr_vals),
            "n_baseline": len(base_vals),
            "reason": "Sample size < 5 in at least one period; statistical significance test skipped.",
        }
        confidence = "possible" if (curr_vals and base_vals) else "unresolved"

    return {
        "observed_change": {
            "metric_key": metric_key,
            "baseline_total": base_total,
            "current_total": curr_total,
            "delta": delta,
            "delta_pct": delta_pct,
            "n_current": len(curr_vals),
            "n_baseline": len(base_vals),
        },
        "contributing_segments": segments[:10],
        "statistical_summary": stat_summary,
        "limitations_text": (
            "Observational variance and segment contribution analysis only. "
            "Statistical association does not establish causal root cause without controlled experimentation."
        ),
        "confidence_label": confidence,
    }


def simulate_business_scenario(
    db: Session,
    organization_id: str,
    workspace_id: str,
    *,
    price_change_pct: float,
    discount_change_pct: float,
    volume_change_pct: float,
    cost_change_pct: float,
) -> dict[str, Any]:
    loaded = load_mapped_workspace_data(db, organization_id, workspace_id)
    rows = loaded["rows"]
    confirmed = loaded["confirmed_fields"]

    base_gross = round(sum((_try_float(r.get("gross_revenue")) or 0.0) for r in rows), 2)
    base_disc = round(sum((_try_float(r.get("discount_amount")) or 0.0) for r in rows), 2)
    base_cogs = (
        round(sum((_try_float(r.get("cogs")) or 0.0) for r in rows), 2)
        if "cogs" in confirmed
        else None
    )
    base_gp = round(base_gross - base_cogs, 2) if base_cogs is not None else None

    vol_factor = 1.0 + (volume_change_pct / 100.0)
    price_factor = 1.0 + (price_change_pct / 100.0)
    disc_factor = 1.0 + (discount_change_pct / 100.0)
    cost_factor = 1.0 + (cost_change_pct / 100.0)

    proj_gross = round(base_gross * vol_factor * price_factor, 2)
    proj_disc = round(base_disc * vol_factor * disc_factor, 2)
    proj_cogs = round(base_cogs * vol_factor * cost_factor, 2) if base_cogs is not None else None
    proj_gp = round(proj_gross - proj_cogs, 2) if proj_cogs is not None else None

    return {
        "baseline": {
            "gross_revenue": base_gross,
            "discounts": base_disc,
            "cogs": base_cogs,
            "gross_profit": base_gp,
        },
        "projected": {
            "gross_revenue": proj_gross,
            "discounts": proj_disc,
            "cogs": proj_cogs,
            "gross_profit": proj_gp,
            "revenue_delta": round(proj_gross - base_gross, 2),
        },
    }
