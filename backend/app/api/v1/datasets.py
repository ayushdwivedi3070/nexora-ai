import json
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.ingestion import BronzeRow, DataSource, Dataset, IngestionRun
from app.schemas.ingestion import ColumnSchemaOut, DatasetOut, DatasetPreviewOut, IngestionRunOut

router = APIRouter(tags=["datasets-and-runs"])


def _dataset_to_out(ds: Dataset) -> DatasetOut:
    raw_schema = json.loads(ds.schema_json) if ds.schema_json else []
    return DatasetOut(
        id=ds.id,
        organization_id=ds.organization_id,
        workspace_id=ds.workspace_id,
        data_source_id=ds.data_source_id,
        name=ds.name,
        row_count=ds.row_count,
        column_count=ds.column_count,
        schema=[ColumnSchemaOut(**c) for c in raw_schema],
        last_ingested_at=ds.last_ingested_at,
        created_at=ds.created_at,
    )


@router.get("/datasets", response_model=list[DatasetOut])
def list_datasets(
    workspace_id: str | None = Query(default=None),
    data_source_id: str | None = Query(default=None),
    auth: CurrentAuth = Depends(require_permission("data_sources:read")),
    db: Session = Depends(get_db),
) -> list[DatasetOut]:
    query = (
        db.query(Dataset)
        .join(DataSource, DataSource.id == Dataset.data_source_id)
        .filter(Dataset.organization_id == auth.organization.id, DataSource.status == "active")
    )
    if workspace_id:
        query = query.filter(Dataset.workspace_id == workspace_id)
    if data_source_id:
        query = query.filter(Dataset.data_source_id == data_source_id)
    items = query.order_by(Dataset.created_at.desc()).all()
    return [_dataset_to_out(item) for item in items]


@router.get("/datasets/{dataset_id}/preview", response_model=DatasetPreviewOut)
def preview_dataset(
    dataset_id: str,
    limit: int = Query(default=25, ge=1, le=100),
    auth: CurrentAuth = Depends(require_permission("data_sources:read")),
    db: Session = Depends(get_db),
) -> DatasetPreviewOut:
    ds = (
        db.query(Dataset)
        .filter(Dataset.id == dataset_id, Dataset.organization_id == auth.organization.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found")

    rows = (
        db.query(BronzeRow)
        .filter(BronzeRow.dataset_id == ds.id, BronzeRow.organization_id == auth.organization.id)
        .order_by(BronzeRow.row_index.asc())
        .limit(limit)
        .all()
    )
    return DatasetPreviewOut(
        dataset=_dataset_to_out(ds),
        rows=[json.loads(r.data_json) for r in rows],
    )


@router.get("/ingestion-runs", response_model=list[IngestionRunOut])
def list_ingestion_runs(
    workspace_id: str | None = Query(default=None),
    data_source_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    auth: CurrentAuth = Depends(require_permission("data_sources:read")),
    db: Session = Depends(get_db),
) -> list[IngestionRunOut]:
    query = db.query(IngestionRun).filter(IngestionRun.organization_id == auth.organization.id)
    if workspace_id:
        query = query.filter(IngestionRun.workspace_id == workspace_id)
    if data_source_id:
        query = query.filter(IngestionRun.data_source_id == data_source_id)
    runs = query.order_by(IngestionRun.created_at.desc()).limit(limit).all()
    return [
        IngestionRunOut(
            id=r.id,
            organization_id=r.organization_id,
            workspace_id=r.workspace_id,
            data_source_id=r.data_source_id,
            dataset_id=r.dataset_id,
            status=r.status,
            started_at=r.started_at,
            finished_at=r.finished_at,
            duration_ms=r.duration_ms,
            rows_read=r.rows_read,
            rows_written=r.rows_written,
            rows_rejected=r.rows_rejected,
            error_summary=r.error_summary,
            rejected_samples=json.loads(r.rejected_samples_json) if r.rejected_samples_json else [],
            created_at=r.created_at,
        )
        for r in runs
    ]
