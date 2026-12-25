from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import login_as


def test_campaign_window_and_practice_visit_exemption(client: TestClient):
    vol_token = login_as(client, "asha.vol@kirtipur2084.org.np", "volunteer-2084", "")
    headers = {"Authorization": f"Bearer {vol_token}"}

    # Valid window (Day -9, 10:30 AM)
    ok_resp = client.post(
        "/api/v1/visits",
        json={
            "wardId": "W3",
            "toleId": "T301",
            "houseLabel": "NG-501",
            "status": "met",
            "timestamp": "2027-04-19T10:30:00",
            "isTraining": False,
        },
        headers=headers,
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["ok"] is True
    assert ok_resp.json()["tole"]["met"] == 127  # incremented from 126

    # After-hours rejection (8:15 PM)
    after_resp = client.post(
        "/api/v1/visits",
        json={
            "wardId": "W3",
            "toleId": "T301",
            "houseLabel": "NG-502",
            "status": "met",
            "timestamp": "2027-04-19T20:15:00",
            "isTraining": False,
        },
        headers=headers,
    )
    assert after_resp.status_code == 200
    assert after_resp.json()["rejected"] is True
    assert "7:00 AM" in after_resp.json()["reason"]

    # 48h silence period rejection
    silence_resp = client.post(
        "/api/v1/visits",
        json={
            "wardId": "W3",
            "toleId": "T301",
            "houseLabel": "NG-503",
            "status": "met",
            "timestamp": "2027-04-26T11:00:00",
            "isTraining": False,
        },
        headers=headers,
    )
    assert silence_resp.json()["rejected"] is True
    assert "48-hour silence" in silence_resp.json()["reason"]

    # Pre-window rejection
    pre_resp = client.post(
        "/api/v1/visits",
        json={
            "wardId": "W3",
            "toleId": "T301",
            "houseLabel": "NG-504",
            "status": "met",
            "timestamp": "2027-04-01T10:00:00",
            "isTraining": False,
        },
        headers=headers,
    )
    assert pre_resp.json()["rejected"] is True
    assert "17-day" in pre_resp.json()["reason"]

    # [TEST] training visit bypasses window AND does not increment tole met count
    test_resp = client.post(
        "/api/v1/visits",
        json={
            "wardId": "W3",
            "toleId": "T301",
            "houseLabel": "TEST-99",
            "status": "met",
            "timestamp": "2026-12-24T21:00:00",
            "isTraining": True,
        },
        headers=headers,
    )
    assert test_resp.status_code == 200
    assert test_resp.json()["ok"] is True
    assert test_resp.json()["tole"]["met"] == 127  # unchanged


def test_offline_sync_idempotency_and_window_rejection(client: TestClient):
    vol_token = login_as(client, "asha.vol@kirtipur2084.org.np", "volunteer-2084", "")
    headers = {"Authorization": f"Bearer {vol_token}"}

    payload = {
        "queuedVisits": [
            {
                "wardId": "W3",
                "toleId": "T301",
                "houseLabel": "OFF-101",
                "status": "met",
                "timestamp": "2027-04-17T14:20:00",
                "isTraining": False,
                "clientOfflineId": "OFFLINE-UUID-001",
            },
            {
                "wardId": "W3",
                "toleId": "T302",
                "houseLabel": "OFF-102-LATE",
                "status": "met",
                "timestamp": "2027-04-18T20:15:00",
                "isTraining": False,
                "clientOfflineId": "OFFLINE-UUID-002",
            },
        ]
    }
    sync1 = client.post("/api/v1/sync", json=payload, headers=headers)
    assert sync1.status_code == 200
    data1 = sync1.json()
    assert len(data1["accepted"]) == 1
    assert len(data1["rejected"]) == 1
    t301 = next(t for t in data1["updatedToles"] if t["id"] == "T301")
    assert t301["met"] == 127

    # Re-sending same clientOfflineId must NOT double count
    sync2 = client.post(
        "/api/v1/sync",
        json={"queuedVisits": [payload["queuedVisits"][0]]},
        headers=headers,
    )
    assert sync2.status_code == 200
    t301_after = next(t for t in sync2.json()["updatedToles"] if t["id"] == "T301")
    assert t301_after["met"] == 127


def test_turf_team_size_limit_and_event_silence_block(client: TestClient):
    w3_token = login_as(client, "binita.w3@kirtipur2084.org.np", "ward3-coord-2084", "")
    headers = {"Authorization": f"Bearer {w3_token}"}

    bad_turf = client.patch(
        "/api/v1/toles/T301/turf",
        json={"turfTeamName": "Mega Group", "teamSize": 26},
        headers=headers,
    )
    assert bad_turf.status_code == 422

    ok_turf = client.patch(
        "/api/v1/toles/T301/turf",
        json={"turfTeamName": "Turf Alpha", "teamSize": 25},
        headers=headers,
    )
    assert ok_turf.status_code == 200
    assert ok_turf.json()["tole"]["teamSize"] == 25

    blocked_event = client.post(
        "/api/v1/events",
        json={
            "titleEn": "Silence Period Rally",
            "wardId": "W3",
            "toleId": "T301",
            "date": "2027-04-26",
            "time": "11:00",
            "headcount": 100,
        },
        headers=headers,
    )
    assert blocked_event.status_code == 422
    assert blocked_event.json()["code"] == "WINDOW_VIOLATION"
