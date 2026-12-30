from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import login_as


def test_dashboard_summary_rbac_and_ward_scoping(client: TestClient):
    # Campaign manager sees all wards, finance alerts, and pending device wipes
    mgr_token = login_as(client, "admin@kirtipur2084.org.np", "demo-admin-2084", "208401")
    mgr_resp = client.get(
        "/api/v1/dashboard/summary?timeframe=14d",
        headers={"Authorization": f"Bearer {mgr_token}", "X-Campaign-Clock": "2027-04-19T10:30:00"},
    )
    assert mgr_resp.status_code == 200
    mgr = mgr_resp.json()
    mgr_alert_ids = {a["id"] for a in mgr["alerts"]}
    assert "ALT-MISSING-RECEIPTS" in mgr_alert_ids
    assert "ALT-PENDING-WIPES" in mgr_alert_ids
    assert any(v["wardId"] != "W3" for v in mgr["topVolunteers"])
    assert any(v["wardId"] != "W3" for v in mgr["recentVisits"])

    # Ward coordinator (W3) is strictly scoped to W3 even when requesting wardId=ALL or W1
    w3_token = login_as(client, "binita.w3@kirtipur2084.org.np", "ward3-coord-2084", "")
    w3_resp = client.get(
        "/api/v1/dashboard/summary?wardId=W1",
        headers={"Authorization": f"Bearer {w3_token}", "X-Campaign-Clock": "2027-04-19T10:30:00"},
    )
    assert w3_resp.status_code == 200
    w3 = w3_resp.json()
    w3_alert_cats = {a["category"] for a in w3["alerts"]}
    assert "finance" not in w3_alert_cats
    assert "ALT-PENDING-WIPES" not in {a["id"] for a in w3["alerts"]}
    assert all(v["wardId"] == "W3" for v in w3["topVolunteers"])
    assert all(v["wardId"] == "W3" for v in w3["recentVisits"])
    assert w3["goalProgress"]["totalHouseholdsEst"] < mgr["goalProgress"]["totalHouseholdsEst"]

    # Volunteer is scoped to W3 and gets neither finance nor admin alerts
    vol_token = login_as(client, "asha.vol@kirtipur2084.org.np", "volunteer-2084", "")
    vol_resp = client.get(
        "/api/v1/dashboard/summary",
        headers={"Authorization": f"Bearer {vol_token}", "X-Campaign-Clock": "2027-04-19T10:30:00"},
    )
    assert vol_resp.status_code == 200
    vol_data = vol_resp.json()
    vol_alert_cats = {a["category"] for a in vol_data["alerts"]}
    assert "finance" not in vol_alert_cats
    assert "admin" not in vol_alert_cats
    assert "polling" not in vol_alert_cats
    assert all(v["wardId"] == "W3" for v in vol_data["recentVisits"])

    # System admin gets operational/wipe/sync alerts without voter PII or finance alerts
    sys_token = login_as(client, "sysadmin@kirtipur2084.org.np", "sysadmin-2084", "")
    sys_resp = client.get(
        "/api/v1/dashboard/summary",
        headers={"Authorization": f"Bearer {sys_token}", "X-Campaign-Clock": "2027-04-19T10:30:00"},
    )
    assert sys_resp.status_code == 200
    sys_data = sys_resp.json()
    sys_alert_ids = {a["id"] for a in sys_data["alerts"]}
    assert "ALT-PENDING-WIPES" in sys_alert_ids
    assert "ALT-MISSING-RECEIPTS" not in sys_alert_ids
    assert "ALT-CASH-VIOLATION" not in sys_alert_ids


def test_dashboard_timeframes_and_pace(client: TestClient):
    mgr_token = login_as(client, "admin@kirtipur2084.org.np", "demo-admin-2084", "208401")
    headers_active = {
        "Authorization": f"Bearer {mgr_token}",
        "X-Campaign-Clock": "2027-04-19T10:30:00",
    }

    r7 = client.get("/api/v1/dashboard/summary?timeframe=7d", headers=headers_active).json()
    assert len(r7["dailySeries"]) == 7
    assert r7["dailySeries"][0]["date"] == "2027-04-13"
    assert r7["dailySeries"][-1]["date"] == "2027-04-19"
    assert r7["goalProgress"]["daysToPolling"] == 9
    assert r7["goalProgress"]["daysToSilence"] == 7
    assert r7["goalProgress"]["silenceStartsDateAd"] == "2027-04-26"
    assert r7["goalProgress"]["requiredDailyPace"] > 0

    r14 = client.get("/api/v1/dashboard/summary?timeframe=14d", headers=headers_active).json()
    assert len(r14["dailySeries"]) == 14
    assert r14["kpis"]["visitsCount"] >= r7["kpis"]["visitsCount"]

    r30 = client.get("/api/v1/dashboard/summary?timeframe=30d", headers=headers_active).json()
    assert len(r30["dailySeries"]) == 30

    rwin = client.get("/api/v1/dashboard/summary?timeframe=window", headers=headers_active).json()
    assert rwin["dailySeries"][0]["date"] == "2027-04-11"
    assert rwin["dailySeries"][-1]["date"] == "2027-04-19"
    assert len(rwin["dailySeries"]) == 9

    # Under silence period clock
    r_sil = client.get(
        "/api/v1/dashboard/summary",
        headers={
            "Authorization": f"Bearer {mgr_token}",
            "X-Campaign-Clock": "2027-04-26T11:00:00",
        },
    ).json()
    assert r_sil["goalProgress"]["windowState"] == "SILENCE"
    assert r_sil["goalProgress"]["daysToSilence"] == 0
    assert r_sil["goalProgress"]["paceStatus"] == "silence"


