def test_full_end_to_end_acceptance_workflow(client):
    # 1. Register Owner & Workspace
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "E2E Enterprise",
            "workspace_name": "Retail Global",
            "full_name": "E2E Owner",
            "email": "e2e@enterprise.com",
            "password": "Password123!",
        },
    ).json()
    token = reg["access_token"]
    ws_id = reg["context"]["workspaces"][0]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    # 2. Upload CSV fixture & inspect schema
    lines = ["order_id,order_date,customer_id,product_id,category,region,channel,quantity,gross_revenue,discount_amount,refund_amount,cogs"]
    for i in range(14):
        day = f"2026-01-{i + 1:02d}"
        lines.append(f"O-{i+1},{day},C-{(i%4)+1},SKU-{(i%3)+1},Apparel,East,Web,2,{120 + i*5},10,0,50")
    insp = client.post(
        "/api/v1/uploads/inspect",
        headers=headers,
        data={"workspace_id": ws_id, "has_header": "true"},
        files={"file": ("e2e_sales.csv", "\n".join(lines).encode("utf-8"), "text/csv")},
    ).json()
    assert insp["row_count_estimate"] == 14

    # 3. Ingest into Bronze
    ing = client.post(
        f"/api/v1/uploads/{insp['upload_id']}/ingest",
        headers=headers,
        json={"workspace_id": ws_id, "source_name": "E2E CSV", "dataset_name": "e2e_sales", "has_header": True, "mode": "new"},
    ).json()
    ds_id = ing["dataset_id"]

    # 4. Profile & Quality
    prof = client.post(f"/api/v1/data-engineering/datasets/{ds_id}/profile", headers=headers).json()
    assert prof["row_count"] == 14
    client.post(
        f"/api/v1/data-engineering/datasets/{ds_id}/quality-rules",
        headers=headers,
        json={"name": "Order ID Not Null", "rule_type": "not_null", "column_name": "order_id"},
    )
    qrun = client.post(f"/api/v1/data-engineering/datasets/{ds_id}/quality-runs", headers=headers).json()
    assert qrun["passed_count"] == 1

    # 5. Map columns & confirm net_revenue
    m_get = client.get(f"/api/v1/data-engineering/datasets/{ds_id}/mapping", headers=headers).json()
    confirmed = [{**m, "confirmed": True} if m["canonical_field"] else m for m in m_get["mappings"]]
    client.put(
        f"/api/v1/data-engineering/datasets/{ds_id}/mapping",
        headers=headers,
        json={
            "mappings": confirmed,
            "net_revenue_formula": "gross_revenue - discount_amount - refund_amount",
            "net_revenue_confirmed": True,
        },
    )

    # 6. Execute ETL Pipeline (Bronze -> Silver)
    pipe = client.post(
        "/api/v1/data-engineering/pipelines",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "name": "E2E Silver Pipeline",
            "definition": {
                "nodes": [
                    {"id": "n1", "type": "source", "label": "Bronze", "config": {"dataset_id": ds_id}},
                    {"id": "n2", "type": "destination", "label": "Silver", "config": {"dataset_name": "silver_e2e", "layer": "silver"}},
                ],
                "edges": [{"source": "n1", "target": "n2"}],
            },
        },
    ).json()
    prun = client.post(f"/api/v1/data-engineering/pipelines/{pipe['id']}/execute", headers=headers).json()
    assert prun["status"] == "succeeded"

    # 7. Dashboard & Drilldown
    dash = client.get(f"/api/v1/analytics/dashboard?workspace_id={ws_id}", headers=headers).json()
    assert dash["record_count"] == 14

    # 8. ML Training
    exp = client.post(
        "/api/v1/ml/experiments/train",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "dataset_id": ds_id,
            "use_case": "sales_forecasting",
            "target_column": "gross_revenue",
            "features": ["quantity", "cogs"],
            "model_name": "E2E Forecaster",
        },
    ).json()
    assert exp["status"] == "succeeded"

    # 9. Copilot Q&A
    conv = client.post("/api/v1/copilot/conversations", headers=headers, json={"workspace_id": ws_id}).json()
    ans = client.post(
        f"/api/v1/copilot/conversations/{conv['id']}/messages",
        headers=headers,
        json={"content": "What was net revenue?"},
    ).json()
    assert "net revenue" in ans["content"].lower()

    # 10. Investigation, Recommendation & Scenario
    inv = client.post(
        "/api/v1/investigations",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "title": "E2E Variance",
            "business_question": "Compare week 2 vs week 1",
            "metric_key": "gross_revenue",
            "date_from": "2026-01-08",
            "date_to": "2026-01-14",
            "compare_from": "2026-01-01",
            "compare_to": "2026-01-07",
        },
    ).json()
    rec = client.post(
        "/api/v1/recommendations",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "investigation_id": inv["id"],
            "title": "Scale Apparel",
            "description": "Increase Apparel stock",
            "expected_impact_text": "+5%",
            "assumptions_text": "Stable demand",
        },
    ).json()
    app_rec = client.post(
        f"/api/v1/recommendations/{rec['id']}/decision",
        headers=headers,
        json={"decision": "approved"},
    ).json()
    assert app_rec["approval_status"] == "approved"

    scen = client.post(
        "/api/v1/scenarios",
        headers=headers,
        json={"workspace_id": ws_id, "name": "E2E +10%", "price_change_pct": 10.0},
    ).json()
    assert scen["projected"]["gross_revenue"] > scen["baseline"]["gross_revenue"]

    # 11. Monitoring & Alerts
    mon = client.get(f"/api/v1/monitoring/overview?workspace_id={ws_id}", headers=headers).json()
    assert mon["data_sources"]["total"] == 1
    client.post(
        "/api/v1/alerts/rules",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "name": "Revenue Floor",
            "alert_type": "kpi_threshold",
            "target_key": "gross_revenue",
            "threshold_value": 100000.0,
            "severity": "warning",
        },
    )
    eval_alerts = client.post(f"/api/v1/alerts/evaluate?workspace_id={ws_id}", headers=headers).json()
    assert len(eval_alerts) == 1

    # 12. Reports & Download
    rep = client.post(
        "/api/v1/reports",
        headers=headers,
        json={"workspace_id": ws_id, "title": "E2E Exec Report", "format": "csv"},
    ).json()
    dl = client.get(f"/api/v1/reports/{rep['id']}/download", headers=headers)
    assert dl.status_code == 200
    assert "order_id" in dl.text

    # 13. Governance Certification & Lineage
    cert = client.put(
        f"/api/v1/governance/datasets/{ds_id}",
        headers=headers,
        json={
            "owner_name": "Retail Data Team",
            "sensitivity": "internal",
            "certification_status": "certified",
            "retention_days": 365,
            "description": "Certified E2E dataset",
        },
    ).json()
    assert cert["certification_status"] == "certified"
    cat = client.get(f"/api/v1/governance/catalog?workspace_id={ws_id}", headers=headers).json()
    assert len(cat["lineage"]) == 1

    # 14. Audit logs recorded
    logs = client.get("/api/v1/admin/audit-logs", headers=headers).json()
    assert len(logs) >= 5
