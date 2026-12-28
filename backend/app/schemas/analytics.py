from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class MetricDefinitionCreate(BaseModel):
    workspace_id: str
    metric_key: str = Field(min_length=2, max_length=80)
    name: str = Field(min_length=2, max_length=160)
    description: str
    formula: str
    required_fields: list[str]
    unit: str = "currency"
    grain: str = "order"


class MetricDefinitionOut(BaseModel):
    id: str
    workspace_id: str
    metric_key: str
    name: str
    description: str
    formula: str
    required_fields: list[str]
    unit: str
    grain: str
    owner: str
    approval_status: str
    version: int
    created_at: datetime


class ComputedMetricOut(BaseModel):
    metric_key: str
    name: str
    status: str  # available | unavailable
    value: float | None = None
    previous_value: float | None = None
    change_pct: float | None = None
    unit: str
    formula: str
    description: str
    missing_dependencies: list[str] = Field(default_factory=list)


class AnalyticsDashboardOut(BaseModel):
    dataset_id: str | None = None
    dataset_name: str | None = None
    data_freshness_at: datetime | None = None
    record_count: int = 0
    available_dimensions: dict[str, list[str]] = Field(default_factory=dict)
    kpis: list[ComputedMetricOut] = Field(default_factory=list)
    time_series: list[dict[str, Any]] = Field(default_factory=list)
    by_category: list[dict[str, Any]] = Field(default_factory=list)
    by_region: list[dict[str, Any]] = Field(default_factory=list)
    by_channel: list[dict[str, Any]] = Field(default_factory=list)
    top_products: list[dict[str, Any]] = Field(default_factory=list)
    domain_availability: dict[str, dict[str, Any]] = Field(default_factory=dict)
