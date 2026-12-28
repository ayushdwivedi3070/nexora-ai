def _setup_mapped_retail_dataset(client, include_net_formula: bool = True):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Analytics Retail",
            "workspace_name": "US Storefront",
            "full_name": "Owner",
            "email": "owner@analytics-retail.com",
            "password": "Password123!",
        },
    ).json()
    token = reg["access_token"]
    ws_id = reg["context"]["workspaces"][0]["id"]
    headers = {"Authorization": f"Bearer {token}"}

    csv_bytes = (
        b"order_id,order_date,customer_id,product_id,category,region,channel,quantity,gross_revenue,discount_amount,refund_amount,cogs\n"
        b"O-1,2026-01-10,C-1,SKU-A,Apparel,East,Web,2,100.0,10.0,0.0,40.0\n"
        b"O-2,2026-01-15,C-2,SKU-B,Footwear,West,Store,1,200.0,20.0,50.0,90.0\n"
        b"O-3,2026-02-05,C-1,SKU-A,Apparel,East,Web,3,150.0,0.0,0.0,60.0\n"
    )
    insp = client.post(
        "/api/v1/uploads/inspect",
        headers=headers,
        data={"workspace_id": ws_id, "has_header": "true"},
        files={"file": ("retail.csv", csv_bytes, "text/csv")},
    ).json()
    run = client.post(
        f"/api/v1/uploads/{insp['upload_id']}/ingest",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "source_name": "Retail Orders",
            "dataset_name": "retail_orders",
            "has_header": True,
            "mode": "new",
        },
    ).json()
    ds_id = run["dataset_id"]

    m_get = client.get(f"/api/v1/data-engineering/datasets/{ds_id}/mapping", headers=headers).json()
    confirmed = [{**m, "confirmed": True} if m["canonical_field"] else m for m in m_get["mappings"]]
    client.put(
        f"/api/v1/data-engineering/datasets/{ds_id}/mapping",
        headers=headers,
        json={
            "mappings": confirmed,
            "net_revenue_formula": "gross_revenue - discount_amount - refund_amount" if include_net_formula else None,
            "net_revenue_confirmed": include_net_formula,
        },
    )
    return headers, ws_id, ds_id


def test_dashboard_kpis_filters_and_drilldown(client):
    headers, ws_id, _ = _setup_mapped_retail_dataset(client, include_net_formula=True)

    dash = client.get(f"/api/v1/analytics/dashboard?workspace_id={ws_id}", headers=headers).json()
    assert dash["record_count"] == 3
    kpis = {k["metric_key"]: k for k in dash["kpis"]}
    assert kpis["gross_revenue"]["status"] == "available"
    assert kpis["gross_revenue"]["value"] == 450.0
    assert kpis["net_revenue"]["status"] == "available"
    assert kpis["net_revenue"]["value"] == 370.0  # 450 - 30 - 50
    assert kpis["orders"]["value"] == 3.0
    assert kpis["gross_profit"]["value"] == 260.0  # 450 - 190
    assert kpis["active_customers"]["value"] == 2.0

    # Filter by region=East & compare previous period
    filtered = client.get(
        f"/api/v1/analytics/dashboard?workspace_id={ws_id}&region=East&date_from=2026-02-01&date_to=2026-02-28&compare_previous=true",
        headers=headers,
    ).json()
    assert filtered["record_count"] == 1
    fk = {k["metric_key"]: k for k in filtered["kpis"]}
    assert fk["gross_revenue"]["value"] == 150.0
    assert fk["gross_revenue"]["previous_value"] == 100.0
    assert fk["gross_revenue"]["change_pct"] == 50.0

    # Drilldown reconciles
    drill = client.get(
        f"/api/v1/analytics/drilldown?workspace_id={ws_id}&region=East",
        headers=headers,
    ).json()
    assert drill["total"] == 2


def test_unavailable_net_revenue_and_exports(client):
    headers, ws_id, _ = _setup_mapped_retail_dataset(client, include_net_formula=False)

    dash = client.get(f"/api/v1/analytics/dashboard?workspace_id={ws_id}", headers=headers).json()
    kpis = {k["metric_key"]: k for k in dash["kpis"]}
    assert kpis["net_revenue"]["status"] == "unavailable"
    assert kpis["net_revenue"]["value"] is None
    assert len(kpis["net_revenue"]["missing_dependencies"]) > 0

    csv_exp = client.get(f"/api/v1/analytics/export?workspace_id={ws_id}&format=csv", headers=headers)
    assert csv_exp.status_code == 200
    assert "order_id" in csv_exp.text

    xlsx_exp = client.get(f"/api/v1/analytics/export?workspace_id={ws_id}&format=xlsx", headers=headers)
    assert xlsx_exp.status_code == 200
    assert len(xlsx_exp.content) > 100
