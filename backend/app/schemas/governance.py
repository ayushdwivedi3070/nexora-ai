from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class AlertRuleCreate(BaseModel):
    workspace_id: str
    name: str = Field(min_length=2, max_length=160)
    alert_type: str = Field(pattern="^(ingestion_failure|quality_failure|kpi_threshold|data_freshness)$")
    target_key: str = Field(min_length=1, max_length=120)
    threshold_value: float | None = None
    severity: str = Field(default="warning", pattern="^(critical|warning|info)$")


class AlertRuleOut(BaseModel):
    id: str
    workspace_id: str
    name: str
    alert_type: str
    target_key: str
    threshold_value: float | None
    severity: str
    is_enabled: bool
    created_at: datetime


class AlertActionRequest(BaseModel):
    action: str = Field(pattern="^(acknowledged|resolved|muted)$")


class AlertEventOut(BaseModel):
    id: str
    workspace_id: str
    rule_id: str | None
    severity: str
    resource_name: str
    message: str
    evidence: dict[str, Any]
    status: str
    resolved_at: datetime | None
    created_at: datetime


class ReportCreate(BaseModel):
    workspace_id: str
    title: str = Field(min_length=2, max_length=160)
    format: str = Field(default="csv", pattern="^(csv|xlsx)$")


class ReportOut(BaseModel):
    id: str
    workspace_id: str
    title: str
    format: str
    data_freshness_at: datetime | None
    row_count: int
    created_at: datetime


class GovernanceUpdate(BaseModel):
    owner_name: str = Field(min_length=2, max_length=120)
    sensitivity: str = Field(pattern="^(internal|confidential|public)$")
    certification_status: str = Field(pattern="^(uncertified|certified)$")
    retention_days: int = Field(ge=1, le=3650)
    description: str = ""
