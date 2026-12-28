import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.ingestion import BronzeRow, DataSource, Dataset, IngestionRun, UploadedFile
from app.models.platform import Workspace
from app.schemas.ingestion import ColumnSchemaOut, IngestionRunOut, UploadIngestRequest, UploadInspectOut
from app.services.audit import record_audit_event
from app.services.file_parser import (
    MAX_UPLOAD_BYTES,
    PREVIEW_LIMIT,
    parse_csv_file,
    parse_xlsx_file,
)

router = APIRouter(prefix="/uploads", tags=["uploads"])

STORAGE_ROOT = Path(__file__).resolve().parents[3] / "storage" / "uploads"
ALLOWED_EXTENSIONS = {".csv": "csv", ".xlsx": "xlsx"}


@router.post("/inspect", response_model=UploadInspectOut, status_code=status.HTTP_201_CREATED)
async def inspect_upload(
    workspace_id: str = Form(...),
    sheet_name: str | None = Form(default=None),
    has_header: bool = Form(default=True),
    file: UploadFile = File(...),
    auth: CurrentAuth = Depends(require_permission("data_sources:write")),
    db: Session = Depends(get_db),
) -> UploadInspectOut:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == workspace_id, Workspace.organization_id == auth.organization.id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    original_name = Path(file.filename or "upload").name
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Only .csv and .xlsx files are accepted.",
        )

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File exceeds maximum size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )

    org_dir = STORAGE_ROOT / auth.organization.id
    org_dir.mkdir(parents=True, exist_ok=True)
    sha256 = hashlib.sha256(content).hexdigest()

    upload_record = UploadedFile(
        organization_id=auth.organization.id,
        workspace_id=workspace_id,
        original_filename=original_name[:255],
        stored_path="",
        mime_type=file.content_type,
        file_size_bytes=len(content),
        sha256_hash=sha256,
        created_by=auth.user.id,
    )
    db.add(upload_record)
    db.flush()

    safe_path = org_dir / f"{upload_record.id}{ext}"
    safe_path.write_bytes(content)
    upload_record.stored_path = str(safe_path)

    try:
        if ext == ".csv":
            parsed = parse_csv_file(safe_path, has_header=has_header)
        else:
            parsed = parse_xlsx_file(safe_path, sheet_name=sheet_name, has_header=has_header)
    except Exception as exc:
        safe_path.unlink(missing_ok=True)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid file: {exc}")

    upload_record.sheet_names_json = json.dumps(parsed["sheets"]) if parsed["sheets"] else None
    upload_record.detected_delimiter = parsed["detected_delimiter"]
    db.commit()

    return UploadInspectOut(
        upload_id=upload_record.id,
        original_filename=upload_record.original_filename,
        source_type=ALLOWED_EXTENSIONS[ext],
        file_size_bytes=upload_record.file_size_bytes,
        sheets=parsed["sheets"],
        selected_sheet=parsed["selected_sheet"],
        detected_delimiter=parsed["detected_delimiter"],
        row_count_estimate=len(parsed["records"]),
        column_count=len(parsed["headers"]),
        inferred_schema=[ColumnSchemaOut(**col) for col in parsed["schema"]],
        preview_rows=parsed["records"][:PREVIEW_LIMIT],
        warnings=parsed["warnings"],
    )


