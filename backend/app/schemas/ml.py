from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class UseCaseReadinessOut(BaseModel):
    use_case: str
    label: str
    problem_type: str
    ready: bool
    missing_requirements: list[str] = Field(default_factory=list)
    recommended_target: str | None = None
    recommended_features: list[str] = Field(default_factory=list)


class TrainExperimentRequest(BaseModel):
    workspace_id: str
    dataset_id: str
    use_case: str = Field(
        pattern="^(sales_forecasting|demand_forecasting|customer_segmentation|anomaly_detection)$"
    )
    target_column: str | None = None
    features: list[str] = Field(default_factory=list)
    model_name: str = Field(default="Baseline + Candidate", min_length=2, max_length=160)


class MlExperimentOut(BaseModel):
    id: str
    dataset_id: str
    use_case: str
    problem_type: str
    target_column: str | None
    features: list[str]
    status: str
    readiness: dict[str, Any]
    baseline_metrics: dict[str, Any]
    candidate_metrics: dict[str, Any]
    feature_importance: list[dict[str, Any]]
    limitations_text: str
    created_at: datetime


class MlModelVersionOut(BaseModel):
    id: str
    experiment_id: str
    name: str
    version: int
    use_case: str
    problem_type: str
    algorithm: str
    target_column: str | None
    features: list[str]
    metrics: dict[str, Any]
    approval_status: str
    model_card: dict[str, Any]
    created_at: datetime


class PredictRequest(BaseModel):
    records: list[dict[str, Any]] = Field(min_length=1, max_length=100)


class PredictResponseOut(BaseModel):
    model_id: str
    model_name: str
    version: int
    is_estimate: bool = True
    predictions: list[dict[str, Any]]
    uncertainty_note: str
