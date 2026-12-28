import json
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.decisions import BusinessScenario, Investigation, Recommendation
from app.models.platform import Workspace
from app.schemas.decisions import (
    InvestigationCreate,
    InvestigationOut,
    InvestigationUpdate,
    RecommendationCreate,
    RecommendationDecision,
    RecommendationOut,
    RecommendationStatusUpdate,
    ScenarioCreate,
    ScenarioOut,
)
from app.services.audit import record_audit_event
from app.services.decision_engine import run_investigation_analysis, simulate_business_scenario

router = APIRouter(tags=["decision-intelligence"])


def _verify_ws(db: Session, org_id: str, workspace_id: str) -> Workspace:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == workspace_id, Workspace.organization_id == org_id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    return ws


def _inv_to_out(i: Investigation) -> InvestigationOut:
    return InvestigationOut(
        id=i.id,
        workspace_id=i.workspace_id,
        title=i.title,
        business_question=i.business_question,
        metric_key=i.metric_key,
        date_from=i.date_from,
        date_to=i.date_to,
        compare_from=i.compare_from,
        compare_to=i.compare_to,
        observed_change=json.loads(i.observed_change_json),
        contributing_segments=json.loads(i.contributing_segments_json),
        statistical_summary=json.loads(i.statistical_summary_json),
        limitations_text=i.limitations_text,
        confidence_label=i.confidence_label,
        analyst_notes=i.analyst_notes,
        status=i.status,
        created_at=i.created_at,
    )


