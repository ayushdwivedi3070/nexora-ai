def _seed_ts_dataset(client, rows=18):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "ML Org",
            "workspace_name": "Forecasting",
            "full_name": "ML Owner",
            "email": "ml@ml-org.com",
            "password": "Password123!",
        },
    ).json()
    token = reg["access_token"]
    ws_id = reg["context"]["workspaces"][0]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    lines = ["order_date,quantity,marketing_spend,gross_revenue"]
    for i in range(rows):
        day = f"2026-01-{i + 1:02d}"
        qty = 10 + i * 2
        spend = 50 + i * 5
        rev = 100 + qty * 12 + spend * 0.5
        lines.append(f"{day},{qty},{spend},{rev}")

    insp = client.post(
        "/api/v1/uploads/inspect",
        headers=headers,
        data={"workspace_id": ws_id, "has_header": "true"},
        files={"file": ("ts_sales.csv", "\n".join(lines).encode("utf-8"), "text/csv")},
    ).json()
    run = client.post(
        f"/api/v1/uploads/{insp['upload_id']}/ingest",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "source_name": "TS Sales",
            "dataset_name": "ts_sales",
            "has_header": True,
            "mode": "new",
        },
    ).json()
    return headers, ws_id, run["dataset_id"]


def test_ml_readiness_leakage_training_and_prediction(client):
    headers, ws_id, ds_id = _seed_ts_dataset(client, rows=18)

    # Check readiness
    uc = client.get(f"/api/v1/ml/use-cases?dataset_id={ds_id}", headers=headers).json()
    uc_map = {u["use_case"]: u for u in uc}
    assert uc_map["sales_forecasting"]["ready"] is True
    assert uc_map["churn_prediction"]["ready"] is False

    # Leakage rejected (target inside features)
    leak_res = client.post(
        "/api/v1/ml/experiments/train",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "dataset_id": ds_id,
            "use_case": "sales_forecasting",
            "target_column": "gross_revenue",
            "features": ["gross_revenue", "quantity"],
            "model_name": "Leaky Model",
        },
    )
    assert leak_res.status_code == 400

    # Valid training
    train_res = client.post(
        "/api/v1/ml/experiments/train",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "dataset_id": ds_id,
            "use_case": "sales_forecasting",
            "target_column": "gross_revenue",
            "features": ["quantity", "marketing_spend"],
            "model_name": "Revenue Forecaster",
        },
    )
    assert train_res.status_code == 201
    exp = train_res.json()
    assert exp["status"] == "succeeded"
    assert "rmse" in exp["baseline_metrics"]
    assert "rmse" in exp["candidate_metrics"]

    models = client.get(f"/api/v1/ml/models?workspace_id={ws_id}", headers=headers).json()
    assert len(models) == 1
    mid = models[0]["id"]

    # Approve model
    app_res = client.post(f"/api/v1/ml/models/{mid}/approve", headers=headers)
    assert app_res.status_code == 200
    assert app_res.json()["approval_status"] == "approved"

    # Predict
    pred_res = client.post(
        f"/api/v1/ml/models/{mid}/predict",
        headers=headers,
        json={"records": [{"quantity": 50, "marketing_spend": 150}]},
    )
    assert pred_res.status_code == 200
    pred = pred_res.json()
    assert pred["is_estimate"] is True
    assert len(pred["predictions"]) == 1
