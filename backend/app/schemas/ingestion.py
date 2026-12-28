from datetime import datetime
from enum import Enum
from typing import Any
from pydantic import BaseModel, Field


class SourceType(str, Enum):
    CSV = "csv"
    XLSX = "xlsx"
    POSTGRESQL = "postgresql"
    MYSQL = "mysql"
    REST_API = "rest_api"


class ColumnSchemaOut(BaseModel):
    name: str
    inferred_type: str
    nullable: bool = True
    is_inferred: bool = True


class DataSourceCreate(BaseModel):
    workspace_id: str
    name: str = Field(min_length=2, max_length=160)
    source_type: SourceType
    config: dict[str, Any] = Field(default_factory=dict)
    credentials: dict[str, str] = Field(default_factory=dict)


class DataSourceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    status: str | None = Field(default=None, pattern="^(active|paused)$")
    config: dict[str, Any] | None = None
    credentials: dict[str, str] | None = None


class DataSourceOut(BaseModel):
    id: str
    organization_id: str
    workspace_id: str
    name: str
    source_type: str
    status: str
    config: dict[str, Any]
    has_credentials: bool
    last_tested_at: datetime | None
    last_test_status: str | None
    last_test_error: str | None
    last_sync_at: datetime | None
    last_sync_status: str | None
    last_successful_sync_at: datetime | None
    dataset_count: int = 0
    created_at: datetime
    updated_at: datetime


class ConnectionTestOut(BaseModel):
    success: bool
    message: str
    discovered_objects: list[str] = Field(default_factory=list)


class UploadInspectOut(BaseModel):
    upload_id: str
    original_filename: str
    source_type: str
    file_size_bytes: int
    sheets: list[str] = Field(default_factory=list)
    selected_sheet: str | None = None
    detected_delimiter: str | None = None
    row_count_estimate: int
    column_count: int
    inferred_schema: list[ColumnSchemaOut]
    preview_rows: list[dict[str, Any]]
    warnings: list[str] = Field(default_factory=list)


class UploadIngestRequest(BaseModel):
    workspace_id: str
    source_name: str = Field(min_length=2, max_length=160)
    dataset_name: str = Field(min_length=2, max_length=160)
    sheet_name: str | None = None
    has_header: bool = True
    mode: str = Field(default="new", pattern="^(new|append|replace)$")
    target_dataset_id: str | None = None


class DatasetOut(BaseModel):
    id: str
    organization_id: str
    workspace_id: str
    data_source_id: str | None
    name: str
    row_count: int
    column_count: int
    schema: list[ColumnSchemaOut]
    last_ingested_at: datetime | None
    created_at: datetime


class DatasetPreviewOut(BaseModel):
    dataset: DatasetOut
    rows: list[dict[str, Any]]


class IngestionRunOut(BaseModel):
    id: str
    organization_id: str
    workspace_id: str
    data_source_id: str | None
    dataset_id: str | None
    status: str
    started_at: datetime
    finished_at: datetime | None
    duration_ms: int | None
    rows_read: int
    rows_written: int
    rows_rejected: int
    error_summary: str | None
    rejected_samples: list[dict[str, Any]] = Field(default_factory=list)
    created_at: datetime
