import json
from typing import Any
from sqlalchemy.orm import Session
from app.models.analytics import MetricDefinition
from app.services.etl_engine import safe_eval_expression
from app.services.profiling import _try_float

DEFAULT_RETAIL_METRICS: list[dict[str, Any]] = [
    {
        "metric_key": "gross_revenue",
        "name": "Gross Revenue",
        "description": "Sum of gross sales before discounts and refunds.",
        "formula": "SUM(gross_revenue)",
        "required_fields": ["gross_revenue"],
        "unit": "currency",
        "grain": "order",
    },
    {
        "metric_key": "net_revenue",
        "name": "Net Revenue",
        "description": "Confirmed net revenue after organization-approved deductions.",
        "formula": "Confirmed net_revenue mapping or approved formula",
        "required_fields": ["net_revenue"],
        "unit": "currency",
        "grain": "order",
    },
    {
        "metric_key": "orders",
        "name": "Orders",
        "description": "Distinct order count from mapped order_id.",
        "formula": "COUNT(DISTINCT order_id)",
        "required_fields": ["order_id"],
        "unit": "count",
        "grain": "order",
    },
    {
        "metric_key": "units_sold",
        "name": "Units Sold",
        "description": "Total quantity of units sold.",
        "formula": "SUM(quantity)",
        "required_fields": ["quantity"],
        "unit": "count",
        "grain": "order_item",
    },
    {
        "metric_key": "aov",
        "name": "Average Order Value",
        "description": "Gross revenue divided by distinct orders.",
        "formula": "gross_revenue / orders",
        "required_fields": ["gross_revenue", "order_id"],
        "unit": "currency",
        "grain": "order",
    },
    {
        "metric_key": "discounts",
        "name": "Total Discounts",
        "description": "Sum of promotional and order discounts.",
        "formula": "SUM(discount_amount)",
        "required_fields": ["discount_amount"],
        "unit": "currency",
        "grain": "order",
    },
    {
        "metric_key": "refunds",
        "name": "Refunds & Returns",
        "description": "Sum of refunded or returned amounts.",
        "formula": "SUM(refund_amount)",
        "required_fields": ["refund_amount"],
        "unit": "currency",
        "grain": "order",
    },
    {
        "metric_key": "gross_profit",
        "name": "Gross Profit",
        "description": "Gross revenue minus Cost of Goods Sold (COGS).",
        "formula": "SUM(gross_revenue) - SUM(cogs)",
        "required_fields": ["gross_revenue", "cogs"],
        "unit": "currency",
        "grain": "order",
    },
    {
        "metric_key": "gross_margin_pct",
        "name": "Gross Margin %",
        "description": "Gross profit as a percentage of gross revenue.",
        "formula": "(gross_profit / gross_revenue) * 100",
        "required_fields": ["gross_revenue", "cogs"],
        "unit": "percent",
        "grain": "order",
    },
    {
        "metric_key": "active_customers",
        "name": "Active Customers",
        "description": "Distinct customers with at least one order in the period.",
        "formula": "COUNT(DISTINCT customer_id)",
        "required_fields": ["customer_id"],
        "unit": "count",
        "grain": "customer",
    },
]


def ensure_default_metrics(db: Session, org_id: str, workspace_id: str) -> list[MetricDefinition]:
    existing = (
        db.query(MetricDefinition)
        .filter(MetricDefinition.workspace_id == workspace_id, MetricDefinition.organization_id == org_id)
        .all()
    )
    existing_keys = {m.metric_key for m in existing}
    created = False
    for spec in DEFAULT_RETAIL_METRICS:
        if spec["metric_key"] not in existing_keys:
            db.add(
                MetricDefinition(
                    organization_id=org_id,
                    workspace_id=workspace_id,
                    metric_key=spec["metric_key"],
                    name=spec["name"],
                    description=spec["description"],
                    formula=spec["formula"],
                    required_fields_json=json.dumps(spec["required_fields"]),
                    unit=spec["unit"],
                    grain=spec["grain"],
                )
            )
            created = True
    if created:
        db.commit()
        existing = (
            db.query(MetricDefinition)
            .filter(MetricDefinition.workspace_id == workspace_id, MetricDefinition.organization_id == org_id)
            .order_by(MetricDefinition.created_at.asc())
            .all()
        )
    return existing


def _sum_field(rows: list[dict[str, Any]], field: str) -> float:
    return sum((_try_float(r.get(field)) or 0.0) for r in rows)


