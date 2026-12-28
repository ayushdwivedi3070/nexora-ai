import io
import openpyxl


def _register_org(client, org_name: str, email: str):
    res = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": org_name,
            "workspace_name": "Retail Ops",
            "full_name": "Owner User",
            "email": email,
            "password": "Password123!",
        },
    )
    assert res.status_code == 201
    data = res.json()
    return data["access_token"], data["context"]["workspaces"][0]["id"]


def test_csv_upload_inspect_ingest_and_preview(client):
    token, ws_id = _register_org(client, "Retail One", "owner1@retail-one.com")
    headers = {"Authorization": f"Bearer {token}"}

    csv_content = b"order_id,order_date,amount,is_returned\n101,2026-01-05,129.50,false\n102,2026-01-06,49.00,true\n"
    inspect_res = client.post(
        "/api/v1/uploads/inspect",
        headers=headers,
        data={"workspace_id": ws_id, "has_header": "true"},
        files={"file": ("orders.csv", csv_content, "text/csv")},
    )
    assert inspect_res.status_code == 201
    insp = inspect_res.json()
    assert insp["row_count_estimate"] == 2
    assert insp["column_count"] == 4
    types = {c["name"]: c["inferred_type"] for c in insp["inferred_schema"]}
    assert types["order_id"] == "integer"
    assert types["amount"] == "float"
    assert types["order_date"] == "date"
    assert types["is_returned"] == "boolean"

    ingest_res = client.post(
        f"/api/v1/uploads/{insp['upload_id']}/ingest",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "source_name": "January Orders CSV",
            "dataset_name": "orders_jan",
            "has_header": True,
            "mode": "new",
        },
    )
    assert ingest_res.status_code == 201
    run = ingest_res.json()
    assert run["status"] == "succeeded"
    assert run["rows_read"] == 2
    assert run["rows_written"] == 2

    datasets = client.get(f"/api/v1/datasets?workspace_id={ws_id}", headers=headers).json()
    assert len(datasets) == 1
    ds_id = datasets[0]["id"]

    preview = client.get(f"/api/v1/datasets/{ds_id}/preview", headers=headers).json()
    assert len(preview["rows"]) == 2
    assert preview["rows"][0]["order_id"] == "101"


def test_xlsx_multisheet_upload_and_invalid_files(client):
    token, ws_id = _register_org(client, "Retail Two", "owner2@retail-two.com")
    headers = {"Authorization": f"Bearer {token}"}

    # Empty file rejected
    empty_res = client.post(
        "/api/v1/uploads/inspect",
        headers=headers,
        data={"workspace_id": ws_id},
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert empty_res.status_code == 400

    # Unsupported extension rejected
    bad_ext = client.post(
        "/api/v1/uploads/inspect",
        headers=headers,
        data={"workspace_id": ws_id},
        files={"file": ("script.exe", b"MZ", "application/octet-stream")},
    )
    assert bad_ext.status_code == 400

    # Multi-sheet Excel
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = "Summary"
    ws1.append(["metric", "value"])
    ws1.append(["orders", 10])
    ws2 = wb.create_sheet("Products")
    ws2.append(["sku", "price"])
    ws2.append(["SKU-1", 25.5])
    ws2.append(["SKU-2", 40.0])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    inspect_xlsx = client.post(
        "/api/v1/uploads/inspect",
        headers=headers,
        data={"workspace_id": ws_id, "sheet_name": "Products", "has_header": "true"},
        files={
            "file": (
                "catalog.xlsx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert inspect_xlsx.status_code == 201
    insp = inspect_xlsx.json()
    assert insp["sheets"] == ["Summary", "Products"]
    assert insp["selected_sheet"] == "Products"
    assert insp["row_count_estimate"] == 2


def test_credential_masking_ssrf_and_tenant_isolation(client):
    token_a, ws_a = _register_org(client, "Tenant A", "a@tenant-a.com")
    token_b, _ = _register_org(client, "Tenant B", "b@tenant-b.com")

    # Create REST API source with secret token & localhost URL (SSRF check)
    ds_res = client.post(
        "/api/v1/data-sources",
        headers={"Authorization": f"Bearer {token_a}"},
        json={
            "workspace_id": ws_a,
            "name": "Internal Metadata Probe",
            "source_type": "rest_api",
            "config": {"base_url": "http://169.254.169.254/latest/meta-data", "password": "leak"},
            "credentials": {"bearer_token": "super-secret-token"},
        },
    )
    assert ds_res.status_code == 201
    ds = ds_res.json()
    assert ds["has_credentials"] is True
    assert "password" not in ds["config"]
    assert "super-secret-token" not in str(ds)

    test_res = client.post(
        f"/api/v1/data-sources/{ds['id']}/test",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert test_res.status_code == 200
    assert test_res.json()["success"] is False
    assert "blocked" in test_res.json()["message"].lower()

    # Tenant B cannot read Tenant A's data source
    get_b = client.get(
        f"/api/v1/data-sources/{ds['id']}",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert get_b.status_code == 404
