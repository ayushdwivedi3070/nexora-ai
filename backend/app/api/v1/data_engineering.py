import json
import time
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.etl import (
    CuratedDataset,
    CuratedRow,
    DatasetProfile,
    EtlPipeline,
    PipelineRun,
    QualityRule,
    QualityRun,
    SchemaMapping,
)
from app.models.ingestion import BronzeRow, Dataset
from app.models.platform import Workspace
from app.schemas.etl import (
    ColumnProfileOut,
    CuratedDatasetOut,
    DatasetProfileOut,
    MappingItem,
    PipelineCreate,
    PipelineDefinition,
    PipelineOut,
    PipelineRunOut,
    QualityRuleCreate,
    QualityRuleOut,
    QualityRunOut,
    SchemaMappingOut,
    SchemaMappingSave,
)
from app.services.audit import record_audit_event
from app.services.etl_engine import execute_pipeline_graph, topological_sort_pipeline
from app.services.file_parser import infer_column_schema
from app.services.mapping import evaluate_net_revenue_readiness, suggest_schema_mappings
from app.services.profiling import MAX_PROFILE_ROWS, compute_dataset_profile
from app.services.quality import evaluate_quality_rules

router = APIRouter(prefix="/data-engineering", tags=["data-engineering"])


def _get_dataset_or_404(db: Session, org_id: str, dataset_id: str) -> Dataset:
    ds = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.organization_id == org_id).first()
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found")
    return ds


def _load_bronze_rows(db: Session, org_id: str, dataset_id: str, limit: int = MAX_PROFILE_ROWS) -> list[dict]:
    rows = (
        db.query(BronzeRow)
        .filter(BronzeRow.dataset_id == dataset_id, BronzeRow.organization_id == org_id)
        .order_by(BronzeRow.row_index.asc())
        .limit(limit)
        .all()
    )
    return [json.loads(r.data_json) for r in rows]


@router.post("/datasets/{dataset_id}/profile", response_model=DatasetProfileOut, status_code=status.HTTP_201_CREATED)
def generate_profile(
    dataset_id: str,
    auth: CurrentAuth = Depends(require_permission("data_engineering:write")),
    db: Session = Depends(get_db),
) -> DatasetProfileOut:
    ds = _get_dataset_or_404(db, auth.organization.id, dataset_id)
    rows = _load_bronze_rows(db, auth.organization.id, ds.id)
    schema = json.loads(ds.schema_json)
    computed = compute_dataset_profile(rows, schema, ds.row_count)

    profile = DatasetProfile(
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        dataset_id=ds.id,
        row_count=computed["row_count"],
        column_count=computed["column_count"],
        duplicate_row_count=computed["duplicate_row_count"],
        is_sampled=computed["is_sampled"],
        profile_json=json.dumps(computed["columns"]),
        source_freshness_at=ds.last_ingested_at,
    )
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return DatasetProfileOut(
        id=profile.id,
        dataset_id=profile.dataset_id,
        row_count=profile.row_count,
        column_count=profile.column_count,
        duplicate_row_count=profile.duplicate_row_count,
        is_sampled=profile.is_sampled,
        source_freshness_at=profile.source_freshness_at,
        columns=[ColumnProfileOut(**c) for c in computed["columns"]],
        created_at=profile.created_at,
    )


