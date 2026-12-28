import csv
import io
import json
from datetime import datetime, timezone
import openpyxl
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.etl import CuratedDataset, PipelineRun, QualityRun
from app.models.governance import AlertEvent, AlertRule, GeneratedReport, GovernanceEntry
from app.models.ingestion import DataSource, Dataset, IngestionRun
from app.models.ml import MlModelVersion
from app.models.platform import Workspace
from app.schemas.governance import (
    AlertActionRequest,
    AlertEventOut,
    AlertRuleCreate,
    AlertRuleOut,
    GovernanceUpdate,
    ReportCreate,
    ReportOut,
)
from app.services.analytics_engine import build_analytics_dashboard, get_drilldown_rows
from app.services.audit import record_audit_event
from app.services.semantic_metrics import ensure_default_metrics

router = APIRouter(tags=["monitoring-reports-governance"])


def _verify_ws(db: Session, org_id: str, workspace_id: str) -> Workspace:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == workspace_id, Workspace.organization_id == org_id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    return ws


@router.get("/monitoring/overview")
def monitoring_overview(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("monitoring:read")),
    db: Session = Depends(get_db),
) -> dict:
    _verify_ws(db, auth.organization.id, workspace_id)
    sources = db.query(DataSource).filter(DataSource.workspace_id == workspace_id, DataSource.organization_id == auth.organization.id).all()
    ing_runs = (
        db.query(IngestionRun)
        .filter(IngestionRun.workspace_id == workspace_id, IngestionRun.organization_id == auth.organization.id)
        .order_by(IngestionRun.created_at.desc())
        .limit(10)
        .all()
    )
    pipe_runs = (
        db.query(PipelineRun)
        .filter(PipelineRun.workspace_id == workspace_id, PipelineRun.organization_id == auth.organization.id)
        .order_by(PipelineRun.created_at.desc())
        .limit(10)
        .all()
    )
    models = db.query(MlModelVersion).filter(MlModelVersion.workspace_id == workspace_id, MlModelVersion.organization_id == auth.organization.id).all()
    open_alerts = db.query(AlertEvent).filter(AlertEvent.workspace_id == workspace_id, AlertEvent.organization_id == auth.organization.id, AlertEvent.status == "open").count()

    return {
        "data_sources": {
            "total": len(sources),
            "active": sum(1 for s in sources if s.status == "active"),
            "paused": sum(1 for s in sources if s.status == "paused"),
        },
        "ingestion": {
            "recent_runs": len(ing_runs),
            "failed_runs": sum(1 for r in ing_runs if r.status == "failed"),
            "last_successful_at": next((r.finished_at.isoformat() for r in ing_runs if r.status == "succeeded" and r.finished_at), None),
        },
        "pipelines": {
            "recent_runs": len(pipe_runs),
            "failed_runs": sum(1 for r in pipe_runs if r.status == "failed"),
            "total_rejected_rows": sum(r.rows_rejected for r in pipe_runs),
        },
        "models": {
            "total": len(models),
            "approved": sum(1 for m in models if m.approval_status == "approved"),
            "drift_monitoring": "unavailable (no live ground-truth label stream configured)",
        },
        "open_alerts": open_alerts,
        "notification_channel": "in-app only (external email/Slack provider not configured)",
    }


