import json
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.ingestion import DataSource, Dataset, UploadedFile, Dataset, IngestionRun
from app.models.platform import Workspace
from app.schemas.ingestion import (
    ConnectionTestOut,
    DataSourceCreate,
    DataSourceOut,
    DataSourceUpdate,
    IngestionRunOut,
)
from app.services.audit import record_audit_event
from app.services.connectors import (
    test_mysql_connection,
    test_postgresql_connection,
    test_rest_api_connection,
)
from app.services.secrets import decrypt_credentials, encrypt_credentials, sanitize_config

router = APIRouter(prefix="/data-sources", tags=["data-sources"])


def _verify_workspace(db: Session, organization_id: str, workspace_id: str) -> Workspace:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == workspace_id, Workspace.organization_id == organization_id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    return ws


def _to_out(db: Session, ds: DataSource) -> DataSourceOut:
    ds_count = db.query(func.count(Dataset.id)).filter(Dataset.data_source_id == ds.id).scalar() or 0
    config = json.loads(ds.config_json) if ds.config_json else {}
    return DataSourceOut(
        id=ds.id,
        organization_id=ds.organization_id,
        workspace_id=ds.workspace_id,
        name=ds.name,
        source_type=ds.source_type,
        status=ds.status,
        config=sanitize_config(config),
        has_credentials=bool(ds.encrypted_credentials),
        last_tested_at=ds.last_tested_at,
        last_test_status=ds.last_test_status,
        last_test_error=ds.last_test_error,
        last_sync_at=ds.last_sync_at,
        last_sync_status=ds.last_sync_status,
        last_successful_sync_at=ds.last_successful_sync_at,
        dataset_count=ds_count,
        created_at=ds.created_at,
        updated_at=ds.updated_at,
    )


@router.get("", response_model=list[DataSourceOut])
def list_data_sources(
    workspace_id: str | None = Query(default=None),
    q: str | None = Query(default=None),
    auth: CurrentAuth = Depends(require_permission("data_sources:read")),
    db: Session = Depends(get_db),
) -> list[DataSourceOut]:
    query = db.query(DataSource).filter(DataSource.organization_id == auth.organization.id)
    if workspace_id:
        query = query.filter(DataSource.workspace_id == workspace_id)
    if q:
        query = query.filter(DataSource.name.ilike(f"%{q.strip()}%"))
    items = query.order_by(DataSource.created_at.desc()).all()
    return [_to_out(db, item) for item in items]


@router.post("", response_model=DataSourceOut, status_code=status.HTTP_201_CREATED)
def create_data_source(
    payload: DataSourceCreate,
    auth: CurrentAuth = Depends(require_permission("data_sources:write")),
    db: Session = Depends(get_db),
) -> DataSourceOut:
    _verify_workspace(db, auth.organization.id, payload.workspace_id)
    safe_cfg = sanitize_config(payload.config)
    ds = DataSource(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        name=payload.name.strip(),
        source_type=payload.source_type.value,
        status="active",
        config_json=json.dumps(safe_cfg),
        encrypted_credentials=encrypt_credentials(payload.credentials),
        created_by=auth.user.id,
    )
    db.add(ds)
    db.flush()
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        user_id=auth.user.id,
        action="data_source.create",
        resource_type="data_source",
        resource_id=ds.id,
        details={"source_type": ds.source_type},
    )
    db.commit()
    db.refresh(ds)
    return _to_out(db, ds)


