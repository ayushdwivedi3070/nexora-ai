from tests.test_phase4 import _setup_mapped_retail_dataset


def test_investigation_recommendation_approval_and_scenario(client):
    headers, ws_id, _ = _setup_mapped_retail_dataset(client, include_net_formula=True)

    # 1. Investigation variance & segment contribution
    inv = client.post(
        "/api/v1/investigations",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "title": "Feb vs Jan Revenue Drop",
            "business_question": "Why did gross revenue change in Feb vs Jan?",
            "metric_key": "gross_revenue",
            "date_from": "2026-02-01",
            "date_to": "2026-02-28",
            "compare_from": "2026-01-01",
            "compare_to": "2026-01-31",
        },
    )
    assert inv.status_code == 201
    inv_data = inv.json()
    assert inv_data["observed_change"]["baseline_total"] == 300.0
    assert inv_data["observed_change"]["current_total"] == 150.0
    assert inv_data["observed_change"]["delta"] == -150.0
    assert len(inv_data["contributing_segments"]) > 0

    # 2. Create Analyst who can suggest recommendation but NOT approve
    client.post(
        "/api/v1/admin/users",
        headers=headers,
        json={
            "email": "analyst@analytics-retail.com",
            "full_name": "Analyst User",
            "password": "Password123!",
            "role": "Analyst",
        },
    )
    analyst_token = client.post(
        "/api/v1/auth/login",
        json={"email": "analyst@analytics-retail.com", "password": "Password123!"},
    ).json()["access_token"]
    analyst_headers = {"Authorization": f"Bearer {analyst_token}"}

    rec = client.post(
        "/api/v1/recommendations",
        headers=analyst_headers,
        json={
            "workspace_id": ws_id,
            "investigation_id": inv_data["id"],
            "title": "Recover Footwear Channel",
            "description": "Review store promo cadence for Footwear.",
            "expected_impact_text": "+$100/mo estimated",
            "assumptions_text": "Assumes stable store foot traffic.",
        },
    )
    assert rec.status_code == 201
    rec_id = rec.json()["id"]

    # Analyst cannot approve
    deny = client.post(
        f"/api/v1/recommendations/{rec_id}/decision",
        headers=analyst_headers,
        json={"decision": "approved"},
    )
    assert deny.status_code == 403

    # Owner approves
    app = client.post(
        f"/api/v1/recommendations/{rec_id}/decision",
        headers=headers,
        json={"decision": "approved", "decision_notes": "Approved for Q1."},
    )
    assert app.status_code == 200
    assert app.json()["approval_status"] == "approved"
    assert app.json()["execution_status"] == "assigned"

    # 3. Scenario simulator does not mutate actual data
    scen = client.post(
        "/api/v1/scenarios",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "name": "+10% Price Test",
            "price_change_pct": 10.0,
            "volume_change_pct": 0.0,
        },
    )
    assert scen.status_code == 201
    sdata = scen.json()
    assert sdata["method_label"] == "assumption_calculator"
    assert sdata["baseline"]["gross_revenue"] == 450.0
    assert sdata["projected"]["gross_revenue"] == 495.0

    # Verify actual dashboard unchanged
    dash = client.get(f"/api/v1/analytics/dashboard?workspace_id={ws_id}", headers=headers).json()
    kpis = {k["metric_key"]: k for k in dash["kpis"]}
    assert kpis["gross_revenue"]["value"] == 450.0