@router.get("/investigations", response_model=list[InvestigationOut])
def list_investigations(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("investigations:read")),
    db: Session = Depends(get_db),
) -> list[InvestigationOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    items = (
        db.query(Investigation)
        .filter(Investigation.workspace_id == workspace_id, Investigation.organization_id == auth.organization.id)
        .order_by(Investigation.created_at.desc())
        .all()
    )
    return [_inv_to_out(i) for i in items]


@router.post("/investigations", response_model=InvestigationOut, status_code=status.HTTP_201_CREATED)
def create_investigation(
    payload: InvestigationCreate,
    auth: CurrentAuth = Depends(require_permission("investigations:write")),
    db: Session = Depends(get_db),
) -> InvestigationOut:
    _verify_ws(db, auth.organization.id, payload.workspace_id)
    analysis = run_investigation_analysis(
        db,
        auth.organization.id,
        payload.workspace_id,
        metric_key=payload.metric_key,
        date_from=payload.date_from,
        date_to=payload.date_to,
        compare_from=payload.compare_from,
        compare_to=payload.compare_to,
    )
    inv = Investigation(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        title=payload.title.strip(),
        business_question=payload.business_question.strip(),
        metric_key=payload.metric_key,
        date_from=payload.date_from,
        date_to=payload.date_to,
        compare_from=payload.compare_from,
        compare_to=payload.compare_to,
        observed_change_json=json.dumps(analysis["observed_change"]),
        contributing_segments_json=json.dumps(analysis["contributing_segments"]),
        statistical_summary_json=json.dumps(analysis["statistical_summary"]),
        limitations_text=analysis["limitations_text"],
        confidence_label=analysis["confidence_label"],
        analyst_notes=payload.analyst_notes,
        status="open",
        created_by=auth.user.id,
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return _inv_to_out(inv)


@router.patch("/investigations/{inv_id}", response_model=InvestigationOut)
def update_investigation(
    inv_id: str,
    payload: InvestigationUpdate,
    auth: CurrentAuth = Depends(require_permission("investigations:write")),
    db: Session = Depends(get_db),
) -> InvestigationOut:
    inv = (
        db.query(Investigation)
        .filter(Investigation.id == inv_id, Investigation.organization_id == auth.organization.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investigation not found")
    if payload.analyst_notes is not None:
        inv.analyst_notes = payload.analyst_notes
    if payload.confidence_label is not None:
        inv.confidence_label = payload.confidence_label
    if payload.status is not None:
        inv.status = payload.status
    db.commit()
    db.refresh(inv)
    return _inv_to_out(inv)


@router.get("/recommendations", response_model=list[RecommendationOut])
def list_recommendations(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("recommendations:read")),
    db: Session = Depends(get_db),
) -> list[RecommendationOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    items = (
        db.query(Recommendation)
        .filter(Recommendation.workspace_id == workspace_id, Recommendation.organization_id == auth.organization.id)
        .order_by(Recommendation.created_at.desc())
        .all()
    )
    return [
        RecommendationOut(
            id=r.id,
            workspace_id=r.workspace_id,
            investigation_id=r.investigation_id,
            title=r.title,
            description=r.description,
            business_area=r.business_area,
            priority=r.priority,
            expected_impact_text=r.expected_impact_text,
            assumptions_text=r.assumptions_text,
            confidence_label=r.confidence_label,
            owner_name=r.owner_name,
            due_date=r.due_date,
            approval_status=r.approval_status,
            execution_status=r.execution_status,
            approved_by=r.approved_by,
            approved_at=r.approved_at,
            decision_notes=r.decision_notes,
            created_at=r.created_at,
        )
        for r in items
    ]


@router.post("/recommendations", response_model=RecommendationOut, status_code=status.HTTP_201_CREATED)
def create_recommendation(
    payload: RecommendationCreate,
    auth: CurrentAuth = Depends(require_permission("recommendations:write")),
    db: Session = Depends(get_db),
) -> RecommendationOut:
    _verify_ws(db, auth.organization.id, payload.workspace_id)
    rec = Recommendation(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        investigation_id=payload.investigation_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        business_area=payload.business_area,
        priority=payload.priority,
        expected_impact_text=payload.expected_impact_text,
        assumptions_text=payload.assumptions_text,
        confidence_label=payload.confidence_label,
        owner_name=payload.owner_name,
        due_date=payload.due_date,
        approval_status="suggested",
        execution_status="pending",
        created_by=auth.user.id,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return RecommendationOut(
        id=rec.id,
        workspace_id=rec.workspace_id,
        investigation_id=rec.investigation_id,
        title=rec.title,
        description=rec.description,
        business_area=rec.business_area,
        priority=rec.priority,
        expected_impact_text=rec.expected_impact_text,
        assumptions_text=rec.assumptions_text,
        confidence_label=rec.confidence_label,
        owner_name=rec.owner_name,
        due_date=rec.due_date,
        approval_status=rec.approval_status,
        execution_status=rec.execution_status,
        approved_by=rec.approved_by,
        approved_at=rec.approved_at,
        decision_notes=rec.decision_notes,
        created_at=rec.created_at,
    )


@router.post("/recommendations/{rec_id}/decision", response_model=RecommendationOut)
def decide_recommendation(
    rec_id: str,
    payload: RecommendationDecision,
    auth: CurrentAuth = Depends(require_permission("recommendations:approve")),
    db: Session = Depends(get_db),
) -> RecommendationOut:
    rec = (
        db.query(Recommendation)
        .filter(Recommendation.id == rec_id, Recommendation.organization_id == auth.organization.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recommendation not found")
    rec.approval_status = payload.decision
    rec.approved_by = auth.user.id
    rec.approved_at = datetime.now(timezone.utc)
    rec.decision_notes = payload.decision_notes
    if payload.decision == "approved" and rec.execution_status == "pending":
        rec.execution_status = "assigned"
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=rec.workspace_id,
        user_id=auth.user.id,
        action=f"recommendation.{payload.decision}",
        resource_type="recommendation",
        resource_id=rec.id,
    )
    db.commit()
    db.refresh(rec)
    return RecommendationOut(
        id=rec.id,
        workspace_id=rec.workspace_id,
        investigation_id=rec.investigation_id,
        title=rec.title,
        description=rec.description,
        business_area=rec.business_area,
        priority=rec.priority,
        expected_impact_text=rec.expected_impact_text,
        assumptions_text=rec.assumptions_text,
        confidence_label=rec.confidence_label,
        owner_name=rec.owner_name,
        due_date=rec.due_date,
        approval_status=rec.approval_status,
        execution_status=rec.execution_status,
        approved_by=rec.approved_by,
        approved_at=rec.approved_at,
        decision_notes=rec.decision_notes,
        created_at=rec.created_at,
    )


@router.patch("/recommendations/{rec_id}/status", response_model=RecommendationOut)
def update_recommendation_status(
    rec_id: str,
    payload: RecommendationStatusUpdate,
    auth: CurrentAuth = Depends(require_permission("recommendations:write")),
    db: Session = Depends(get_db),
) -> RecommendationOut:
    rec = (
        db.query(Recommendation)
        .filter(Recommendation.id == rec_id, Recommendation.organization_id == auth.organization.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recommendation not found")
    rec.execution_status = payload.execution_status
    if payload.owner_name is not None:
        rec.owner_name = payload.owner_name
    db.commit()
    db.refresh(rec)
    return RecommendationOut(
        id=rec.id,
        workspace_id=rec.workspace_id,
        investigation_id=rec.investigation_id,
        title=rec.title,
        description=rec.description,
        business_area=rec.business_area,
        priority=rec.priority,
        expected_impact_text=rec.expected_impact_text,
        assumptions_text=rec.assumptions_text,
        confidence_label=rec.confidence_label,
        owner_name=rec.owner_name,
        due_date=rec.due_date,
        approval_status=rec.approval_status,
        execution_status=rec.execution_status,
        approved_by=rec.approved_by,
        approved_at=rec.approved_at,
        decision_notes=rec.decision_notes,
        created_at=rec.created_at,
    )


@router.get("/scenarios", response_model=list[ScenarioOut])
def list_scenarios(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("simulations:read")),
    db: Session = Depends(get_db),
) -> list[ScenarioOut]:
    _verify_ws(db, auth.organization.id, workspace_id)
    items = (
        db.query(BusinessScenario)
        .filter(BusinessScenario.workspace_id == workspace_id, BusinessScenario.organization_id == auth.organization.id)
        .order_by(BusinessScenario.created_at.desc())
        .all()
    )
    return [
        ScenarioOut(
            id=s.id,
            workspace_id=s.workspace_id,
            name=s.name,
            method_label=s.method_label,
            inputs=json.loads(s.inputs_json),
            baseline=json.loads(s.baseline_json),
            projected=json.loads(s.projected_json),
            assumptions_text=s.assumptions_text,
            created_at=s.created_at,
        )
        for s in items
    ]


@router.post("/scenarios", response_model=ScenarioOut, status_code=status.HTTP_201_CREATED)
def create_scenario(
    payload: ScenarioCreate,
    auth: CurrentAuth = Depends(require_permission("simulations:write")),
    db: Session = Depends(get_db),
) -> ScenarioOut:
    _verify_ws(db, auth.organization.id, payload.workspace_id)
    sim = simulate_business_scenario(
        db,
        auth.organization.id,
        payload.workspace_id,
        price_change_pct=payload.price_change_pct,
        discount_change_pct=payload.discount_change_pct,
        volume_change_pct=payload.volume_change_pct,
        cost_change_pct=payload.cost_change_pct,
    )
    inputs = {
        "price_change_pct": payload.price_change_pct,
        "discount_change_pct": payload.discount_change_pct,
        "volume_change_pct": payload.volume_change_pct,
        "cost_change_pct": payload.cost_change_pct,
    }
    scen = BusinessScenario(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        name=payload.name.strip(),
        method_label="assumption_calculator",
        inputs_json=json.dumps(inputs),
        baseline_json=json.dumps(sim["baseline"]),
        projected_json=json.dumps(sim["projected"]),
        assumptions_text=payload.assumptions_text,
        created_by=auth.user.id,
    )
    db.add(scen)
    db.commit()
    db.refresh(scen)
    return ScenarioOut(
        id=scen.id,
        workspace_id=scen.workspace_id,
        name=scen.name,
        method_label=scen.method_label,
        inputs=inputs,
        baseline=sim["baseline"],
        projected=sim["projected"],
        assumptions_text=scen.assumptions_text,
        created_at=scen.created_at,
    )
