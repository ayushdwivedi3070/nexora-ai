from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class ColumnProfileOut(BaseModel):
    name: str
    inferred_type: str
    null_count: int
    null_pct: float
    unique_count: int
    invalid_type_count: int
    min_value: Any = None
    max_value: Any = None
    mean: float | None = None
    median: float | None = None
    outlier_count: int = 0
    top_categories: list[dict[str, Any]] = Field(default_factory=list)
    sample_values: list[Any] = Field(default_factory=list)


class DatasetProfileOut(BaseModel):
    id: str
    dataset_id: str
    row_count: int
    column_count: int
    duplicate_row_count: int
    is_sampled: bool
    source_freshness_at: datetime | None
    columns: list[ColumnProfileOut]
    created_at: datetime


class QualityRuleCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    rule_type: str = Field(pattern="^(not_null|unique|data_type|range|allowed_values|regex|date_valid)$")
    column_name: str = Field(min_length=1, max_length=160)
    config: dict[str, Any] = Field(default_factory=dict)
    severity: str = Field(default="error", pattern="^(error|warning)$")


class QualityRuleOut(BaseModel):
    id: str
    dataset_id: str
    name: str
    rule_type: str
    column_name: str
    config: dict[str, Any]
    severity: str
    version: int
    created_at: datetime


class QualityRunOut(BaseModel):
    id: str
    dataset_id: str
    passed_count: int
    failed_count: int
    warning_count: int
    not_evaluated_count: int
    results: list[dict[str, Any]]
    created_at: datetime


class MappingItem(BaseModel):
    source_column: str
    canonical_field: str | None = None
    confirmed: bool = False
    reason: str | None = None
    ambiguous: bool = False


class SchemaMappingSave(BaseModel):
    mappings: list[MappingItem]
    net_revenue_formula: str | None = None
    net_revenue_confirmed: bool = False


class SchemaMappingOut(BaseModel):
    id: str | None = None
    dataset_id: str
    version: int = 0
    mappings: list[MappingItem]
    unmapped_required: list[str]
    net_revenue_status: str
    net_revenue_formula: str | None = None
    net_revenue_missing_inputs: list[str] = Field(default_factory=list)
    net_revenue_confirmed: bool = False
    created_at: datetime | None = None


class PipelineNode(BaseModel):
    id: str
    type: str = Field(
        pattern="^(source|select_columns|filter|clean|type_conversion|join|aggregate|calculated_field|validation|destination)$"
    )
    label: str
    config: dict[str, Any] = Field(default_factory=dict)


class PipelineEdge(BaseModel):
    source: str
    target: str


class PipelineDefinition(BaseModel):
    nodes: list[PipelineNode]
    edges: list[PipelineEdge]


class PipelineCreate(BaseModel):
    workspace_id: str
    name: str = Field(min_length=2, max_length=160)
    description: str | None = None
    definition: PipelineDefinition


class PipelineOut(BaseModel):
    id: str
    workspace_id: str
    name: str
    description: str | None
    version: int
    definition: PipelineDefinition
    created_at: datetime
    updated_at: datetime


class PipelineRunOut(BaseModel):
    id: str
    pipeline_id: str
    pipeline_version: int
    status: str
    started_at: datetime
    finished_at: datetime | None
    duration_ms: int | None
    node_stats: list[dict[str, Any]]
    rows_rejected: int
    rejected_samples: list[dict[str, Any]] = Field(default_factory=list)
    error_summary: str | None = None


class CuratedDatasetOut(BaseModel):
    id: str
    pipeline_id: str
    pipeline_run_id: str
    name: str
    layer: str
    row_count: int
    column_count: int
    columns: list[dict[str, Any]]
    lineage: dict[str, Any]
    created_at: datetime