def _compute_single_metric(
    metric: MetricDefinition,
    rows: list[dict[str, Any]],
    confirmed_fields: set[str],
    net_revenue_status: str,
    net_revenue_formula: str | None,
    net_revenue_missing: list[str],
) -> tuple[str, float | None, list[str], str]:
    key = metric.metric_key
    req = json.loads(metric.required_fields_json)
    formula = metric.formula

    if key == "net_revenue":
        if net_revenue_status == "available_direct" and "net_revenue" in confirmed_fields:
            return "available", round(_sum_field(rows, "net_revenue"), 2), [], "SUM(net_revenue)"
        if net_revenue_status == "available_derived" and net_revenue_formula:
            total = 0.0
            for r in rows:
                val = safe_eval_expression(net_revenue_formula, r)
                total += float(val or 0.0)
            return "available", round(total, 2), [], net_revenue_formula
        return "unavailable", None, net_revenue_missing or ["confirmed net_revenue mapping or formula"], formula

    if key == "aov":
        if "order_id" not in confirmed_fields:
            return "unavailable", None, ["order_id"], formula
        distinct_orders = {str(r.get("order_id")) for r in rows if r.get("order_id") not in (None, "")}
        if "gross_revenue" in confirmed_fields:
            rev = _sum_field(rows, "gross_revenue")
            val = round(rev / len(distinct_orders), 2) if distinct_orders else 0.0
            return "available", val, [], "gross_revenue / orders"
        if net_revenue_status == "available_direct" and "net_revenue" in confirmed_fields:
            rev = _sum_field(rows, "net_revenue")
            val = round(rev / len(distinct_orders), 2) if distinct_orders else 0.0
            return "available", val, [], "net_revenue / orders"
        if net_revenue_status == "available_derived" and net_revenue_formula:
            rev = sum(float(safe_eval_expression(net_revenue_formula, r) or 0.0) for r in rows)
            val = round(rev / len(distinct_orders), 2) if distinct_orders else 0.0
            return "available", val, [], f"({net_revenue_formula}) / orders"
        return "unavailable", None, ["gross_revenue or confirmed net_revenue"], formula

    missing = [f for f in req if f not in confirmed_fields]
    if missing:
        return "unavailable", None, missing, formula

    if key == "gross_revenue":
        return "available", round(_sum_field(rows, "gross_revenue"), 2), [], formula
    if key == "orders":
        distinct_orders = {str(r.get("order_id")) for r in rows if r.get("order_id") not in (None, "")}
        return "available", float(len(distinct_orders)), [], formula
    if key == "units_sold":
        return "available", round(_sum_field(rows, "quantity"), 2), [], formula
    if key == "discounts":
        return "available", round(_sum_field(rows, "discount_amount"), 2), [], formula
    if key == "refunds":
        return "available", round(_sum_field(rows, "refund_amount"), 2), [], formula
    if key == "gross_profit":
        gp = _sum_field(rows, "gross_revenue") - _sum_field(rows, "cogs")
        return "available", round(gp, 2), [], formula
    if key == "gross_margin_pct":
        gross = _sum_field(rows, "gross_revenue")
        gp = gross - _sum_field(rows, "cogs")
        margin = round((gp / gross) * 100, 2) if gross > 0 else 0.0
        return "available", margin, [], formula
    if key == "active_customers":
        distinct_cust = {str(r.get("customer_id")) for r in rows if r.get("customer_id") not in (None, "")}
        return "available", float(len(distinct_cust)), [], formula

    return "unavailable", None, ["Unsupported metric calculation"], formula


def compute_all_metrics(
    metrics: list[MetricDefinition],
    current_rows: list[dict[str, Any]],
    previous_rows: list[dict[str, Any]] | None,
    confirmed_fields: set[str],
    net_revenue_status: str,
    net_revenue_formula: str | None,
    net_revenue_missing: list[str],
) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    for m in metrics:
        status, val, missing, formula = _compute_single_metric(
            m,
            current_rows,
            confirmed_fields,
            net_revenue_status,
            net_revenue_formula,
            net_revenue_missing,
        )
        prev_val: float | None = None
        change_pct: float | None = None
        if status == "available" and previous_rows is not None:
            p_status, p_v, _, _ = _compute_single_metric(
                m,
                previous_rows,
                confirmed_fields,
                net_revenue_status,
                net_revenue_formula,
                net_revenue_missing,
            )
            if p_status == "available" and p_v is not None:
                prev_val = p_v
                if p_v != 0 and val is not None:
                    change_pct = round(((val - p_v) / abs(p_v)) * 100, 2)

        results.append(
            {
                "metric_key": m.metric_key,
                "name": m.name,
                "status": status,
                "value": val,
                "previous_value": prev_val,
                "change_pct": change_pct,
                "unit": m.unit,
                "formula": formula,
                "description": m.description,
                "missing_dependencies": missing,
            }
        )
    return results
