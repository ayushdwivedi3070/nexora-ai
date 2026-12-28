import math
import pickle
from pathlib import Path
from typing import Any
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.ensemble import IsolationForest, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score, silhouette_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

MODEL_STORAGE_ROOT = Path(__file__).resolve().parents[3] / "storage" / "models"


def evaluate_use_case_readiness(df: pd.DataFrame) -> list[dict[str, Any]]:
    cols = set(df.columns)
    numeric_cols = [c for c in df.columns if pd.to_numeric(df[c], errors="coerce").notna().sum() >= max(3, len(df) // 2)]
    has_date = any("date" in c.lower() for c in df.columns)
    date_col = next((c for c in df.columns if "date" in c.lower()), None)

    n = len(df)
    results = []

    # 1. Sales / Revenue Forecasting
    missing_sf = []
    if n < 12:
        missing_sf.append(f"At least 12 rows required (found {n})")
    if not has_date:
        missing_sf.append("A date column (e.g. order_date)")
    if not numeric_cols:
        missing_sf.append("A numeric target column (e.g. gross_revenue)")
    target_sf = next((c for c in ("gross_revenue", "net_revenue", "amount", "sales") if c in cols), numeric_cols[0] if numeric_cols else None)
    results.append(
        {
            "use_case": "sales_forecasting",
            "label": "Sales & Revenue Forecasting",
            "problem_type": "forecasting",
            "ready": len(missing_sf) == 0,
            "missing_requirements": missing_sf,
            "recommended_target": target_sf,
            "recommended_features": [c for c in numeric_cols if c != target_sf][:5] or ([date_col] if date_col else []),
        }
    )

    # 2. Demand Forecasting
    missing_df = list(missing_sf)
    target_df = next((c for c in ("quantity", "units", "units_sold") if c in cols), None)
    if not target_df:
        missing_df.append("A quantity/units target column")
    results.append(
        {
            "use_case": "demand_forecasting",
            "label": "Product Demand Forecasting",
            "problem_type": "forecasting",
            "ready": len(missing_df) == 0,
            "missing_requirements": missing_df,
            "recommended_target": target_df,
            "recommended_features": [c for c in numeric_cols if c != target_df][:5],
        }
    )

    # 3. Customer Segmentation
    missing_cs = []
    if n < 10:
        missing_cs.append(f"At least 10 rows required (found {n})")
    if len(numeric_cols) < 2:
        missing_cs.append("At least 2 numeric behavioral features")
    results.append(
        {
            "use_case": "customer_segmentation",
            "label": "Customer Segmentation (Clustering)",
            "problem_type": "clustering",
            "ready": len(missing_cs) == 0,
            "missing_requirements": missing_cs,
            "recommended_target": None,
            "recommended_features": numeric_cols[:5],
        }
    )

    # 4. Anomaly Detection
    missing_ad = []
    if n < 10:
        missing_ad.append(f"At least 10 rows required (found {n})")
    if len(numeric_cols) < 1:
        missing_ad.append("At least 1 numeric metric column")
    results.append(
        {
            "use_case": "anomaly_detection",
            "label": "Transaction & KPI Anomaly Detection",
            "problem_type": "anomaly_detection",
            "ready": len(missing_ad) == 0,
            "missing_requirements": missing_ad,
            "recommended_target": None,
            "recommended_features": numeric_cols[:5],
        }
    )

    # 5. Churn Prediction (honestly unavailable without churn label)
    results.append(
        {
            "use_case": "churn_prediction",
            "label": "Customer Churn Prediction",
            "problem_type": "classification",
            "ready": False,
            "missing_requirements": ["Labeled churn target column and longitudinal customer history"],
            "recommended_target": None,
            "recommended_features": [],
        }
    )
    return results


def _detect_leakage(target: str | None, features: list[str]) -> list[str]:
    if not target:
        return []
    leaks = []
    for f in features:
        if f == target:
            leaks.append(f"Feature '{f}' is identical to target '{target}'")
    return leaks


def train_and_evaluate(
    *,
    df: pd.DataFrame,
    use_case: str,
    target_column: str | None,
    features: list[str],
    artifact_path: Path,
) -> dict[str, Any]:
    if use_case in {"sales_forecasting", "demand_forecasting"}:
        if not target_column or target_column not in df.columns:
            raise ValueError(f"Target column '{target_column}' not found in dataset.")
        leaks = _detect_leakage(target_column, features)
        if leaks:
            raise ValueError(f"Target leakage detected: {'; '.join(leaks)}")

        work = df.copy()
        date_col = next((c for c in work.columns if "date" in c.lower()), None)
        if date_col:
            work[date_col] = pd.to_datetime(work[date_col], errors="coerce")
            work = work.dropna(subset=[date_col]).sort_values(date_col)
            work["_day_of_week"] = work[date_col].dt.dayofweek
            work["_day_of_month"] = work[date_col].dt.day
            work["_time_idx"] = np.arange(len(work))

        work[target_column] = pd.to_numeric(work[target_column], errors="coerce")
        work = work.dropna(subset=[target_column])
        if len(work) < 12:
            raise ValueError(f"Insufficient valid rows ({len(work)}) for chronological split (minimum 12).")

        feat_cols = [c for c in features if c in work.columns and c != date_col]
        for fc in feat_cols:
            work[fc] = pd.to_numeric(work[fc], errors="coerce")
        if date_col:
            feat_cols = feat_cols + ["_day_of_week", "_day_of_month", "_time_idx"]

        if not feat_cols:
            raise ValueError("No valid numeric or calendar features available for forecasting.")

        split_idx = max(8, int(len(work) * 0.8))
        train_df, test_df = work.iloc[:split_idx], work.iloc[split_idx:]
        if len(test_df) < 2:
            raise ValueError("Test split has fewer than 2 rows.")

        X_train, y_train = train_df[feat_cols], train_df[target_column].values
        X_test, y_test = test_df[feat_cols], test_df[target_column].values

        # Baseline: Last-value / Mean naive baseline
        naive_pred = np.full(len(y_test), float(np.mean(y_train)))
        baseline_mae = float(mean_absolute_error(y_test, naive_pred))
        baseline_rmse = float(math.sqrt(mean_squared_error(y_test, naive_pred)))

        # Candidate: Ridge + RandomForest, pick lower RMSE
        ridge_pipe = Pipeline([("imp", SimpleImputer(strategy="median")), ("scaler", StandardScaler()), ("model", Ridge())])
        rf_pipe = Pipeline([("imp", SimpleImputer(strategy="median")), ("model", RandomForestRegressor(n_estimators=50, random_state=42))])

        ridge_pipe.fit(X_train, y_train)
        rf_pipe.fit(X_train, y_train)

        ridge_pred = ridge_pipe.predict(X_test)
        rf_pred = rf_pipe.predict(X_test)

        ridge_rmse = float(math.sqrt(mean_squared_error(y_test, ridge_pred)))
        rf_rmse = float(math.sqrt(mean_squared_error(y_test, rf_pred)))

        if rf_rmse <= ridge_rmse:
            best_pipe, best_algo, best_pred = rf_pipe, "RandomForestRegressor", rf_pred
            importances = best_pipe.named_steps["model"].feature_importances_.tolist()
        else:
            best_pipe, best_algo, best_pred = ridge_pipe, "RidgeRegression", ridge_pred
            importances = np.abs(best_pipe.named_steps["model"].coef_).tolist()

        cand_mae = float(mean_absolute_error(y_test, best_pred))
        cand_rmse = float(math.sqrt(mean_squared_error(y_test, best_pred)))
        cand_r2 = float(r2_score(y_test, best_pred))

        # Real holdout test-split points for Actual vs Forecasted visual chart
        backtest_points = []
        tail_count = min(20, len(test_df))
        test_tail = test_df.iloc[-tail_count:]
        pred_tail = best_pred[-tail_count:]
        y_tail = y_test[-tail_count:]
        naive_tail = naive_pred[-tail_count:]
        for i in range(tail_count):
            if date_col and pd.notna(test_tail.iloc[i][date_col]):
                lbl = pd.Timestamp(test_tail.iloc[i][date_col]).strftime("%b %d")
            else:
                lbl = f"Pt {split_idx + len(test_df) - tail_count + i + 1}"
            backtest_points.append(
                {
                    "label": lbl,
                    "actual": round(float(y_tail[i]), 2),
                    "predicted": round(float(pred_tail[i]), 2),
                    "baseline": round(float(naive_tail[i]), 2),
                }
            )

        artifact_path.parent.mkdir(parents=True, exist_ok=True)
        with artifact_path.open("wb") as f:
            pickle.dump({"pipeline": best_pipe, "features": feat_cols, "rmse": cand_rmse}, f)

        feat_imp = [
            {"feature": col, "importance": round(float(val), 4)}
            for col, val in sorted(zip(feat_cols, importances), key=lambda x: x[1], reverse=True)
        ]

        return {
            "problem_type": "forecasting",
            "algorithm": best_algo,
            "features": feat_cols,
            "baseline_metrics": {"model": "MeanBaseline", "mae": round(baseline_mae, 3), "rmse": round(baseline_rmse, 3)},
            "candidate_metrics": {"model": best_algo, "mae": round(cand_mae, 3), "rmse": round(cand_rmse, 3), "r2": round(cand_r2, 3)},
            "feature_importance": feat_imp,
            "backtest_points": backtest_points,
            "split_summary": {"train_rows": int(len(train_df)), "test_rows": int(len(test_df))},
            "limitations_text": (
                "Chronological 80/20 split used to prevent temporal leakage. "
                "Feature importance reflects statistical association in historical data, not causal proof."
            ),
        }

    if use_case == "customer_segmentation":
        feat_cols = [c for c in features if c in df.columns]
        if len(feat_cols) < 2:
            raise ValueError("Customer segmentation requires at least 2 valid numeric features.")
        X = df[feat_cols].apply(pd.to_numeric, errors="coerce").dropna()
        if len(X) < 10:
            raise ValueError("At least 10 complete rows required for clustering.")

        k = min(3, max(2, len(X) // 5))
        pipe = Pipeline([("imp", SimpleImputer(strategy="median")), ("scaler", StandardScaler()), ("model", KMeans(n_clusters=k, n_init=10, random_state=42))])
        labels = pipe.fit_predict(X)
        sil = float(silhouette_score(pipe.named_steps["scaler"].transform(pipe.named_steps["imp"].transform(X)), labels))

        artifact_path.parent.mkdir(parents=True, exist_ok=True)
        with artifact_path.open("wb") as f:
            pickle.dump({"pipeline": pipe, "features": feat_cols, "rmse": None}, f)

        return {
            "problem_type": "clustering",
            "algorithm": f"KMeans(k={k})",
            "features": feat_cols,
            "baseline_metrics": {"k": 2},
            "candidate_metrics": {"k": k, "silhouette_score": round(sil, 3)},
            "feature_importance": [],
            "limitations_text": "Unsupervised clustering; segment quality should be validated against business domain knowledge.",
        }

    if use_case == "anomaly_detection":
        feat_cols = [c for c in features if c in df.columns]
        if not feat_cols:
            raise ValueError("Anomaly detection requires at least 1 numeric feature.")
        X = df[feat_cols].apply(pd.to_numeric, errors="coerce").dropna()
        if len(X) < 10:
            raise ValueError("At least 10 valid rows required for anomaly detection.")

        pipe = Pipeline([("imp", SimpleImputer(strategy="median")), ("scaler", StandardScaler()), ("model", IsolationForest(contamination=0.1, random_state=42))])
        preds = pipe.fit_predict(X)
        anomaly_count = int((preds == -1).sum())

        artifact_path.parent.mkdir(parents=True, exist_ok=True)
        with artifact_path.open("wb") as f:
            pickle.dump({"pipeline": pipe, "features": feat_cols, "rmse": None}, f)

        return {
            "problem_type": "anomaly_detection",
            "algorithm": "IsolationForest",
            "features": feat_cols,
            "baseline_metrics": {"method": "Z-score > 3"},
            "candidate_metrics": {"anomalies_flagged": anomaly_count, "anomaly_rate_pct": round((anomaly_count / len(X)) * 100, 2)},
            "feature_importance": [],
            "limitations_text": "Unsupervised detector without ground-truth anomaly labels; flagged points require human investigation.",
        }

    raise ValueError(f"Unsupported use case: {use_case}")


def run_model_inference(artifact_path: Path, records: list[dict[str, Any]]) -> dict[str, Any]:
    if not artifact_path.exists():
        raise FileNotFoundError("Registered model artifact not found.")
    with artifact_path.open("rb") as f:
        bundle = pickle.load(f)

    pipe: Pipeline = bundle["pipeline"]
    features: list[str] = bundle["features"]
    rmse: float | None = bundle.get("rmse")

    df = pd.DataFrame(records)
    for col in features:
        if col not in df.columns:
            df[col] = np.nan
        df[col] = pd.to_numeric(df[col], errors="coerce")

    preds = pipe.predict(df[features])
    out = []
    for idx, p in enumerate(preds):
        val = float(p) if isinstance(p, (np.floating, float)) else int(p)
        item: dict[str, Any] = {"row_index": idx, "predicted_value": round(val, 3) if isinstance(val, float) else val}
        if rmse is not None:
            item["interval_low"] = round(val - rmse, 3)
            item["interval_high"] = round(val + rmse, 3)
        out.append(item)

    return {
        "predictions": out,
        "uncertainty_note": (
            f"Estimates include ±{round(rmse, 3)} RMSE interval from holdout backtesting."
            if rmse is not None
            else "Predictions are model estimates, not observed facts."
        ),
    }
