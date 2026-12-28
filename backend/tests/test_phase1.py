def test_health_and_request_id(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"
    assert res.headers.get("X-Request-ID", "").startswith("req_")


def test_register_login_me_and_logout_revocation(client):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Acme Retail",
            "workspace_name": "E-Commerce Ops",
            "full_name": "Jane Owner",
            "email": "jane@acme-retail.com",
            "password": "StrongPassword123!",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    token = data["access_token"]
    assert data["context"]["role"] == "Owner"
    assert "admin:manage" in data["context"]["permissions"]

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["organization"]["name"] == "Acme Retail"

    out = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert out.status_code == 204

    me_after = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_after.status_code == 401
    assert me_after.json()["error"]["code"] == "UNAUTHORIZED"


def test_rbac_and_tenant_isolation(client):
    # Register Org A Owner
    reg_a = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Org Alpha",
            "full_name": "Alice Owner",
            "email": "alice@alpha-corp.com",
            "password": "Password123!",
        },
    ).json()
    token_a = reg_a["access_token"]

    # Invite an Analyst in Org Alpha
    inv = client.post(
        "/api/v1/admin/users",
        headers={"Authorization": f"Bearer {token_a}"},
        json={
            "email": "bob@alpha-corp.com",
            "full_name": "Bob Analyst",
            "password": "Password123!",
            "role": "Analyst",
        },
    )
    assert inv.status_code == 201

    # Login as Analyst
    login_bob = client.post(
        "/api/v1/auth/login",
        json={"email": "bob@alpha-corp.com", "password": "Password123!"},
    ).json()
    bob_token = login_bob["access_token"]

    # Analyst cannot access admin endpoint or create workspaces
    assert (
        client.get("/api/v1/admin/users", headers={"Authorization": f"Bearer {bob_token}"}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/workspaces",
            headers={"Authorization": f"Bearer {bob_token}"},
            json={"name": "Unauthorized WS"},
        ).status_code
        == 403
    )

    # Register Org Beta Owner and ensure Org Alpha workspaces are not visible
    reg_b = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Org Beta",
            "workspace_name": "Beta Retail",
            "full_name": "Carl Beta",
            "email": "carl@beta-corp.com",
            "password": "Password123!",
        },
    ).json()
    ws_b = client.get("/api/v1/workspaces", headers={"Authorization": f"Bearer {reg_b['access_token']}"}).json()
    assert len(ws_b) == 1
    assert ws_b[0]["name"] == "Beta Retail"