@router.get("/{source_id}", response_model=DataSourceOut)
def get_data_source(
    source_id: str,
    auth: CurrentAuth = Depends(require_permission("data_sources:read")),
    db: Session = Depends(get_db),
) -> DataSourceOut:
    ds = (
        db.query(DataSource)
        .filter(DataSource.id == source_id, DataSource.organization_id == auth.organization.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data source not found")
    return _to_out(db, ds)


@router.patch("/{source_id}", response_model=DataSourceOut)
def update_data_source(
    source_id: str,
    payload: DataSourceUpdate,
    auth: CurrentAuth = Depends(require_permission("data_sources:write")),
    db: Session = Depends(get_db),
) -> DataSourceOut:
    ds = (
        db.query(DataSource)
        .filter(DataSource.id == source_id, DataSource.organization_id == auth.organization.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data source not found")

    if payload.name is not None:
        ds.name = payload.name.strip()
    if payload.status is not None:
        ds.status = payload.status
    if payload.config is not None:
        ds.config_json = json.dumps(sanitize_config(payload.config))
    if payload.credentials is not None:
        ds.encrypted_credentials = encrypt_credentials(payload.credentials)

    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        user_id=auth.user.id,
        action="data_source.update",
        resource_type="data_source",
        resource_id=ds.id,
    )
    db.commit()
    db.refresh(ds)
    return _to_out(db, ds)


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_data_source(
    source_id: str,
    auth: CurrentAuth = Depends(require_permission("data_sources:write")),
    db: Session = Depends(get_db),
) -> None:
    ds = (
        db.query(DataSource)
        .filter(DataSource.id == source_id, DataSource.organization_id == auth.organization.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data source not found")
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        user_id=auth.user.id,
        action="data_source.delete",
        resource_type="data_source",
        resource_id=ds.id,
    )
    linked_datasets = (
        db.query(Dataset)
        .filter(Dataset.data_source_id == ds.id, Dataset.organization_id == auth.organization.id)
        .all()
    )
    for d in linked_datasets:
        db.delete(d)
    linked_files = (
        db.query(UploadedFile)
        .filter(UploadedFile.data_source_id == ds.id, UploadedFile.organization_id == auth.organization.id)
        .all()
    )
    for f in linked_files:
        db.delete(f)

    db.delete(ds)
    db.commit()


@router.post("/{source_id}/test", response_model=ConnectionTestOut)
def test_data_source(
    source_id: str,
    auth: CurrentAuth = Depends(require_permission("data_sources:write")),
    db: Session = Depends(get_db),
) -> ConnectionTestOut:
    ds = (
        db.query(DataSource)
        .filter(DataSource.id == source_id, DataSource.organization_id == auth.organization.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data source not found")

    config = json.loads(ds.config_json) if ds.config_json else {}
    creds = decrypt_credentials(ds.encrypted_credentials)

    if ds.source_type == "postgresql":
        ok, msg, objs = test_postgresql_connection(config, creds)
    elif ds.source_type == "mysql":
        ok, msg, objs = test_mysql_connection(config, creds)
    elif ds.source_type == "rest_api":
        ok, msg, objs = test_rest_api_connection(config, creds)
    elif ds.source_type in {"csv", "xlsx"}:
        ok, msg, objs = True, "File-based data source is valid.", []
    else:
        ok, msg, objs = False, f"Unsupported source type: {ds.source_type}", []

    ds.last_tested_at = datetime.now(timezone.utc)
    ds.last_test_status = "succeeded" if ok else "failed"
    ds.last_test_error = None if ok else msg
    db.commit()

    return ConnectionTestOut(success=ok, message=msg, discovered_objects=objs)


@router.post("/{source_id}/sync", response_model=IngestionRunOut)
def sync_data_source(
    source_id: str,
    auth: CurrentAuth = Depends(require_permission("data_sources:write")),
    db: Session = Depends(get_db),
) -> IngestionRunOut:
    ds = (
        db.query(DataSource)
        .filter(DataSource.id == source_id, DataSource.organization_id == auth.organization.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data source not found")
    if ds.status == "paused":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Data source is paused")

    now = datetime.now(timezone.utc)
    run = IngestionRun(
        organization_id=auth.organization.id,
        workspace_id=ds.workspace_id,
        data_source_id=ds.id,
        status="failed",
        started_at=now,
        finished_at=now,
        duration_ms=0,
        rows_read=0,
        rows_written=0,
        rows_rejected=0,
        error_summary=(
            "File-based sources are synced via file upload; remote DB/REST table sync requires object selection."
        ),
        triggered_by=auth.user.id,
    )
    ds.last_sync_at = now
    ds.last_sync_status = "failed"
    db.add(run)
    db.commit()
    db.refresh(run)

    return IngestionRunOut(
        id=run.id,
        organization_id=run.organization_id,
        workspace_id=run.workspace_id,
        data_source_id=run.data_source_id,
        dataset_id=run.dataset_id,
        status=run.status,
        started_at=run.started_at,
        finished_at=run.finished_at,
        duration_ms=run.duration_ms,
        rows_read=run.rows_read,
        rows_written=run.rows_written,
        rows_rejected=run.rows_rejected,
        error_summary=run.error_summary,
        rejected_samples=[],
        created_at=run.created_at,
    )