def test_sync_updates_volunteer_last_sync_at(client: TestClient):
    vol_token = login_as(client, "asha.vol@kirtipur2084.org.np", "volunteer-2084", "")
    headers = {
        "Authorization": f"Bearer {vol_token}",
        "X-Campaign-Clock": "2027-04-19T14:22:00",
    }

    # Log direct visit
    v_resp = client.post(
        "/api/v1/visits",
        json={
            "wardId": "W3",
            "toleId": "T301",
            "houseLabel": "NG-601",
            "status": "met",
            "timestamp": "2027-04-19T14:20:00",
            "isTraining": False,
        },
        headers=headers,
    )
    assert v_resp.status_code == 200
    assert v_resp.json()["ok"] is True

    vols1 = client.get("/api/v1/volunteers", headers=headers).json()["volunteers"]
    vol1 = next(v for v in vols1 if v["id"] == "VOL-01")
    assert vol1["lastSync"] == "2027-04-19 14:22"

    # Sync offline queue at later time
    headers_sync = {
        "Authorization": f"Bearer {vol_token}",
        "X-Campaign-Clock": "2027-04-19T16:45:00",
    }
    s_resp = client.post(
        "/api/v1/sync",
        json={
            "queuedVisits": [
                {
                    "wardId": "W3",
                    "toleId": "T301",
                    "houseLabel": "NG-602",
                    "status": "met",
                    "timestamp": "2027-04-19T16:40:00",
                    "isTraining": False,
                    "clientOfflineId": "SYNC-TEST-LASTSYNC-1",
                }
            ]
        },
        headers=headers_sync,
    )
    assert s_resp.status_code == 200
    vols2 = client.get("/api/v1/volunteers", headers=headers_sync).json()["volunteers"]
    vol1_after = next(v for v in vols2 if v["id"] == "VOL-01")
    assert vol1_after["lastSync"] == "2027-04-19 16:45"


def test_volunteer_shift_checkin_checkout_and_hours(client: TestClient):
    vol_token = login_as(client, "asha.vol@kirtipur2084.org.np", "volunteer-2084", "")

    # Ward scope enforcement (W3 volunteer cannot check in for W1)
    bad_ward = client.post(
        "/api/v1/volunteers/shifts/check-in",
        json={"wardId": "W1", "toleId": "T101"},
        headers={
            "Authorization": f"Bearer {vol_token}",
            "X-Campaign-Clock": "2027-04-19T09:00:00",
        },
    )
    assert bad_ward.status_code == 403

    # Initial dashboard hours in W3
    before_summary = client.get(
        "/api/v1/dashboard/summary?timeframe=14d",
        headers={
            "Authorization": f"Bearer {vol_token}",
            "X-Campaign-Clock": "2027-04-19T10:30:00",
        },
    ).json()
    hours_before = before_summary["kpis"]["volunteerHours"]

    # Check in
    cin = client.post(
        "/api/v1/volunteers/shifts/check-in",
        json={"wardId": "W3", "toleId": "T301"},
        headers={
            "Authorization": f"Bearer {vol_token}",
            "X-Campaign-Clock": "2027-04-19T09:00:00",
        },
    )
    assert cin.status_code == 200
    shift_id = cin.json()["shift"]["id"]
    assert cin.json()["shift"]["endedAt"] is None

    # Duplicate check-in -> 409 SHIFT_ALREADY_ACTIVE
    dup = client.post(
        "/api/v1/volunteers/shifts/check-in",
        json={"wardId": "W3", "toleId": "T301"},
        headers={
            "Authorization": f"Bearer {vol_token}",
            "X-Campaign-Clock": "2027-04-19T09:15:00",
        },
    )
    assert dup.status_code == 409
    assert dup.json()["code"] == "SHIFT_ALREADY_ACTIVE"

    # List shifts reports activeShift
    listed = client.get(
        "/api/v1/volunteers/shifts",
        headers={"Authorization": f"Bearer {vol_token}"},
    ).json()
    assert listed["activeShift"] is not None
    assert listed["activeShift"]["id"] == shift_id

    # Check out 2 hours later
    cout = client.post(
        "/api/v1/volunteers/shifts/check-out",
        json={},
        headers={
            "Authorization": f"Bearer {vol_token}",
            "X-Campaign-Clock": "2027-04-19T11:00:00",
        },
    )
    assert cout.status_code == 200
    assert cout.json()["shift"]["durationMinutes"] == 120

    after_summary = client.get(
        "/api/v1/dashboard/summary?timeframe=14d",
        headers={
            "Authorization": f"Bearer {vol_token}",
            "X-Campaign-Clock": "2027-04-19T11:00:00",
        },
    ).json()
    assert after_summary["kpis"]["volunteerHours"] >= round(hours_before + 2.0, 1)


def test_post_results_erasure_clears_shifts(client: TestClient):
    mgr_token = login_as(client, "admin@kirtipur2084.org.np", "demo-admin-2084", "208401")
    headers = {"Authorization": f"Bearer {mgr_token}"}

    # Verify shifts exist before erasure
    pre = client.get("/api/v1/volunteers/shifts", headers=headers).json()
    assert len(pre["shifts"]) > 0

    erasure = client.post("/api/v1/admin/post-results-erasure", headers=headers)
    assert erasure.status_code == 200

    post = client.get("/api/v1/volunteers/shifts", headers=headers).json()
    assert post["shifts"] == []