@router.get("/datasets/{dataset_id}/profile", response_model=DatasetProfileOut | None)
def get_latest_profile(
    dataset_id: str,
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> DatasetProfileOut | None:
    _get_dataset_or_404(db, auth.organization.id, dataset_id)
    profile = (
        db.query(DatasetProfile)
        .filter(DatasetProfile.dataset_id == dataset_id, DatasetProfile.organization_id == auth.organization.id)
        .order_by(DatasetProfile.created_at.desc())
        .first()
    )
    if not profile:
        return None
    cols = json.loads(profile.profile_json)
    return DatasetProfileOut(
        id=profile.id,
        dataset_id=profile.dataset_id,
        row_count=profile.row_count,
        column_count=profile.column_count,
        duplicate_row_count=profile.duplicate_row_count,
        is_sampled=profile.is_sampled,
        source_freshness_at=profile.source_freshness_at,
        columns=[ColumnProfileOut(**c) for c in cols],
        created_at=profile.created_at,
    )


@router.get("/datasets/{dataset_id}/quality-rules", response_model=list[QualityRuleOut])
def list_quality_rules(
    dataset_id: str,
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> list[QualityRuleOut]:
    _get_dataset_or_404(db, auth.organization.id, dataset_id)
    rules = (
        db.query(QualityRule)
        .filter(QualityRule.dataset_id == dataset_id, QualityRule.organization_id == auth.organization.id)
        .order_by(QualityRule.created_at.asc())
        .all()
    )
    return [
        QualityRuleOut(
            id=r.id,
            dataset_id=r.dataset_id,
            name=r.name,
            rule_type=r.rule_type,
            column_name=r.column_name,
            config=json.loads(r.config_json),
            severity=r.severity,
            version=r.version,
            created_at=r.created_at,
        )
        for r in rules
    ]


@router.post("/datasets/{dataset_id}/quality-rules", response_model=QualityRuleOut, status_code=status.HTTP_201_CREATED)
def create_quality_rule(
    dataset_id: str,
    payload: QualityRuleCreate,
    auth: CurrentAuth = Depends(require_permission("data_engineering:write")),
    db: Session = Depends(get_db),
) -> QualityRuleOut:
    ds = _get_dataset_or_404(db, auth.organization.id, dataset_id)
    rule = QualityRule(
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        dataset_id=ds.id,
        name=payload.name.strip(),
        rule_type=payload.rule_type,
        column_name=payload.column_name,
        config_json=json.dumps(payload.config),
        severity=payload.severity,
        created_by=auth.user.id,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return QualityRuleOut(
        id=rule.id,
        dataset_id=rule.dataset_id,
        name=rule.name,
        rule_type=rule.rule_type,
        column_name=rule.column_name,
        config=payload.config,
        severity=rule.severity,
        version=rule.version,
        created_at=rule.created_at,
    )


@router.post("/datasets/{dataset_id}/quality-runs", response_model=QualityRunOut, status_code=status.HTTP_201_CREATED)
def run_quality_checks(
    dataset_id: str,
    auth: CurrentAuth = Depends(require_permission("data_engineering:write")),
    db: Session = Depends(get_db),
) -> QualityRunOut:
    ds = _get_dataset_or_404(db, auth.organization.id, dataset_id)
    rules = (
        db.query(QualityRule)
        .filter(QualityRule.dataset_id == ds.id, QualityRule.organization_id == auth.organization.id)
        .all()
    )
    rows = _load_bronze_rows(db, auth.organization.id, ds.id)
    evaluated = evaluate_quality_rules(rules, rows)

    qrun = QualityRun(
        organization_id=auth.organization.id,
        dataset_id=ds.id,
        passed_count=evaluated["passed_count"],
        failed_count=evaluated["failed_count"],
        warning_count=evaluated["warning_count"],
        not_evaluated_count=evaluated["not_evaluated_count"],
        results_json=json.dumps(evaluated["results"]),
        triggered_by=auth.user.id,
    )
    db.add(qrun)
    db.commit()
    db.refresh(qrun)
    return QualityRunOut(
        id=qrun.id,
        dataset_id=qrun.dataset_id,
        passed_count=qrun.passed_count,
        failed_count=qrun.failed_count,
        warning_count=qrun.warning_count,
        not_evaluated_count=qrun.not_evaluated_count,
        results=evaluated["results"],
        created_at=qrun.created_at,
    )


@router.get("/datasets/{dataset_id}/quality-runs", response_model=list[QualityRunOut])
def list_quality_runs(
    dataset_id: str,
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> list[QualityRunOut]:
    _get_dataset_or_404(db, auth.organization.id, dataset_id)
    runs = (
        db.query(QualityRun)
        .filter(QualityRun.dataset_id == dataset_id, QualityRun.organization_id == auth.organization.id)
        .order_by(QualityRun.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        QualityRunOut(
            id=r.id,
            dataset_id=r.dataset_id,
            passed_count=r.passed_count,
            failed_count=r.failed_count,
            warning_count=r.warning_count,
            not_evaluated_count=r.not_evaluated_count,
            results=json.loads(r.results_json),
            created_at=r.created_at,
        )
        for r in runs
    ]


@router.get("/datasets/{dataset_id}/mapping", response_model=SchemaMappingOut)
def get_schema_mapping(
    dataset_id: str,
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> SchemaMappingOut:
    ds = _get_dataset_or_404(db, auth.organization.id, dataset_id)
    saved = (
        db.query(SchemaMapping)
        .filter(SchemaMapping.dataset_id == ds.id, SchemaMapping.organization_id == auth.organization.id)
        .order_by(SchemaMapping.version.desc())
        .first()
    )
    if saved:
        mappings = json.loads(saved.mappings_json)
        readiness = evaluate_net_revenue_readiness(
            mappings, saved.net_revenue_formula, saved.net_revenue_confirmed
        )
        return SchemaMappingOut(
            id=saved.id,
            dataset_id=ds.id,
            version=saved.version,
            mappings=[MappingItem(**m) for m in mappings],
            unmapped_required=readiness["unmapped_required"],
            net_revenue_status=readiness["net_revenue_status"],
            net_revenue_formula=readiness["net_revenue_formula"],
            net_revenue_missing_inputs=readiness["net_revenue_missing_inputs"],
            net_revenue_confirmed=saved.net_revenue_confirmed,
            created_at=saved.created_at,
        )

    schema = json.loads(ds.schema_json)
    suggestions = suggest_schema_mappings(schema)
    readiness = evaluate_net_revenue_readiness(suggestions, None, False)
    return SchemaMappingOut(
        dataset_id=ds.id,
        version=0,
        mappings=[MappingItem(**m) for m in suggestions],
        unmapped_required=readiness["unmapped_required"],
        net_revenue_status=readiness["net_revenue_status"],
        net_revenue_formula=readiness["net_revenue_formula"],
        net_revenue_missing_inputs=readiness["net_revenue_missing_inputs"],
        net_revenue_confirmed=False,
    )


@router.put("/datasets/{dataset_id}/mapping", response_model=SchemaMappingOut)
def save_schema_mapping(
    dataset_id: str,
    payload: SchemaMappingSave,
    auth: CurrentAuth = Depends(require_permission("data_engineering:write")),
    db: Session = Depends(get_db),
) -> SchemaMappingOut:
    ds = _get_dataset_or_404(db, auth.organization.id, dataset_id)
    latest = (
        db.query(SchemaMapping)
        .filter(SchemaMapping.dataset_id == ds.id, SchemaMapping.organization_id == auth.organization.id)
        .order_by(SchemaMapping.version.desc())
        .first()
    )
    next_version = (latest.version + 1) if latest else 1
    mappings_dicts = [m.model_dump() for m in payload.mappings]
    readiness = evaluate_net_revenue_readiness(
        mappings_dicts, payload.net_revenue_formula, payload.net_revenue_confirmed
    )

    saved = SchemaMapping(
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        dataset_id=ds.id,
        version=next_version,
        mappings_json=json.dumps(mappings_dicts),
        net_revenue_status=readiness["net_revenue_status"],
        net_revenue_formula=readiness["net_revenue_formula"],
        net_revenue_confirmed=payload.net_revenue_confirmed,
        created_by=auth.user.id,
    )
    db.add(saved)
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        user_id=auth.user.id,
        action="schema_mapping.save",
        resource_type="dataset",
        resource_id=ds.id,
        details={"version": next_version, "net_revenue_status": readiness["net_revenue_status"]},
    )
    db.commit()
    db.refresh(saved)
    return SchemaMappingOut(
        id=saved.id,
        dataset_id=ds.id,
        version=saved.version,
        mappings=payload.mappings,
        unmapped_required=readiness["unmapped_required"],
        net_revenue_status=readiness["net_revenue_status"],
        net_revenue_formula=readiness["net_revenue_formula"],
        net_revenue_missing_inputs=readiness["net_revenue_missing_inputs"],
        net_revenue_confirmed=saved.net_revenue_confirmed,
        created_at=saved.created_at,
    )


@router.get("/pipelines", response_model=list[PipelineOut])
def list_pipelines(
    workspace_id: str | None = Query(default=None),
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> list[PipelineOut]:
    q = db.query(EtlPipeline).filter(EtlPipeline.organization_id == auth.organization.id)
    if workspace_id:
        q = q.filter(EtlPipeline.workspace_id == workspace_id)
    items = q.order_by(EtlPipeline.updated_at.desc()).all()
    return [
        PipelineOut(
            id=p.id,
            workspace_id=p.workspace_id,
            name=p.name,
            description=p.description,
            version=p.version,
            definition=PipelineDefinition(**json.loads(p.definition_json)),
            created_at=p.created_at,
            updated_at=p.updated_at,
        )
        for p in items
    ]


@router.post("/pipelines", response_model=PipelineOut, status_code=status.HTTP_201_CREATED)
def create_pipeline(
    payload: PipelineCreate,
    auth: CurrentAuth = Depends(require_permission("data_engineering:write")),
    db: Session = Depends(get_db),
) -> PipelineOut:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == payload.workspace_id, Workspace.organization_id == auth.organization.id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    try:
        topological_sort_pipeline(
            [n.model_dump() for n in payload.definition.nodes],
            [e.model_dump() for e in payload.definition.edges],
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    p = EtlPipeline(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        name=payload.name.strip(),
        description=payload.description,
        definition_json=payload.definition.model_dump_json(),
        created_by=auth.user.id,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return PipelineOut(
        id=p.id,
        workspace_id=p.workspace_id,
        name=p.name,
        description=p.description,
        version=p.version,
        definition=payload.definition,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


@router.post("/pipelines/{pipeline_id}/preview")
def preview_pipeline(
    pipeline_id: str,
    node_id: str | None = Query(default=None),
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> dict:
    p = (
        db.query(EtlPipeline)
        .filter(EtlPipeline.id == pipeline_id, EtlPipeline.organization_id == auth.organization.id)
        .first()
    )
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pipeline not found")

    defn = json.loads(p.definition_json)
    try:
        ordered = topological_sort_pipeline(defn["nodes"], defn["edges"])
        target_id = node_id or ordered[-1]["id"]
        result = execute_pipeline_graph(
            ordered,
            defn["edges"],
            lambda ds_id: _load_bronze_rows(db, auth.organization.id, ds_id),
            preview_node_id=target_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    return {
        "node_id": target_id,
        "preview_rows": result["preview_rows"],
        "node_stats": result["node_stats"],
        "rows_rejected": result["rows_rejected"],
    }


@router.post("/pipelines/{pipeline_id}/execute", response_model=PipelineRunOut, status_code=status.HTTP_201_CREATED)
def execute_pipeline(
    pipeline_id: str,
    auth: CurrentAuth = Depends(require_permission("data_engineering:write")),
    db: Session = Depends(get_db),
) -> PipelineRunOut:
    p = (
        db.query(EtlPipeline)
        .filter(EtlPipeline.id == pipeline_id, EtlPipeline.organization_id == auth.organization.id)
        .first()
    )
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pipeline not found")

    started = time.perf_counter()
    started_at = datetime.now(timezone.utc)
    defn = json.loads(p.definition_json)

    run = PipelineRun(
        organization_id=auth.organization.id,
        workspace_id=p.workspace_id,
        pipeline_id=p.id,
        pipeline_version=p.version,
        status="running",
        started_at=started_at,
        triggered_by=auth.user.id,
    )
    db.add(run)
    db.flush()

    try:
        ordered = topological_sort_pipeline(defn["nodes"], defn["edges"])
        result = execute_pipeline_graph(
            ordered,
            defn["edges"],
            lambda ds_id: _load_bronze_rows(db, auth.organization.id, ds_id),
        )
    except Exception as exc:
        run.status = "failed"
        run.finished_at = datetime.now(timezone.utc)
        run.duration_ms = int((time.perf_counter() - started) * 1000)
        run.error_summary = str(exc)
        db.commit()
        db.refresh(run)
        return PipelineRunOut(
            id=run.id,
            pipeline_id=run.pipeline_id,
            pipeline_version=run.pipeline_version,
            status=run.status,
            started_at=run.started_at,
            finished_at=run.finished_at,
            duration_ms=run.duration_ms,
            node_stats=[],
            rows_rejected=0,
            error_summary=run.error_summary,
        )

    source_ds_ids = [
        n["config"].get("dataset_id") for n in defn["nodes"] if n["type"] == "source" and n["config"].get("dataset_id")
    ]
    for dest in result["destination_outputs"]:
        rows = dest["rows"]
        headers = list(rows[0].keys()) if rows else []
        raw_matrix = [[r.get(h) for h in headers] for r in rows[:200]]
        schema = infer_column_schema(headers, raw_matrix) if headers else []
        curated = CuratedDataset(
            organization_id=auth.organization.id,
            workspace_id=p.workspace_id,
            pipeline_id=p.id,
            pipeline_run_id=run.id,
            name=dest["name"],
            layer=dest["layer"],
            row_count=len(rows),
            column_count=len(headers),
            schema_json=json.dumps(schema),
            lineage_json=json.dumps(
                {
                    "source_dataset_ids": source_ds_ids,
                    "pipeline_id": p.id,
                    "pipeline_version": p.version,
                    "pipeline_run_id": run.id,
                }
            ),
        )
        db.add(curated)
        db.flush()
        db.bulk_save_objects(
            [
                CuratedRow(
                    organization_id=auth.organization.id,
                    curated_dataset_id=curated.id,
                    row_index=idx,
                    data_json=json.dumps(r, default=str),
                )
                for idx, r in enumerate(rows)
            ]
        )

    finished_at = datetime.now(timezone.utc)
    run.status = "succeeded"
    run.finished_at = finished_at
    run.duration_ms = int((time.perf_counter() - started) * 1000)
    run.node_stats_json = json.dumps(result["node_stats"])
    run.rows_rejected = result["rows_rejected"]
    run.rejected_samples_json = json.dumps(result["rejected_samples"])

    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=p.workspace_id,
        user_id=auth.user.id,
        action="pipeline.execute",
        resource_type="pipeline",
        resource_id=p.id,
        details={"run_id": run.id, "rows_rejected": run.rows_rejected},
    )
    db.commit()
    db.refresh(run)

    return PipelineRunOut(
        id=run.id,
        pipeline_id=run.pipeline_id,
        pipeline_version=run.pipeline_version,
        status=run.status,
        started_at=run.started_at,
        finished_at=run.finished_at,
        duration_ms=run.duration_ms,
        node_stats=result["node_stats"],
        rows_rejected=run.rows_rejected,
        rejected_samples=result["rejected_samples"],
        error_summary=run.error_summary,
    )


@router.get("/pipelines/{pipeline_id}/runs", response_model=list[PipelineRunOut])
def list_pipeline_runs(
    pipeline_id: str,
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> list[PipelineRunOut]:
    runs = (
        db.query(PipelineRun)
        .filter(PipelineRun.pipeline_id == pipeline_id, PipelineRun.organization_id == auth.organization.id)
        .order_by(PipelineRun.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        PipelineRunOut(
            id=r.id,
            pipeline_id=r.pipeline_id,
            pipeline_version=r.pipeline_version,
            status=r.status,
            started_at=r.started_at,
            finished_at=r.finished_at,
            duration_ms=r.duration_ms,
            node_stats=json.loads(r.node_stats_json),
            rows_rejected=r.rows_rejected,
            rejected_samples=json.loads(r.rejected_samples_json) if r.rejected_samples_json else [],
            error_summary=r.error_summary,
        )
        for r in runs
    ]


@router.get("/curated-datasets", response_model=list[CuratedDatasetOut])
def list_curated_datasets(
    workspace_id: str | None = Query(default=None),
    layer: str | None = Query(default=None),
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> list[CuratedDatasetOut]:
    q = db.query(CuratedDataset).filter(CuratedDataset.organization_id == auth.organization.id)
    if workspace_id:
        q = q.filter(CuratedDataset.workspace_id == workspace_id)
    if layer:
        q = q.filter(CuratedDataset.layer == layer)
    items = q.order_by(CuratedDataset.created_at.desc()).all()
    return [
        CuratedDatasetOut(
            id=c.id,
            pipeline_id=c.pipeline_id,
            pipeline_run_id=c.pipeline_run_id,
            name=c.name,
            layer=c.layer,
            row_count=c.row_count,
            column_count=c.column_count,
            columns=json.loads(c.schema_json),
            lineage=json.loads(c.lineage_json),
            created_at=c.created_at,
        )
        for c in items
    ]


@router.get("/curated-datasets/{curated_id}/preview")
def preview_curated_dataset(
    curated_id: str,
    limit: int = Query(default=25, ge=1, le=100),
    auth: CurrentAuth = Depends(require_permission("data_engineering:read")),
    db: Session = Depends(get_db),
) -> dict:
    c = (
        db.query(CuratedDataset)
        .filter(CuratedDataset.id == curated_id, CuratedDataset.organization_id == auth.organization.id)
        .first()
    )
    if not c:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Curated dataset not found")
    rows = (
        db.query(CuratedRow)
        .filter(CuratedRow.curated_dataset_id == c.id)
        .order_by(CuratedRow.row_index.asc())
        .limit(limit)
        .all()
    )
    return {
        "id": c.id,
        "name": c.name,
        "layer": c.layer,
        "columns": json.loads(c.schema_json),
        "lineage": json.loads(c.lineage_json),
        "rows": [json.loads(r.data_json) for r in rows],
    }
