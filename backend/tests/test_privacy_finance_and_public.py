from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import login_as


def test_voter_csv_import_strips_pii_and_political_columns(client: TestClient):
    admin_token = login_as(client, "admin@kirtipur2084.org.np", "demo-admin-2084", "208401")
    headers = {"Authorization": f"Bearer {admin_token}"}

    csv_text = "\n".join(
        [
            "nameEn,nameNe,voterNumber,wardId,pollingStationId,phone,citizenship,caste,party",
            "Kiran Shrestha,किरण श्रेष्ठ,04599001,W3,PS4,9841000000,27-01-75-001,Newar,Independent",
            "Maya Tamang,माया तामाङ,04599002,3,KTP-03-B,9851000000,27-01-75-002,Tamang,Other",
            "Bad Ward,,04599003,W99,PS1,9800000000,,,",
        ]
    )
    resp = client.post(
        "/api/v1/voters/import-csv",
        json={"csvText": csv_text},
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["addedCount"] == 2
    assert body["skippedRows"] == [4]
    assert body["strippedColumns"] == ["phone", "citizenship", "caste", "party"]
    for voter in body["voters"]:
        assert "phone" not in voter
        assert "party" not in voter
        assert "caste" not in voter


def test_follow_up_consent_and_erasure_wipe_queue(client: TestClient):
    w3_token = login_as(client, "binita.w3@kirtipur2084.org.np", "ward3-coord-2084", "")
    headers = {"Authorization": f"Bearer {w3_token}"}

    # Missing consent -> 422
    no_consent = client.post(
        "/api/v1/follow-ups",
        json={
            "name": "Test Resident",
            "phone": "9841000001",
            "wardId": "W3",
            "toleId": "T301",
            "topic": "Water pipe",
            "consentGiven": False,
            "consentTextNe": "",
        },
        headers=headers,
    )
    assert no_consent.status_code == 422

    # Valid consent
    ok_fu = client.post(
        "/api/v1/follow-ups",
        json={
            "name": "Test Resident",
            "phone": "9841000001",
            "wardId": "W3",
            "toleId": "T301",
            "topic": "Water pipe",
            "consentGiven": True,
            "consentTextNe": "मञ्जुरी दिन्छु।",
        },
        headers=headers,
    )
    assert ok_fu.status_code == 201
    fu_id = ok_fu.json()["followUp"]["id"]

    # Delete queues device wipe
    del_resp = client.delete(f"/api/v1/follow-ups/{fu_id}", headers=headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["deviceWipe"]["kind"] == "follow_up_erasure"


def test_volunteer_deactivation_queues_wipe_and_post_results_erasure(client: TestClient):
    admin_token = login_as(client, "admin@kirtipur2084.org.np", "demo-admin-2084", "208401")
    headers = {"Authorization": f"Bearer {admin_token}"}

    deact = client.post("/api/v1/volunteers/VOL-01/toggle-status", headers=headers)
    assert deact.status_code == 200
    assert deact.json()["volunteer"]["status"] == "deactivated"
    assert deact.json()["volunteer"]["devicePendingWipe"] is True
    assert deact.json()["deviceWipe"]["kind"] == "volunteer_token"

    # Execute 30-day post-results erasure
    erasure = client.post("/api/v1/admin/post-results-erasure", headers=headers)
    assert erasure.status_code == 200
    assert erasure.json()["deviceWipe"]["kind"] == "post_results_30d_erasure"

    # Verify personal tables empty, toles reset, but finance/issues/audit retained
    boot = client.get("/api/v1/campaign/bootstrap", headers=headers).json()
    assert boot["voters"] == []
    assert boot["visits"] == []
    assert boot["rejectedVisits"] == []
    assert boot["followUps"] == []
    assert all(tl["met"] == 0 and tl["notHome"] == 0 and tl["doNotVisit"] == 0 for tl in boot["toles"])
    assert len(boot["transactions"]) >= 8
    assert len(boot["ads"]) >= 3
    assert len(boot["issues"]) >= 6
    assert any(a["action"] == "POST_RESULTS_30D_ERASURE" for a in boot["auditLogs"])


def test_finance_cash_alert_80pct_ceiling_and_public_lookup(client: TestClient):
    fin_token = login_as(client, "finance@kirtipur2084.org.np", "finance-2084", "208401")
    headers = {"Authorization": f"Bearer {fin_token}"}

    # Cash income > 25,000 triggers cashViolationAlert
    tx_resp = client.post(
        "/api/v1/finance/transactions",
        json={
            "type": "income",
            "category": "Supporter Donation",
            "party": "Large Cash Donor",
            "method": "cash",
            "amount": 35000,
            "candidatePost": "Mayor",
            "receiptId": "RCP-999",
            "hasReceipt": True,
        },
        headers=headers,
    )
    assert tx_resp.status_code == 201
    assert tx_resp.json()["cashViolationAlert"] is True

    # Add expense pushing Mayor spend >= 80% of 450,000 (currently 145k+22.5k+118k+18.5k+28k+18.5k = 350.5k = 77.9%)
    exp_resp = client.post(
        "/api/v1/finance/transactions",
        json={
            "type": "expense",
            "category": "Publicity & Print",
            "party": "Extra Print",
            "method": "bank",
            "amount": 20000,
            "candidatePost": "Mayor",
            "receiptId": "INV-999",
            "hasReceipt": True,
        },
        headers=headers,
    )
    assert exp_resp.status_code == 201

    ledger = client.get("/api/v1/finance/ledger", headers=headers).json()
    assert ledger["summary"]["mayorLimitPct"] >= 80
    assert ledger["summary"]["over80Flags"]["Mayor"] is True
    assert len(ledger["summary"]["cashViolations"]) == 1

    csv_resp = client.get("/api/v1/finance/export.csv", headers=headers)
    assert csv_resp.status_code == 200
    assert "PaidOnlineAd" in csv_resp.text

    # Public station lookup returns max 10 neutral matches and rejects short queries
    short_lookup = client.get("/api/v1/public/station-lookup?q=a")
    assert short_lookup.status_code == 422

    lookup = client.get("/api/v1/public/station-lookup?q=Maharjan")
    assert lookup.status_code == 200
    matches = lookup.json()["matches"]
    assert 1 <= len(matches) <= 10
    assert "pollingStation" in matches[0]
    assert "code" in matches[0]["pollingStation"]

    # Public bootstrap does NOT expose donor transactions
    pub_boot = client.get("/api/v1/public/bootstrap").json()
    assert "transactions" not in pub_boot
    assert "voters" not in pub_boot
    assert pub_boot["financeSummary"]["adsCount"] >= 3


def test_reports_insights_and_geojson_import(client: TestClient):
    admin_token = login_as(client, "admin@kirtipur2084.org.np", "demo-admin-2084", "208401")
    headers = {"Authorization": f"Bearer {admin_token}"}

    rep = client.get("/api/v1/reports/insights?wardId=W3", headers=headers)
    assert rep.status_code == 200
    data = rep.json()
    assert len(data["wardRows"]) == 1
    assert data["wardRows"][0]["id"] == "W3"
    assert any(ins["id"] == "INS-CONTESTED" for ins in data["insights"])

    geo_resp = client.post(
        "/api/v1/toles/import-geojson",
        json={
            "replaceExisting": False,
            "geojson": {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {"nameEn": "Tyanglaphat", "wardId": "W2", "householdsEst": 210},
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [
                                [
                                    [85.281, 27.684],
                                    [85.285, 27.684],
                                    [85.285, 27.681],
                                    [85.281, 27.681],
                                ]
                            ],
                        },
                    }
                ],
            },
        },
        headers=headers,
    )
    assert geo_resp.status_code == 200
    assert geo_resp.json()["toles"][0]["wardId"] == "W2"
