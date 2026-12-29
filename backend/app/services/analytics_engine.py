import json
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any
from sqlalchemy.orm import Session
from app.models.etl import SchemaMapping
from app.models.ingestion import BronzeRow, DataSource, Dataset
from app.services.etl_engine import safe_eval_expression
from app.services.mapping import evaluate_net_revenue_readiness
from app.services.profiling import _try_float
from app.services.semantic_metrics import compute_all_metrics, ensure_default_metrics


def _parse_date_prefix(val: Any) -> datetime | None:
    if val is None:
        return None
    s = str(val).strip()[:10]
    try:
        return datetime.strptime(s, "%Y-%m-%d")
    except ValueError:
        return None


def load_mapped_workspace_data(
    db: Session,
    organization_id: str,
    workspace_id: str,
    dataset_id: str | None = None,
) -> dict[str, Any]:
    q = (
        db.query(Dataset)
        .join(DataSource, DataSource.id == Dataset.data_source_id)
        .filter(
            Dataset.organization_id == organization_id,
            Dataset.workspace_id == workspace_id,
            DataSource.status == "active",
        )
    )
    if dataset_id:
        q = q.filter(Dataset.id == dataset_id)
    dataset = q.order_by(Dataset.last_ingested_at.desc()).first()
    if not dataset:
        return {"dataset": None, "rows": [], "confirmed_fields": set(), "readiness": None}

    mapping_rec = (
        db.query(SchemaMapping)
        .filter(SchemaMapping.dataset_id == dataset.id, SchemaMapping.organization_id == organization_id)
        .order_by(SchemaMapping.version.desc())
        .first()
    )
    if not mapping_rec:
        return {"dataset": dataset, "rows": [], "confirmed_fields": set(), "readiness": None}

    mappings = json.loads(mapping_rec.mappings_json)
    col_to_canonical = {
        m["source_column"]: m["canonical_field"]
        for m in mappings
        if m.get("canonical_field") and m.get("confirmed")
    }
    confirmed_fields = set(col_to_canonical.values())
    readiness = evaluate_net_revenue_readiness(
        mappings, mapping_rec.net_revenue_formula, mapping_rec.net_revenue_confirmed
    )

    bronze = (
        db.query(BronzeRow)
        .filter(BronzeRow.dataset_id == dataset.id, BronzeRow.organization_id == organization_id)
        .order_by(BronzeRow.row_index.asc())
        .all()
    )
    canonical_rows: list[dict[str, Any]] = []
    for b in bronze:
        raw = json.loads(b.data_json)
        mapped = {canon: raw.get(src) for src, canon in col_to_canonical.items()}
        canonical_rows.append(mapped)

    return {
        "dataset": dataset,
        "rows": canonical_rows,
        "confirmed_fields": confirmed_fields,
        "readiness": readiness,
    }


def _filter_rows(
    rows: list[dict[str, Any]],
    *,
    date_from: str | None = None,
    date_to: str | None = None,
    region: str | None = None,
    channel: str | None = None,
    category: str | None = None,
) -> list[dict[str, Any]]:
    df = _parse_date_prefix(date_from) if date_from else None
    dt = _parse_date_prefix(date_to) if date_to else None

    out = []
    for r in rows:
        if df or dt:
            rd = _parse_date_prefix(r.get("order_date"))
            if rd is None:
                continue
            if df and rd < df:
                continue
            if dt and rd > dt:
                continue
        if region and str(r.get("region", "")) != region:
            continue
        if channel and str(r.get("channel", "")) != channel:
            continue
        if category and str(r.get("category", "")) != category:
            continue
        out.append(r)
    return out


def _group_breakdown(
    rows: list[dict[str, Any]],
    dim: str,
    confirmed_fields: set[str],
    net_revenue_status: str,
    net_revenue_formula: str | None,
) -> list[dict[str, Any]]:
    if dim not in confirmed_fields:
        return []
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        key = str(r.get(dim) or "Unspecified")
        groups[key].append(r)

    items = []
    for k, grp in groups.items():
        gross = sum((_try_float(x.get("gross_revenue")) or 0.0) for x in grp) if "gross_revenue" in confirmed_fields else None
        net = None
        if net_revenue_status == "available_direct":
            net = round(sum((_try_float(x.get("net_revenue")) or 0.0) for x in grp), 2)
        elif net_revenue_status == "available_derived" and net_revenue_formula:
            net = round(sum(float(safe_eval_expression(net_revenue_formula, x) or 0.0) for x in grp), 2)
        orders = (
            len({str(x.get("order_id")) for x in grp if x.get("order_id") not in (None, "")})
            if "order_id" in confirmed_fields
            else len(grp)
        )
        items.append(
            {
                "dimension": k,
                "gross_revenue": round(gross, 2) if gross is not None else None,
                "net_revenue": net,
                "orders": orders,
            }
        )
    items.sort(key=lambda x: (x["gross_revenue"] or 0.0, x["orders"]), reverse=True)
    return items[:15]


