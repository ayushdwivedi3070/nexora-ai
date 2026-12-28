from tests.test_phase4 import _setup_mapped_retail_dataset


def test_copilot_qa_grounding_and_clarification(client):
    headers, ws_id, _ = _setup_mapped_retail_dataset(client, include_net_formula=True)

    status_res = client.get("/api/v1/copilot/status", headers=headers)
    assert status_res.status_code == 200
    assert status_res.json()["mode"] == "semantic_tool_mode"

    conv = client.post(
        "/api/v1/copilot/conversations",
        headers=headers,
        json={"workspace_id": ws_id, "title": "Revenue Review"},
    ).json()
    cid = conv["id"]

    # Net revenue question grounded in real data
    m1 = client.post(
        f"/api/v1/copilot/conversations/{cid}/messages",
        headers=headers,
        json={"content": "What was net revenue?"},
    )
    assert m1.status_code == 201
    assert "370.00" in m1.json()["content"]

    # Category contribution question executes read-only SQL and returns table_rows
    m2 = client.post(
        f"/api/v1/copilot/conversations/{cid}/messages",
        headers=headers,
        json={"content": "Which category contributed most to revenue?"},
    )
    assert m2.status_code == 201
    assert "Apparel" in m2.json()["content"]
    assert m2.json()["evidence"]["sql_executed"].startswith("SELECT")

    # Ambiguous question asks for clarification
    m3 = client.post(
        f"/api/v1/copilot/conversations/{cid}/messages",
        headers=headers,
        json={"content": "Tell me something interesting"},
    )
    assert m3.status_code == 201
    assert "clarify" in m3.json()["content"].lower()


def test_copilot_sql_security_and_tenant_isolation(client):
    headers, ws_id, _ = _setup_mapped_retail_dataset(client, include_net_formula=True)

    # Disallowed write/DDL/multi-statement SQL rejected
    for bad_sql in [
        "DROP TABLE workspace_analytics",
        "SELECT * FROM workspace_analytics; DELETE FROM workspace_analytics",
        "SELECT * FROM users",
        "SELECT * FROM workspace_analytics -- comment",
    ]:
        res = client.post(
            "/api/v1/copilot/sql/validate",
            headers=headers,
            json={"workspace_id": ws_id, "sql": bad_sql},
        )
        assert res.status_code == 400

    # Valid SELECT succeeds
    ok = client.post(
        "/api/v1/copilot/sql/validate",
        headers=headers,
        json={"workspace_id": ws_id, "sql": "SELECT category, SUM(gross_revenue) AS total FROM workspace_analytics GROUP BY category"},
    )
    assert ok.status_code == 200
    assert ok.json()["row_count"] == 2
