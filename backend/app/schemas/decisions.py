from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class InvestigationCreate(BaseModel):
    workspace_id: str
    title: str = Field(min_length=2, max_length=200)
    business_question: str = Field(min_length=4, max_length=1000)
    metric_key: str = Field(default="gross_revenue")
    date_from: str
    date_to: str
    compare_from: str
    compare_to: str
    analyst_notes: str = ""


class InvestigationUpdate(BaseModel):
    analyst_notes: str | None = None
    confidence_label: str | None = Field(default=None, pattern="^(supported|possible|unresolved)$")
    status: str | None = Field(default=None, pattern="^(open|in_review|concluded)$")


class InvestigationOut(BaseModel):
    id: str
    workspace_id: str
    title: str
    business_question: str
    metric_key: str
    date_from: str
    date_to: str
    compare_from: str
    compare_to: str
    observed_change: dict[str, Any]
    contributing_segments: list[dict[str, Any]]
    statistical_summary: dict[str, Any]
    limitations_text: str
    confidence_label: str
    analyst_notes: str
    status: str
    created_at: datetime


class RecommendationCreate(BaseModel):
    workspace_id: str
    investigation_id: str | None = None
    title: str = Field(min_length=2, max_length=200)
    description: str
    business_area: str = "Sales & Revenue"
    priority: str = Field(default="medium", pattern="^(high|medium|low)$")
    expected_impact_text: str
    assumptions_text: str
    confidence_label: str = Field(default="possible", pattern="^(supported|possible|unresolved)$")
    owner_name: str = "Unassigned"
    due_date: str | None = None


class RecommendationDecision(BaseModel):
    decision: str = Field(pattern="^(approved|rejected)$")
    decision_notes: str = ""


class RecommendationStatusUpdate(BaseModel):
    execution_status: str = Field(pattern="^(pending|assigned|in_progress|completed|outcome_reviewed)$")
    owner_name: str | None = None


class RecommendationOut(BaseModel):
    id: str
    workspace_id: str
    investigation_id: str | None
    title: str
    description: str
    business_area: str
    priority: str
    expected_impact_text: str
    assumptions_text: str
    confidence_label: str
    owner_name: str
    due_date: str | None
    approval_status: str
    execution_status: str
    approved_by: str | None
    approved_at: datetime | None
    decision_notes: str | None
    created_at: datetime


class ScenarioCreate(BaseModel):
    workspace_id: str
    name: str = Field(min_length=2, max_length=160)
    price_change_pct: float = Field(default=0.0, ge=-90.0, le=500.0)
    discount_change_pct: float = Field(default=0.0, ge=-90.0, le=100.0)
    volume_change_pct: float = Field(default=0.0, ge=-90.0, le=500.0)
    cost_change_pct: float = Field(default=0.0, ge=-90.0, le=500.0)
    assumptions_text: str = "Simple assumption-based sensitivity calculation."


class ScenarioOut(BaseModel):
    id: str
    workspace_id: str
    name: str
    method_label: str
    inputs: dict[str, float]
    baseline: dict[str, Any]
    projected: dict[str, Any]
    assumptions_text: str
    created_at: datetime
