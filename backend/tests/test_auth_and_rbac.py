from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import login_as


def test_health_endpoint(client: TestClient):
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_2fa_enforcement_and_logout_revocation(client: TestClient):
    # Admin requires 2FA
    bad_2fa = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@kirtipur2084.org.np",
            "password": "demo-admin-2084",
            "otpCode": "",
        },
    )
    assert bad_2fa.status_code == 401
    assert bad_2fa.json()["code"] == "2FA_REQUIRED"

    token = login_as(client, "admin@kirtipur2084.org.np", "demo-admin-2084", "208401")
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["user"]["roleId"] == "campaign_manager"

    # Logout revokes token
    out = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert out.status_code == 200
    after = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert after.status_code == 401


def test_system_admin_blocked_from_voters_and_ward_scoping(client: TestClient):
    sys_token = login_as(client, "sysadmin@kirtipur2084.org.np", "sysadmin-2084", "")
    # system_admin must get 403 on /voters
    resp_voters = client.get("/api/v1/voters", headers={"Authorization": f"Bearer {sys_token}"})
    assert resp_voters.status_code == 403

    # bootstrap for system_admin omits voters
    boot = client.get(
        "/api/v1/campaign/bootstrap",
        headers={"Authorization": f"Bearer {sys_token}"},
    )
    assert boot.status_code == 200
    assert boot.json()["voters"] == []

    # ward_coordinator (W3) is strictly scoped to W3 even if asking for W1
    w3_token = login_as(client, "binita.w3@kirtipur2084.org.np", "ward3-coord-2084", "")
    w3_voters = client.get(
        "/api/v1/voters?wardId=W1",
        headers={"Authorization": f"Bearer {w3_token}"},
    )
    assert w3_voters.status_code == 200
    voters = w3_voters.json()["voters"]
    assert len(voters) > 0
    assert all(v["wardId"] == "W3" for v in voters)

    # ward_coordinator cannot mutate a tole in W1
    forbidden_tole = client.patch(
        "/api/v1/toles/T101/rating",
        json={"rating": "strong"},
        headers={"Authorization": f"Bearer {w3_token}"},
    )
    assert forbidden_tole.status_code == 403


def test_platform_console_disabled_by_default(client: TestClient):
    # Platform operator login blocked when PLATFORM_CONSOLE_ENABLED=false
    resp = client.post(
        "/api/v1/auth/login",
        json={
            "email": "operator@nirvachanops.np",
            "password": "platform-admin-2084",
            "otpCode": "208401",
        },
    )
    assert resp.status_code == 403

    admin_token = login_as(client, "admin@kirtipur2084.org.np", "demo-admin-2084", "208401")
    plat = client.get(
        "/api/v1/platform/bootstrap",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert plat.status_code == 403