@router.get("/{upload_id}/preview", response_model=UploadInspectOut)
def repreview_upload(
    upload_id: str,
    sheet_name: str | None = Query(default=None),
    has_header: bool = Query(default=True),
    auth: CurrentAuth = Depends(require_permission("data_sources:read")),
    db: Session = Depends(get_db),
) -> UploadInspectOut:
    upload_record = (
        db.query(UploadedFile)
        .filter(UploadedFile.id == upload_id, UploadedFile.organization_id == auth.organization.id)
        .first()
    )
    if not upload_record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Upload not found")

    path = Path(upload_record.stored_path)
    if not path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Staged file no longer exists")

    ext = path.suffix.lower()
    parsed = (
        parse_csv_file(path, has_header=has_header)
        if ext == ".csv"
        else parse_xlsx_file(path, sheet_name=sheet_name, has_header=has_header)
    )
    return UploadInspectOut(
        upload_id=upload_record.id,
        original_filename=upload_record.original_filename,
        source_type=ALLOWED_EXTENSIONS[ext],
        file_size_bytes=upload_record.file_size_bytes,
        sheets=parsed["sheets"],
        selected_sheet=parsed["selected_sheet"],
        detected_delimiter=parsed["detected_delimiter"],
        row_count_estimate=len(parsed["records"]),
        column_count=len(parsed["headers"]),
        inferred_schema=[ColumnSchemaOut(**col) for col in parsed["schema"]],
        preview_rows=parsed["records"][:PREVIEW_LIMIT],
        warnings=parsed["warnings"],
    )


@router.post("/{upload_id}/ingest", response_model=IngestionRunOut, status_code=status.HTTP_201_CREATED)
def ingest_upload(
    upload_id: str,
    payload: UploadIngestRequest,
    auth: CurrentAuth = Depends(require_permission("data_sources:write")),
    db: Session = Depends(get_db),
) -> IngestionRunOut:
    upload_record = (
        db.query(UploadedFile)
        .filter(UploadedFile.id == upload_id, UploadedFile.organization_id == auth.organization.id)
        .first()
    )
    if not upload_record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Upload not found")

    path = Path(upload_record.stored_path)
    if not path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Staged file missing")

    started = time.perf_counter()
    started_at = datetime.now(timezone.utc)
    ext = path.suffix.lower()
    source_type = ALLOWED_EXTENSIONS[ext]

    parsed = (
        parse_csv_file(path, has_header=payload.has_header)
        if ext == ".csv"
        else parse_xlsx_file(path, sheet_name=payload.sheet_name, has_header=payload.has_header)
    )

    ds = DataSource(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        name=payload.source_name.strip(),
        source_type=source_type,
        status="active",
        config_json=json.dumps(
            {
                "original_filename": upload_record.original_filename,
                "sheet_name": parsed["selected_sheet"],
                "has_header": payload.has_header,
            }
        ),
        created_by=auth.user.id,
    )
    db.add(ds)
    db.flush()
    upload_record.data_source_id = ds.id

    dataset = Dataset(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        data_source_id=ds.id,
        name=payload.dataset_name.strip(),
        row_count=len(parsed["records"]),
        column_count=len(parsed["headers"]),
        schema_json=json.dumps(parsed["schema"]),
        last_ingested_at=started_at,
    )
    db.add(dataset)
    db.flush()

    run = IngestionRun(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        data_source_id=ds.id,
        dataset_id=dataset.id,
        status="running",
        started_at=started_at,
        rows_read=len(parsed["records"]),
        rows_written=0,
        rows_rejected=0,
        triggered_by=auth.user.id,
    )
    db.add(run)
    db.flush()

    bronze_batch = [
        BronzeRow(
            organization_id=auth.organization.id,
            dataset_id=dataset.id,
            ingestion_run_id=run.id,
            row_index=idx,
            data_json=json.dumps(record, default=str),
        )
        for idx, record in enumerate(parsed["records"])
    ]
    db.bulk_save_objects(bronze_batch)

    finished_at = datetime.now(timezone.utc)
    duration_ms = int((time.perf_counter() - started) * 1000)
    run.status = "succeeded"
    run.finished_at = finished_at
    run.duration_ms = duration_ms
    run.rows_written = len(bronze_batch)

    ds.last_sync_at = finished_at
    ds.last_sync_status = "succeeded"
    ds.last_successful_sync_at = finished_at

    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        user_id=auth.user.id,
        action="ingestion.upload_complete",
        resource_type="dataset",
        resource_id=dataset.id,
        details={"rows_written": run.rows_written, "source_type": source_type},
    )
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
