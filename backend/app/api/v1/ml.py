import json
from pathlib import Path
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.ingestion import BronzeRow, DataSource, Dataset
from app.models.ml import MlExperiment, MlModelVersion, MlPredictionLog
from app.models.platform import Workspace
from app.schemas.ingestion import ColumnSchemaOut, DatasetOut
from app.schemas.ml import (
    MlExperimentOut,
    MlModelVersionOut,
    PredictRequest,
    PredictResponseOut,
    TrainExperimentRequest,
    UseCaseReadinessOut,
)
from app.services.audit import record_audit_event
from app.services.ml_engine import (
    MODEL_STORAGE_ROOT,
    evaluate_use_case_readiness,
    run_model_inference,
    train_and_evaluate,
)

router = APIRouter(prefix="/ml", tags=["ai-ml"])


def _load_df(db: Session, org_id: str, dataset_id: str) -> tuple[Dataset, pd.DataFrame]:
    ds = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.organization_id == org_id).first()
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found")
    rows = (
        db.query(BronzeRow)
        .filter(BronzeRow.dataset_id == ds.id, BronzeRow.organization_id == org_id)
        .order_by(BronzeRow.row_index.asc())
        .all()
    )
    records = [json.loads(r.data_json) for r in rows]
    return ds, pd.DataFrame(records)


@router.get("/datasets", response_model=list[DatasetOut])
def list_ml_datasets(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("ml:read")),
    db: Session = Depends(get_db),
) -> list[DatasetOut]:
    items = (
        db.query(Dataset)
        .join(DataSource, DataSource.id == Dataset.data_source_id)
        .filter(
            Dataset.organization_id == auth.organization.id,
            Dataset.workspace_id == workspace_id,
            DataSource.status == "active",
        )
        .order_by(Dataset.created_at.desc())
        .all()
    )
    out: list[DatasetOut] = []
    for ds in items:
        raw_schema = json.loads(ds.schema_json) if ds.schema_json else []
        out.append(
            DatasetOut(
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
        )
    return out


@router.get("/use-cases", response_model=list[UseCaseReadinessOut])
def check_use_cases(
    dataset_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("ml:read")),
    db: Session = Depends(get_db),
) -> list[UseCaseReadinessOut]:
    _, df = _load_df(db, auth.organization.id, dataset_id)
    readiness = evaluate_use_case_readiness(df)
    return [UseCaseReadinessOut(**r) for r in readiness]


@router.post("/experiments/train", response_model=MlExperimentOut, status_code=status.HTTP_201_CREATED)
def train_experiment(
    payload: TrainExperimentRequest,
    auth: CurrentAuth = Depends(require_permission("ml:train")),
    db: Session = Depends(get_db),
) -> MlExperimentOut:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == payload.workspace_id, Workspace.organization_id == auth.organization.id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    ds, df = _load_df(db, auth.organization.id, payload.dataset_id)
    readiness_list = evaluate_use_case_readiness(df)
    uc_readiness = next((r for r in readiness_list if r["use_case"] == payload.use_case), {"ready": False})

    exp = MlExperiment(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        dataset_id=ds.id,
        use_case=payload.use_case,
        problem_type=uc_readiness.get("problem_type", "regression"),
        target_column=payload.target_column,
        features_json=json.dumps(payload.features),
        status="running",
        readiness_json=json.dumps(uc_readiness),
        created_by=auth.user.id,
    )
    db.add(exp)
    db.flush()

    artifact_path = MODEL_STORAGE_ROOT / auth.organization.id / f"{exp.id}.pkl"
    try:
        res = train_and_evaluate(
            df=df,
            use_case=payload.use_case,
            target_column=payload.target_column,
            features=payload.features,
            artifact_path=artifact_path,
        )
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    if res.get("backtest_points"):
        uc_readiness["backtest_points"] = res["backtest_points"]
    if res.get("split_summary"):
        uc_readiness["split_summary"] = res["split_summary"]
    exp.readiness_json = json.dumps(uc_readiness)

    exp.status = "succeeded"
    exp.problem_type = res["problem_type"]
    exp.baseline_metrics_json = json.dumps(res["baseline_metrics"])
    exp.candidate_metrics_json = json.dumps(res["candidate_metrics"])
    exp.feature_importance_json = json.dumps(res["feature_importance"])
    exp.limitations_text = res["limitations_text"]

    existing_count = (
        db.query(MlModelVersion)
        .filter(MlModelVersion.workspace_id == payload.workspace_id, MlModelVersion.use_case == payload.use_case)
        .count()
    )
    model_ver = MlModelVersion(
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        experiment_id=exp.id,
        name=payload.model_name.strip(),
        version=existing_count + 1,
        use_case=payload.use_case,
        problem_type=res["problem_type"],
        algorithm=res["algorithm"],
        target_column=payload.target_column,
        features_json=json.dumps(res["features"]),
        metrics_json=json.dumps(res["candidate_metrics"]),
        artifact_path=str(artifact_path),
        approval_status="candidate",
        model_card_json=json.dumps(
            {
                "dataset_id": ds.id,
                "dataset_name": ds.name,
                "baseline_comparison": res["baseline_metrics"],
                "limitations": res["limitations_text"],
            }
        ),
        created_by=auth.user.id,
    )
    db.add(model_ver)
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=payload.workspace_id,
        user_id=auth.user.id,
        action="ml.train",
        resource_type="ml_experiment",
        resource_id=exp.id,
        details={"use_case": payload.use_case, "algorithm": res["algorithm"]},
    )
    db.commit()
    db.refresh(exp)

    return MlExperimentOut(
        id=exp.id,
        dataset_id=exp.dataset_id,
        use_case=exp.use_case,
        problem_type=exp.problem_type,
        target_column=exp.target_column,
        features=payload.features,
        status=exp.status,
        readiness=uc_readiness,
        baseline_metrics=res["baseline_metrics"],
        candidate_metrics=res["candidate_metrics"],
        feature_importance=res["feature_importance"],
        limitations_text=exp.limitations_text,
        created_at=exp.created_at,
    )


