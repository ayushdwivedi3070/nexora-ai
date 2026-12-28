import csv
import io
import json
import time
import httpx
import openpyxl
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.platform import Workspace
from app.schemas.analytics import AnalyticsDashboardOut, MetricDefinitionOut
from app.services.analytics_engine import build_analytics_dashboard, get_drilldown_rows
from app.services.audit import record_audit_event
from app.services.semantic_metrics import ensure_default_metrics

router = APIRouter(prefix="/analytics", tags=["analytics"])


def _verify_ws(db: Session, org_id: str, workspace_id: str) -> Workspace:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == workspace_id, Workspace.organization_id == org_id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    return ws


@router.get("/metrics", response_model=list[MetricDefinitionOut])
def list_metric_definitions(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
) -> list[MetricDefinitionOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    metrics = ensure_default_metrics(db, auth.organization.id, workspace_id)
    return [
        MetricDefinitionOut(
            id=m.id,
            workspace_id=m.workspace_id,
            metric_key=m.metric_key,
            name=m.name,
            description=m.description,
            formula=m.formula,
            required_fields=json.loads(m.required_fields_json),
            unit=m.unit,
            grain=m.grain,
            owner=m.owner,
            approval_status=m.approval_status,
            version=m.version,
            created_at=m.created_at,
        )
        for m in metrics
    ]


@router.get("/dashboard", response_model=AnalyticsDashboardOut)
def get_analytics_dashboard(
    workspace_id: str = Query(...),
    dataset_id: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    compare_previous: bool = Query(default=False),
    region: str | None = Query(default=None),
    channel: str | None = Query(default=None),
    category: str | None = Query(default=None),
    auth: CurrentAuth = Depends(require_permission("overview:read")),
    db: Session = Depends(get_db),
) -> AnalyticsDashboardOut:
    _verify_ws(db, auth.organization.id, workspace_id)
    data = build_analytics_dashboard(
        db,
        auth.organization.id,
        workspace_id,
        dataset_id=dataset_id,
        date_from=date_from,
        date_to=date_to,
        compare_previous=compare_previous,
        region=region,
        channel=channel,
        category=category,
    )
    return AnalyticsDashboardOut(**data)


@router.get("/drilldown")
def get_analytics_drilldown(
    workspace_id: str = Query(...),
    dataset_id: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    region: str | None = Query(default=None),
    channel: str | None = Query(default=None),
    category: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    auth: CurrentAuth = Depends(require_permission("analytics:read")),
    db: Session = Depends(get_db),
) -> dict:
    _verify_ws(db, auth.organization.id, workspace_id)
    return get_drilldown_rows(
        db,
        auth.organization.id,
        workspace_id,
        dataset_id=dataset_id,
        date_from=date_from,
        date_to=date_to,
        region=region,
        channel=channel,
        category=category,
        limit=limit,
        offset=offset,
    )


@router.get("/export")
def export_analytics_data(
    workspace_id: str = Query(...),
    format: str = Query(default="csv", pattern="^(csv|xlsx)$"),
    dataset_id: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    region: str | None = Query(default=None),
    channel: str | None = Query(default=None),
    category: str | None = Query(default=None),
    auth: CurrentAuth = Depends(require_permission("reports:export")),
    db: Session = Depends(get_db),
):
    _verify_ws(db, auth.organization.id, workspace_id)
    drill = get_drilldown_rows(
        db,
        auth.organization.id,
        workspace_id,
        dataset_id=dataset_id,
        date_from=date_from,
        date_to=date_to,
        region=region,
        channel=channel,
        category=category,
        limit=10_000,
        offset=0,
    )
    rows = drill["rows"]
    headers = list(rows[0].keys()) if rows else ["notice"]

    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=workspace_id,
        user_id=auth.user.id,
        action="analytics.export",
        resource_type="dataset",
        resource_id=dataset_id,
        details={"format": format, "row_count": len(rows)},
    )
    db.commit()

    if format == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=headers)
        writer.writeheader()
        if rows:
            writer.writerows(rows)
        else:
            writer.writerow({"notice": "No matching records"})
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=nexora_analytics_export.csv"},
        )

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Analytics Export"
    ws.append(headers)
    if rows:
        for r in rows:
            ws.append([r.get(h) for h in headers])
    else:
        ws.append(["No matching records"])
    out_buf = io.BytesIO()
    wb.save(out_buf)
    out_buf.seek(0)
    return StreamingResponse(
        out_buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=nexora_analytics_export.xlsx"},
    )


_FX_CACHE: dict[str, object] = {"expires_at": 0.0, "payload": None}


@router.get("/exchange-rates")
def get_live_exchange_rates(
    auth: CurrentAuth = Depends(require_permission("overview:read")),
) -> dict:
    now = time.time()
    cached = _FX_CACHE.get("payload")
    if cached and now < float(_FX_CACHE.get("expires_at", 0.0)):
        return cached  # type: ignore[return-value]

    target_codes = ["USD", "INR", "EUR", "GBP", "AED", "JPY"]
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.get("https://open.er-api.com/v6/latest/USD")
            resp.raise_for_status()
            data = resp.json()
        raw_rates = data.get("rates", {})
        rates = {code: float(raw_rates[code]) for code in target_codes if code in raw_rates}
        payload = {
            "base": "USD",
            "status": "live",
            "updated_at": data.get("time_last_update_utc"),
            "rates": rates,
        }
        _FX_CACHE["payload"] = payload
        _FX_CACHE["expires_at"] = now + 3600
        return payload
    except Exception:
        return {
            "base": "USD",
            "status": "unavailable",
            "updated_at": None,
            "rates": {"USD": 1.0},
        }