@router.get("/alerts/rules", response_model=list[AlertRuleOut])
def list_alert_rules(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("monitoring:read")),
    db: Session = Depends(get_db),
) -> list[AlertRuleOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    rules = db.query(AlertRule).filter(AlertRule.workspace_id == workspace_id, AlertRule.organization_id == auth.organization.id).all()
    return [
        AlertRuleOut(
            id=r.id,
            workspace_id=r.workspace_id,
            name=r.name,
            alert_type=r.alert_type,
            target_key=r.target_key,
            threshold_value=r.threshold_value,
            severity=r.severity,
            is_enabled=r.is_enabled,
            created_at=r.created_at,
        )
        for r in rules
    ]


@router.post("/alerts/rules", response_model=AlertRuleOut, status_code=status.HTTP_201_CREATED)
def create_alert_rule(
    payload: AlertRuleCreate,
    auth: CurrentAuth = Depends(require_permission("monitoring:read")),
    db: Session = Depends(get_db),
) -> AlertRuleOut:
    _verify_ws(db, auth.organization.id, payload.workspace_id)
    rule = AlertRule(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        name=payload.name.strip(),
        alert_type=payload.alert_type,
        target_key=payload.target_key,
        threshold_value=payload.threshold_value,
        severity=payload.severity,
        created_by=auth.user.id,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return AlertRuleOut(
        id=rule.id,
        workspace_id=rule.workspace_id,
        name=rule.name,
        alert_type=rule.alert_type,
        target_key=rule.target_key,
        threshold_value=rule.threshold_value,
        severity=rule.severity,
        is_enabled=rule.is_enabled,
        created_at=rule.created_at,
    )


@router.post("/alerts/evaluate", response_model=list[AlertEventOut])
def evaluate_alerts(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("monitoring:read")),
    db: Session = Depends(get_db),
) -> list[AlertEventOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    rules = db.query(AlertRule).filter(AlertRule.workspace_id == workspace_id, AlertRule.organization_id == auth.organization.id, AlertRule.is_enabled.is_(True)).all()
    dash = build_analytics_dashboard(db, auth.organization.id, workspace_id)
    kpis = {k["metric_key"]: k for k in dash["kpis"]}

    created_events: list[AlertEvent] = []
    for rule in rules:
        triggered = False
        msg = ""
        evidence: dict = {}
        if rule.alert_type == "kpi_threshold" and rule.threshold_value is not None:
            m = kpis.get(rule.target_key)
            if m and m["status"] == "available" and m["value"] is not None and m["value"] < rule.threshold_value:
                triggered = True
                msg = f"{m['name']} ({m['value']}) is below threshold ({rule.threshold_value})."
                evidence = {"metric": rule.target_key, "value": m["value"], "threshold": rule.threshold_value}
        elif rule.alert_type == "ingestion_failure":
            failed = db.query(IngestionRun).filter(IngestionRun.workspace_id == workspace_id, IngestionRun.status == "failed").count()
            if failed > 0:
                triggered = True
                msg = f"Detected {failed} failed ingestion run(s)."
                evidence = {"failed_runs": failed}
        elif rule.alert_type == "quality_failure":
            latest_q = db.query(QualityRun).filter(QualityRun.organization_id == auth.organization.id).order_by(QualityRun.created_at.desc()).first()
            if latest_q and latest_q.failed_count > 0:
                triggered = True
                msg = f"Latest quality run reported {latest_q.failed_count} failing rule(s)."
                evidence = {"failed_rules": latest_q.failed_count}

        if triggered:
            ev = AlertEvent(
                organization_id=auth.organization.id,
                workspace_id=workspace_id,
                rule_id=rule.id,
                severity=rule.severity,
                resource_name=rule.target_key,
                message=msg,
                evidence_json=json.dumps(evidence),
                status="open",
            )
            db.add(ev)
            created_events.append(ev)

    db.commit()
    for ev in created_events:
        db.refresh(ev)
    return [
        AlertEventOut(
            id=e.id,
            workspace_id=e.workspace_id,
            rule_id=e.rule_id,
            severity=e.severity,
            resource_name=e.resource_name,
            message=e.message,
            evidence=json.loads(e.evidence_json),
            status=e.status,
            resolved_at=e.resolved_at,
            created_at=e.created_at,
        )
        for e in created_events
    ]


@router.get("/alerts", response_model=list[AlertEventOut])
def list_alerts(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("monitoring:read")),
    db: Session = Depends(get_db),
) -> list[AlertEventOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    events = (
        db.query(AlertEvent)
        .filter(AlertEvent.workspace_id == workspace_id, AlertEvent.organization_id == auth.organization.id)
        .order_by(AlertEvent.created_at.desc())
        .all()
    )
    return [
        AlertEventOut(
            id=e.id,
            workspace_id=e.workspace_id,
            rule_id=e.rule_id,
            severity=e.severity,
            resource_name=e.resource_name,
            message=e.message,
            evidence=json.loads(e.evidence_json),
            status=e.status,
            resolved_at=e.resolved_at,
            created_at=e.created_at,
        )
        for e in events
    ]


@router.post("/alerts/{alert_id}/action", response_model=AlertEventOut)
def update_alert_status(
    alert_id: str,
    payload: AlertActionRequest,
    auth: CurrentAuth = Depends(require_permission("monitoring:read")),
    db: Session = Depends(get_db),
) -> AlertEventOut:
    ev = db.query(AlertEvent).filter(AlertEvent.id == alert_id, AlertEvent.organization_id == auth.organization.id).first()
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")
    ev.status = payload.action
    if payload.action == "resolved":
        ev.resolved_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(ev)
    return AlertEventOut(
        id=ev.id,
        workspace_id=ev.workspace_id,
        rule_id=ev.rule_id,
        severity=ev.severity,
        resource_name=ev.resource_name,
        message=ev.message,
        evidence=json.loads(ev.evidence_json),
        status=ev.status,
        resolved_at=ev.resolved_at,
        created_at=ev.created_at,
    )


@router.get("/reports", response_model=list[ReportOut])
def list_reports(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("reports:read")),
    db: Session = Depends(get_db),
) -> list[ReportOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    reps = (
        db.query(GeneratedReport)
        .filter(GeneratedReport.workspace_id == workspace_id, GeneratedReport.organization_id == auth.organization.id)
        .order_by(GeneratedReport.created_at.desc())
        .all()
    )
    return [
        ReportOut(
            id=r.id,
            workspace_id=r.workspace_id,
            title=r.title,
            format=r.format,
            data_freshness_at=r.data_freshness_at,
            row_count=r.row_count,
            created_at=r.created_at,
        )
        for r in reps
    ]


@router.post("/reports", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def create_report(
    payload: ReportCreate,
    auth: CurrentAuth = Depends(require_permission("reports:export")),
    db: Session = Depends(get_db),
) -> ReportOut:
    _verify_ws(db, auth.organization.id, payload.workspace_id)
    dash = build_analytics_dashboard(db, auth.organization.id, payload.workspace_id)
    rep = GeneratedReport(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        title=payload.title.strip(),
        format=payload.format,
        data_freshness_at=dash["data_freshness_at"],
        row_count=dash["record_count"],
        created_by=auth.user.id,
    )
    db.add(rep)
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        user_id=auth.user.id,
        action="report.generate",
        resource_type="report",
        resource_id=rep.id,
        details={"format": payload.format},
    )
    db.commit()
    db.refresh(rep)
    return ReportOut(
        id=rep.id,
        workspace_id=rep.workspace_id,
        title=rep.title,
        format=rep.format,
        data_freshness_at=rep.data_freshness_at,
        row_count=rep.row_count,
        created_at=rep.created_at,
    )


@router.get("/reports/{report_id}/download")
def download_report(
    report_id: str,
    auth: CurrentAuth = Depends(require_permission("reports:read")),
    db: Session = Depends(get_db),
):
    rep = db.query(GeneratedReport).filter(GeneratedReport.id == report_id, GeneratedReport.organization_id == auth.organization.id).first()
    if not rep:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")
    drill = get_drilldown_rows(db, auth.organization.id, rep.workspace_id, limit=5000, offset=0)
    rows = drill["rows"]
    headers = list(rows[0].keys()) if rows else ["notice"]

    if rep.format == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=headers)
        writer.writeheader()
        if rows:
            writer.writerows(rows)
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={rep.title.replace(' ', '_')}.csv"},
        )

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Report"
    ws.append(headers)
    for r in rows:
        ws.append([r.get(h) for h in headers])
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return StreamingResponse(
        out,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={rep.title.replace(' ', '_')}.xlsx"},
    )