@router.get("/experiments", response_model=list[MlExperimentOut])
def list_experiments(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("ml:read")),
    db: Session = Depends(get_db),
) -> list[MlExperimentOut]:
    items = (
        db.query(MlExperiment)
        .filter(MlExperiment.workspace_id == workspace_id, MlExperiment.organization_id == auth.organization.id)
        .order_by(MlExperiment.created_at.desc())
        .all()
    )
    return [
        MlExperimentOut(
            id=e.id,
            dataset_id=e.dataset_id,
            use_case=e.use_case,
            problem_type=e.problem_type,
            target_column=e.target_column,
            features=json.loads(e.features_json),
            status=e.status,
            readiness=json.loads(e.readiness_json),
            baseline_metrics=json.loads(e.baseline_metrics_json),
            candidate_metrics=json.loads(e.candidate_metrics_json),
            feature_importance=json.loads(e.feature_importance_json),
            limitations_text=e.limitations_text,
            created_at=e.created_at,
        )
        for e in items
    ]


@router.get("/models", response_model=list[MlModelVersionOut])
def list_models(
    workspace_id: str = Query(...),
    auth: CurrentAuth = Depends(require_permission("ml:read")),
    db: Session = Depends(get_db),
) -> list[MlModelVersionOut]:
    items = (
        db.query(MlModelVersion)
        .filter(MlModelVersion.workspace_id == workspace_id, MlModelVersion.organization_id == auth.organization.id)
        .order_by(MlModelVersion.created_at.desc())
        .all()
    )
    return [
        MlModelVersionOut(
            id=m.id,
            experiment_id=m.experiment_id,
            name=m.name,
            version=m.version,
            use_case=m.use_case,
            problem_type=m.problem_type,
            algorithm=m.algorithm,
            target_column=m.target_column,
            features=json.loads(m.features_json),
            metrics=json.loads(m.metrics_json),
            approval_status=m.approval_status,
            model_card=json.loads(m.model_card_json),
            created_at=m.created_at,
        )
        for m in items
    ]


@router.post("/models/{model_id}/approve", response_model=MlModelVersionOut)
def approve_model(
    model_id: str,
    auth: CurrentAuth = Depends(require_permission("ml:train")),
    db: Session = Depends(get_db),
) -> MlModelVersionOut:
    m = (
        db.query(MlModelVersion)
        .filter(MlModelVersion.id == model_id, MlModelVersion.organization_id == auth.organization.id)
        .first()
    )
    if not m:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Model version not found")
    m.approval_status = "approved"
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=m.workspace_id,
        user_id=auth.user.id,
        action="ml.model_approve",
        resource_type="ml_model_version",
        resource_id=m.id,
    )
    db.commit()
    db.refresh(m)
    return MlModelVersionOut(
        id=m.id,
        experiment_id=m.experiment_id,
        name=m.name,
        version=m.version,
        use_case=m.use_case,
        problem_type=m.problem_type,
        algorithm=m.algorithm,
        target_column=m.target_column,
        features=json.loads(m.features_json),
        metrics=json.loads(m.metrics_json),
        approval_status=m.approval_status,
        model_card=json.loads(m.model_card_json),
        created_at=m.created_at,
    )


@router.post("/models/{model_id}/predict", response_model=PredictResponseOut)
def predict_with_model(
    model_id: str,
    payload: PredictRequest,
    auth: CurrentAuth = Depends(require_permission("ml:read")),
    db: Session = Depends(get_db),
) -> PredictResponseOut:
    m = (
        db.query(MlModelVersion)
        .filter(MlModelVersion.id == model_id, MlModelVersion.organization_id == auth.organization.id)
        .first()
    )
    if not m:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Model version not found")

    res = run_model_inference(Path(m.artifact_path), payload.records)
    db.add(
        MlPredictionLog(
            organization_id=auth.organization.id,
            workspace_id=m.workspace_id,
            model_version_id=m.id,
            input_summary_json=json.dumps({"record_count": len(payload.records)}),
            prediction_json=json.dumps(res["predictions"]),
            is_estimate=True,
            created_by=auth.user.id,
        )
    )
    db.commit()
    return PredictResponseOut(
        model_id=m.id,
        model_name=m.name,
        version=m.version,
        is_estimate=True,
        predictions=res["predictions"],
        uncertainty_note=res["uncertainty_note"],
    )