def build_analytics_dashboard(
    db: Session,
    organization_id: str,
    workspace_id: str,
    *,
    dataset_id: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    compare_previous: bool = False,
    region: str | None = None,
    channel: str | None = None,
    category: str | None = None,
) -> dict[str, Any]:
    loaded = load_mapped_workspace_data(db, organization_id, workspace_id, dataset_id)
    dataset = loaded["dataset"]
    all_rows = loaded["rows"]
    confirmed = loaded["confirmed_fields"]
    readiness = loaded["readiness"]

    if not dataset or not readiness:
        return {
            "dataset_id": dataset.id if dataset else None,
            "dataset_name": dataset.name if dataset else None,
            "data_freshness_at": dataset.last_ingested_at if dataset else None,
            "record_count": 0,
            "available_dimensions": {},
            "kpis": [],
            "time_series": [],
            "by_category": [],
            "by_region": [],
            "by_channel": [],
            "top_products": [],
            "domain_availability": {},
        }

    available_dimensions: dict[str, list[str]] = {}
    for dim in ("region", "channel", "category"):
        if dim in confirmed:
            vals = sorted({str(r.get(dim)) for r in all_rows if r.get(dim) not in (None, "")})
            available_dimensions[dim] = vals

    filtered = _filter_rows(
        all_rows,
        date_from=date_from,
        date_to=date_to,
        region=region,
        channel=channel,
        category=category,
    )

    prev_rows: list[dict[str, Any]] | None = None
    if compare_previous and date_from and date_to:
        df = _parse_date_prefix(date_from)
        dt = _parse_date_prefix(date_to)
        if df and dt and dt >= df:
            span = (dt - df).days + 1
            prev_to = (df - timedelta(days=1)).strftime("%Y-%m-%d")
            prev_from = (df - timedelta(days=span)).strftime("%Y-%m-%d")
            prev_rows = _filter_rows(
                all_rows,
                date_from=prev_from,
                date_to=prev_to,
                region=region,
                channel=channel,
                category=category,
            )

    metrics = ensure_default_metrics(db, organization_id, workspace_id)
    nr_status = readiness["net_revenue_status"]
    nr_formula = readiness["net_revenue_formula"]
    nr_missing = readiness["net_revenue_missing_inputs"]

    kpis = compute_all_metrics(
        metrics, filtered, prev_rows, confirmed, nr_status, nr_formula, nr_missing
    )

    # Time series by order_date
    time_series: list[dict[str, Any]] = []
    if "order_date" in confirmed:
        by_date: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for r in filtered:
            d = str(r.get("order_date") or "")[:10]
            if d:
                by_date[d].append(r)
        for d in sorted(by_date.keys()):
            grp = by_date[d]
            point: dict[str, Any] = {"date": d}
            if "gross_revenue" in confirmed:
                point["gross_revenue"] = round(sum((_try_float(x.get("gross_revenue")) or 0.0) for x in grp), 2)
            if nr_status == "available_direct":
                point["net_revenue"] = round(sum((_try_float(x.get("net_revenue")) or 0.0) for x in grp), 2)
            elif nr_status == "available_derived" and nr_formula:
                point["net_revenue"] = round(
                    sum(float(safe_eval_expression(nr_formula, x) or 0.0) for x in grp), 2
                )
            if "order_id" in confirmed:
                point["orders"] = len({str(x.get("order_id")) for x in grp if x.get("order_id")})
            time_series.append(point)

    domain_availability = {
        "sales": {"available": "gross_revenue" in confirmed or "order_id" in confirmed, "missing": []},
        "financial": {
            "available": "gross_revenue" in confirmed and "cogs" in confirmed,
            "missing": [f for f in ("gross_revenue", "cogs") if f not in confirmed],
        },
        "customer": {
            "available": "customer_id" in confirmed,
            "missing": [] if "customer_id" in confirmed else ["customer_id"],
        },
        "product": {
            "available": "product_id" in confirmed or "category" in confirmed,
            "missing": [] if ("product_id" in confirmed or "category" in confirmed) else ["product_id or category"],
        },
        "marketing": {"available": False, "missing": ["campaign_spend", "attribution_channel"]},
        "inventory": {"available": False, "missing": ["stock_on_hand", "inventory_snapshot_date"]},
        "operations": {"available": False, "missing": ["fulfillment_time", "delivery_status"]},
    }

    return {
        "dataset_id": dataset.id,
        "dataset_name": dataset.name,
        "data_freshness_at": dataset.last_ingested_at,
        "record_count": len(filtered),
        "available_dimensions": available_dimensions,
        "kpis": kpis,
        "time_series": time_series,
        "by_category": _group_breakdown(filtered, "category", confirmed, nr_status, nr_formula),
        "by_region": _group_breakdown(filtered, "region", confirmed, nr_status, nr_formula),
        "by_channel": _group_breakdown(filtered, "channel", confirmed, nr_status, nr_formula),
        "top_products": _group_breakdown(filtered, "product_id", confirmed, nr_status, nr_formula),
        "domain_availability": domain_availability,
    }


def get_drilldown_rows(
    db: Session,
    organization_id: str,
    workspace_id: str,
    *,
    dataset_id: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    region: str | None = None,
    channel: str | None = None,
    category: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    loaded = load_mapped_workspace_data(db, organization_id, workspace_id, dataset_id)
    filtered = _filter_rows(
        loaded["rows"],
        date_from=date_from,
        date_to=date_to,
        region=region,
        channel=channel,
        category=category,
    )
    return {
        "total": len(filtered),
        "rows": filtered[offset : offset + limit],
    }