@router.get("/governance/catalog")
def get_governance_catalog(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("governance:read")),
    db: Session = Depends(get_db),
) -> dict:
    _verify_ws(db, auth.organization.id, workspace_id)
    bronze = db.query(Dataset).filter(Dataset.workspace_id == workspace_id, Dataset.organization_id == auth.organization.id).all()
    curated = db.query(CuratedDataset).filter(CuratedDataset.workspace_id == workspace_id, CuratedDataset.organization_id == auth.organization.id).all()
    gov_map = {
        g.dataset_id: g
        for g in db.query(GovernanceEntry).filter(GovernanceEntry.workspace_id == workspace_id, GovernanceEntry.organization_id == auth.organization.id).all()
    }
    glossary = ensure_default_metrics(db, auth.organization.id, workspace_id)

    catalog_items = []
    for ds in bronze:
        g = gov_map.get(ds.id)
        catalog_items.append(
            {
                "id": ds.id,
                "name": ds.name,
                "layer": "bronze",
                "row_count": ds.row_count,
                "column_count": ds.column_count,
                "owner_name": g.owner_name if g else "Unassigned",
                "sensitivity": g.sensitivity if g else "internal",
                "certification_status": g.certification_status if g else "uncertified",
                "retention_days": g.retention_days if g else 365,
                "description": g.description if g else "",
            }
        )

    lineage = [
        {
            "curated_id": c.id,
            "curated_name": c.name,
            "layer": c.layer,
            "granularity": "dataset-level",
            "lineage": json.loads(c.lineage_json),
        }
        for c in curated
    ]

    return {
        "catalog": catalog_items,
        "lineage": lineage,
        "glossary": [
            {
                "metric_key": m.metric_key,
                "name": m.name,
                "description": m.description,
                "formula": m.formula,
                "owner": m.owner,
                "approval_status": m.approval_status,
            }
            for m in glossary
        ],
    }


@router.put("/governance/datasets/{dataset_id}")
def update_governance_entry(
    dataset_id: str,
    payload: GovernanceUpdate,
    auth: CurrentAuth = Depends(require_permission("governance:write")),
    db: Session = Depends(get_db),
) -> dict:
    ds = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.organization_id == auth.organization.id).first()
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found")
    entry = db.query(GovernanceEntry).filter(GovernanceEntry.dataset_id == ds.id).first()
    if not entry:
        entry = GovernanceEntry(
            organization_id=auth.organization.id,
            workspace_id=ds.workspace_id,
            dataset_id=ds.id,
        )
        db.add(entry)
    entry.owner_name = payload.owner_name
    entry.sensitivity = payload.sensitivity
    entry.certification_status = payload.certification_status
    entry.retention_days = payload.retention_days
    entry.description = payload.description
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        user_id=auth.user.id,
        action="governance.certify",
        resource_type="dataset",
        resource_id=ds.id,
        details={"certification_status": entry.certification_status},
    )
    db.commit()
    return {"dataset_id": ds.id, "certification_status": entry.certification_status, "owner_name": entry.owner_name}
