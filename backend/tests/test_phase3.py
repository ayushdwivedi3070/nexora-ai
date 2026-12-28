def _seed_dataset(client):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "ETL Org",
            "workspace_name": "Retail",
            "full_name": "DE Owner",
            "email": "de@etl-org.com",
            "password": "Password123!",
        },
    ).json()
    token = reg["access_token"]
    ws_id = reg["context"]["workspaces"][0]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    csv_bytes = (
        b"order_id,order_date,gross_sales,discount,refund,category\n"
        b"1,2026-01-01,100.0,10.0,0.0,Apparel\n"
        b"2,2026-01-02,200.0,20.0,50.0,Footwear\n"
        b"2,2026-01-02,200.0,20.0,50.0,Footwear\n"
        b",2026-01-03,50.0,0.0,0.0,Apparel\n"
    )
    insp = client.post(
        "/api/v1/uploads/inspect",
        headers=headers,
        data={"workspace_id": ws_id, "has_header": "true"},
        files={"file": ("sales.csv", csv_bytes, "text/csv")},
    ).json()
    run = client.post(
        f"/api/v1/uploads/{insp['upload_id']}/ingest",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "source_name": "Sales CSV",
            "dataset_name": "raw_sales",
            "has_header": True,
            "mode": "new",
        },
    ).json()
    return headers, ws_id, run["dataset_id"]


def test_profiling_and_quality_rules(client):
    headers, _, ds_id = _seed_dataset(client)

    prof_res = client.post(f"/api/v1/data-engineering/datasets/{ds_id}/profile", headers=headers)
    assert prof_res.status_code == 201
    prof = prof_res.json()
    assert prof["row_count"] == 4
    assert prof["duplicate_row_count"] == 1
    cols = {c["name"]: c for c in prof["columns"]}
    assert cols["order_id"]["null_count"] == 1
    assert cols["gross_sales"]["mean"] == 137.5

    # Add not_null rule on order_id
    rule_res = client.post(
        f"/api/v1/data-engineering/datasets/{ds_id}/quality-rules",
        headers=headers,
        json={
            "name": "Order ID Required",
            "rule_type": "not_null",
            "column_name": "order_id",
            "severity": "error",
        },
    )
    assert rule_res.status_code == 201

    qrun = client.post(f"/api/v1/data-engineering/datasets/{ds_id}/quality-runs", headers=headers).json()
    assert qrun["failed_count"] == 1
    assert qrun["results"][0]["failed_rows"] == 1


def test_schema_mapping_and_net_revenue_rule(client):
    headers, _, ds_id = _seed_dataset(client)

    # Initial GET suggests mappings and marks net_revenue unavailable
    m_get = client.get(f"/api/v1/data-engineering/datasets/{ds_id}/mapping", headers=headers).json()
    assert m_get["net_revenue_status"] == "unavailable"
    assert len(m_get["net_revenue_missing_inputs"]) > 0

    # Confirm mappings + approved formula -> net_revenue becomes available_derived
    confirmed_items = [
        {**item, "confirmed": True} if item["canonical_field"] else item for item in m_get["mappings"]
    ]
    m_save = client.put(
        f"/api/v1/data-engineering/datasets/{ds_id}/mapping",
        headers=headers,
        json={
            "mappings": confirmed_items,
            "net_revenue_formula": "gross_revenue - discount_amount - refund_amount",
            "net_revenue_confirmed": True,
        },
    )
    assert m_save.status_code == 200
    assert m_save.json()["net_revenue_status"] == "available_derived"


def test_etl_pipeline_cycle_rejection_and_silver_execution(client):
    headers, ws_id, ds_id = _seed_dataset(client)

    # Cyclic pipeline rejected
    bad_pipe = client.post(
        "/api/v1/data-engineering/pipelines",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "name": "Cyclic",
            "definition": {
                "nodes": [
                    {"id": "n1", "type": "source", "label": "S", "config": {"dataset_id": ds_id}},
                    {"id": "n2", "type": "clean", "label": "C", "config": {}},
                ],
                "edges": [{"source": "n1", "target": "n2"}, {"source": "n2", "target": "n1"}],
            },
        },
    )
    assert bad_pipe.status_code == 400

    # Valid pipeline: Source -> Validation (reject null order_id) -> Clean -> Calculated Field -> Silver Destination
    pipe = client.post(
        "/api/v1/data-engineering/pipelines",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "name": "Sales Bronze to Silver",
            "definition": {
                "nodes": [
                    {"id": "n1", "type": "source", "label": "Raw Sales", "config": {"dataset_id": ds_id}},
                    {
                        "id": "n2",
                        "type": "validation",
                        "label": "Require Order ID",
                        "config": {"not_null_column": "order_id"},
                    },
                    {"id": "n3", "type": "clean", "label": "Deduplicate", "config": {"drop_duplicates": True}},
                    {
                        "id": "n4",
                        "type": "calculated_field",
                        "label": "Compute Net",
                        "config": {
                            "output_column": "net_sales",
                            "expression": "gross_sales - discount - refund",
                        },
                    },
                    {
                        "id": "n5",
                        "type": "destination",
                        "label": "Silver Sales",
                        "config": {"dataset_name": "silver_sales", "layer": "silver"},
                    },
                ],
                "edges": [
                    {"source": "n1", "target": "n2"},
                    {"source": "n2", "target": "n3"},
                    {"source": "n3", "target": "n4"},
                    {"source": "n4", "target": "n5"},
                ],
            },
        },
    )
    assert pipe.status_code == 201
    pid = pipe.json()["id"]

    exec_res = client.post(f"/api/v1/data-engineering/pipelines/{pid}/execute", headers=headers)
    assert exec_res.status_code == 201
    run = exec_res.json()
    assert run["status"] == "succeeded"
    assert run["rows_rejected"] == 1

    curated = client.get(
        f"/api/v1/data-engineering/curated-datasets?workspace_id={ws_id}&layer=silver",
        headers=headers,
    ).json()
    assert len(curated) == 1
    assert curated[0]["row_count"] == 2
    assert curated[0]["lineage"]["source_dataset_ids"] == [ds_id]

    prev = client.get(
        f"/api/v1/data-engineering/curated-datasets/{curated[0]['id']}/preview",
        headers=headers,
    ).json()
    assert prev["rows"][0]["net_sales"] == 90.0
