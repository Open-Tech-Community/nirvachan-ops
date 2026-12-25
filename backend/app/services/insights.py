from __future__ import annotations

import math
from datetime import date
from typing import Any, Dict, List


def _in_date_range(date_str: str, date_from: str, date_to: str) -> bool:
    if not date_str:
        return True
    clean = str(date_str)[:10]
    if date_from and clean < date_from:
        return False
    if date_to and clean > date_to:
        return False
    return True


def _days_between(ad_from: str, ad_to: str) -> int:
    try:
        d1 = date.fromisoformat(str(ad_from)[:10])
        d2 = date.fromisoformat(str(ad_to)[:10])
        return (d2 - d1).days
    except ValueError:
        return 0


def _fmt_num(val: int) -> str:
    return f"{val:,}"


def build_campaign_insights(
    state: Dict[str, Any],
    filters: Dict[str, Any],
    current_date_ad: str = "2027-04-19",
) -> Dict[str, Any]:
    """Mirror frontend/src/utils/reportInsights.js buildCampaignInsights()."""
    ward_id = filters.get("wardId", "ALL") or "ALL"
    rating = filters.get("rating", "ALL") or "ALL"
    issue_status = filters.get("issueStatus", "ALL") or "ALL"
    post = filters.get("post", "ALL") or "ALL"
    date_from = filters.get("dateFrom", "") or ""
    date_to = filters.get("dateTo", "") or ""
    include_training = bool(filters.get("includeTraining", False))

    wards = [w for w in state.get("wards", []) if ward_id == "ALL" or w["id"] == ward_id]
    toles = [
        tl
        for tl in state.get("toles", [])
        if (ward_id == "ALL" or tl["wardId"] == ward_id)
        and (rating == "ALL" or tl["rating"] == rating)
    ]
    visits = [
        v
        for v in state.get("visits", [])
        if (include_training or not v.get("isTraining"))
        and (ward_id == "ALL" or v["wardId"] == ward_id)
        and _in_date_range(v.get("timestamp", ""), date_from, date_to)
    ]
    issues = [
        iss
        for iss in state.get("issues", [])
        if (ward_id == "ALL" or iss["wardId"] == ward_id)
        and (issue_status == "ALL" or iss["status"] == issue_status)
        and _in_date_range(iss.get("date", ""), date_from, date_to)
    ]
    follow_ups = [
        f
        for f in state.get("followUps", [])
        if (ward_id == "ALL" or f["wardId"] == ward_id)
        and _in_date_range(f.get("date", ""), date_from, date_to)
    ]
    transactions = [
        tx
        for tx in state.get("transactions", [])
        if (post == "ALL" or tx["candidatePost"] == post)
        and _in_date_range(tx.get("date", ""), date_from, date_to)
    ]
    ads = [
        ad
        for ad in state.get("ads", [])
        if (post == "ALL" or ad["candidatePost"] == post)
        and _in_date_range(ad.get("date", ""), date_from, date_to)
    ]
    events = [
        ev
        for ev in state.get("events", [])
        if (ward_id == "ALL" or ev["wardId"] == ward_id)
        and _in_date_range(ev.get("date", ""), date_from, date_to)
    ]
    polling_stations = [
        ps
        for ps in state.get("pollingStations", [])
        if ward_id == "ALL" or ps["wardId"] == ward_id
    ]
    incidents = [
        inc
        for inc in state.get("incidents", [])
        if ward_id == "ALL" or inc["wardId"] == ward_id
    ]

    total_est = sum(tl.get("householdsEst", 0) for tl in toles)
    total_met = sum(tl.get("met", 0) for tl in toles)
    total_not_home = sum(tl.get("notHome", 0) for tl in toles)
    total_dnv = sum(tl.get("doNotVisit", 0) for tl in toles)
    coverage_pct = round((total_met / total_est) * 100) if total_est > 0 else 0
    remaining_households = max(0, total_est - total_met - total_dnv)

    rating_rank = {"contested": 0, "strong": 1, "weak": 2}
    priority_toles = sorted(
        [
            {
                **tl,
                "covPct": round((tl["met"] / tl["householdsEst"]) * 100)
                if tl.get("householdsEst", 0) > 0
                else 0,
            }
            for tl in toles
        ],
        key=lambda item: (rating_rank.get(item["rating"], 9), item["covPct"]),
    )

    total_income = sum(tx["amount"] for tx in transactions if tx["type"] == "income")
    ledger_expense = sum(tx["amount"] for tx in transactions if tx["type"] == "expense")
    total_ads_spend = sum(ad["cost"] for ad in ads)
    total_expense = ledger_expense + total_ads_spend
    missing_receipts = [
        tx for tx in transactions if tx["type"] == "expense" and not tx.get("hasReceipt")
    ]
    cash_violations = [
        tx
        for tx in transactions
        if tx["type"] == "income" and tx.get("method") == "cash" and tx.get("amount", 0) > 25000
    ]

    spend_by_post = {"Mayor": 0, "Deputy Mayor": 0, "Ward Chair": 0}
    for tx in transactions:
        if tx["type"] == "expense" and tx["candidatePost"] in spend_by_post:
            spend_by_post[tx["candidatePost"]] += tx["amount"]
    for ad in ads:
        if ad["candidatePost"] in spend_by_post:
            spend_by_post[ad["candidatePost"]] += ad["cost"]

    config = state.get("config", {})
    mayor_limit = config.get("mayorLimit") or 450000
    ward_limit = config.get("wardLimit") or 200000
    mayor_limit_pct = round((spend_by_post["Mayor"] / mayor_limit) * 100)
    deputy_limit_pct = round((spend_by_post["Deputy Mayor"] / mayor_limit) * 100)
    ward_limit_pct = round((spend_by_post["Ward Chair"] / ward_limit) * 100)

    total_registered = sum(ps.get("registeredVoters", 0) for ps in polling_stations)
    total_turnout = sum(ps.get("turnoutReported", 0) for ps in polling_stations)
    turnout_pct = (
        round((total_turnout / total_registered) * 1000) / 10 if total_registered > 0 else 0
    )
    checked_in_agents = sum(1 for ps in polling_stations if ps.get("agentCheckedIn"))
    muchulka_count = sum(1 for ps in polling_stations if ps.get("muchulkaSigned"))
    open_incidents = [inc for inc in incidents if inc.get("status") != "resolved"]

    ward_rows: List[Dict[str, Any]] = []
    for w in wards:
        w_toles = [tl for tl in toles if tl["wardId"] == w["id"]]
        w_est = sum(tl["householdsEst"] for tl in w_toles)
        w_met = sum(tl["met"] for tl in w_toles)
        w_cov = round((w_met / w_est) * 100) if w_est > 0 else 0
        w_issues_open = sum(
            1 for iss in issues if iss["wardId"] == w["id"] and iss["status"] != "resolved"
        )
        w_stations = [ps for ps in polling_stations if ps["wardId"] == w["id"]]
        w_reg = sum(ps["registeredVoters"] for ps in w_stations)
        w_turn = sum(ps["turnoutReported"] for ps in w_stations)
        w_turn_pct = round((w_turn / w_reg) * 100) if w_reg > 0 else 0
        ward_rows.append(
            {
                **w,
                "toleCount": len(w_toles),
                "householdsEst": w_est,
                "householdsMet": w_met,
                "coveragePct": w_cov,
                "openIssues": w_issues_open,
                "turnoutPct": w_turn_pct,
            }
        )

    topic_map: Dict[str, Dict[str, Any]] = {}
    for iss in issues:
        key = iss["topicEn"]
        prev = topic_map.get(key) or {
            "topicEn": iss["topicEn"],
            "topicNe": iss.get("topicNe") or iss["topicEn"],
            "mentions": 0,
            "cases": 0,
            "urgent": 0,
        }
        prev["mentions"] += iss.get("countCurrent", 0)
        prev["cases"] += 1
        if iss.get("priority") == "urgent" and iss.get("status") != "resolved":
            prev["urgent"] += 1
        topic_map[key] = prev
    top_topics = sorted(topic_map.values(), key=lambda x: x["mentions"], reverse=True)

    election_date = config.get("electionDateAd") or "2027-04-28"
    days_to_polling = _days_between(current_date_ad, election_date)
    canvassing_days_left = max(0, days_to_polling - 2)
    needed_daily_pace = (
        math.ceil(remaining_households / canvassing_days_left)
        if canvassing_days_left > 0
        else remaining_households
    )

    insights: List[Dict[str, Any]] = []
    lowest_contested = next((tl for tl in priority_toles if tl["rating"] == "contested"), None)
    if lowest_contested:
        rem_tl = max(
            0,
            lowest_contested["householdsEst"]
            - lowest_contested["met"]
            - lowest_contested["doNotVisit"],
        )
        insights.append(
            {
                "id": "INS-CONTESTED",
                "category": "field",
                "severity": "warning" if lowest_contested["covPct"] < 50 else "info",
                "titleEn": (
                    f"Top Contested Priority: {lowest_contested['nameEn']} "
                    f"({lowest_contested['wardId']})"
                ),
                "titleNe": (
                    f"प्रमुख प्रतिस्पर्धी प्राथमिकता: {lowest_contested['nameNe']} "
                    f"({lowest_contested['wardId']})"
                ),
                "detailEn": (
                    f"Only {lowest_contested['covPct']}% reached "
                    f"({lowest_contested['met']}/{lowest_contested['householdsEst']} houses). "
                    f"Assigned to {lowest_contested['turfTeamName']}; "
                    f"{rem_tl} households remain."
                ),
                "detailNe": (
                    f"अहिलेसम्म {lowest_contested['covPct']}% घर मात्र समेटिएको "
                    f"({lowest_contested['met']}/{lowest_contested['householdsEst']})। "
                    f"{lowest_contested['turfTeamName']} खटिएको छ; {rem_tl} घर बाँकी छन्।"
                ),
            }
        )

    if total_est > 0:
        insights.append(
            {
                "id": "INS-PACE",
                "category": "field",
                "severity": (
                    "critical" if (canvassing_days_left <= 3 and coverage_pct < 70) else "positive"
                ),
                "titleEn": f"Canvassing Pace: {needed_daily_pace} households/day needed",
                "titleNe": f"घरदैलो गति: दैनिक {needed_daily_pace} घरधुरी आवश्यक",
                "detailEn": (
                    f"{coverage_pct}% overall coverage "
                    f"({_fmt_num(total_met)}/{_fmt_num(total_est)}). "
                    f"With {canvassing_days_left} canvassing day(s) before the 48h silence period, "
                    f"{_fmt_num(remaining_households)} reachable households remain."
                ),
                "detailNe": (
                    f"समग्र पहुँच {coverage_pct}% "
                    f"({_fmt_num(total_met)}/{_fmt_num(total_est)}) छ। "
                    f"मौन अवधि सुरु हुन {canvassing_days_left} दिन बाँकी हुँदा "
                    f"{_fmt_num(remaining_households)} घरधुरी बाँकी छन्।"
                ),
            }
        )

    urgent_open = [
        iss for iss in issues if iss.get("priority") == "urgent" and iss.get("status") != "resolved"
    ]
    open_followups_count = sum(1 for f in follow_ups if f.get("status") != "resolved")
    if top_topics:
        top = top_topics[0]
        insights.append(
            {
                "id": "INS-ISSUES",
                "category": "issues",
                "severity": "warning" if urgent_open else "positive",
                "titleEn": f"Top Resident Issue: {top['topicEn']} ({top['mentions']} mentions)",
                "titleNe": f"प्रमुख नागरिक समस्या: {top['topicNe']} ({top['mentions']} उल्लेख)",
                "detailEn": (
                    f"{len(urgent_open)} urgent unresolved issue(s) across {len(issues)} "
                    f"filtered case(s); {open_followups_count} resident callback(s) remain open."
                ),
                "detailNe": (
                    f"{len(issues)} मुद्दामा {len(urgent_open)} अत्यावश्यक समस्या समाधान हुन बाँकी छन्; "
                    f"{open_followups_count} नागरिक फलो-अप बाँकी छन्।"
                ),
            }
        )

    if cash_violations or missing_receipts or mayor_limit_pct >= 80:
        insights.append(
            {
                "id": "INS-FINANCE-ALERT",
                "category": "finance",
                "severity": (
                    "critical" if (cash_violations or mayor_limit_pct >= 95) else "warning"
                ),
                "titleEn": f"Finance Compliance Watch: Mayor ceiling at {mayor_limit_pct}%",
                "titleNe": f"आर्थिक आचारसंहिता निगरानी: प्रमुख खर्च सीमा {mayor_limit_pct}%",
                "detailEn": (
                    f"{len(missing_receipts)} expense(s) missing receipt, "
                    f"{len(cash_violations)} cash donation(s) > NPR 25,000, and "
                    f"{len(ads)} disclosed paid online ad(s) totaling NPR {_fmt_num(total_ads_spend)}."
                ),
                "detailNe": (
                    f"{len(missing_receipts)} खर्चमा बिल/रसिद छुटेको छ, "
                    f"रु. २५,००० भन्दा बढीका {len(cash_violations)} नगद प्रविष्टि छन् र "
                    f"{len(ads)} अनलाइन विज्ञापनमा रु. {_fmt_num(total_ads_spend)} खर्च भएको छ।"
                ),
            }
        )
    else:
        insights.append(
            {
                "id": "INS-FINANCE-OK",
                "category": "finance",
                "severity": "positive",
                "titleEn": f"Finance & Receipt Compliance Healthy ({mayor_limit_pct}% Mayor limit)",
                "titleNe": f"आर्थिक तथा रसिद अनुपालन ठीक छ (प्रमुख सीमा {mayor_limit_pct}%)",
                "detailEn": (
                    f"No > NPR 25,000 cash violations or missing expense receipts in the selected scope. "
                    f"Total spend is NPR {_fmt_num(total_expense)}."
                ),
                "detailNe": (
                    f"छानिएको दायरामा रु. २५,००० भन्दा माथिको नगद उल्लङ्घन वा बिल छुटेको प्रविष्टि छैन। "
                    f"कुल खर्च रु. {_fmt_num(total_expense)} छ।"
                ),
            }
        )

    pending_agents = [ps for ps in polling_stations if not ps.get("agentCheckedIn")]
    if polling_stations:
        insights.append(
            {
                "id": "INS-POLLING",
                "category": "polling",
                "severity": "warning" if (pending_agents or open_incidents) else "positive",
                "titleEn": (
                    f"Polling Readiness: {checked_in_agents}/{len(polling_stations)} "
                    "booth agents checked in"
                ),
                "titleNe": (
                    f"मतदान तयारी: {checked_in_agents}/{len(polling_stations)} "
                    "केन्द्रमा प्रतिनिधि उपस्थित"
                ),
                "detailEn": (
                    f"Reported turnout {turnout_pct}% "
                    f"({_fmt_num(total_turnout)}/{_fmt_num(total_registered)}); "
                    f"{muchulka_count} Muchulka signed; "
                    f"{len(open_incidents)} open station incident(s)."
                ),
                "detailNe": (
                    f"कुल मतदान {turnout_pct}% "
                    f"({_fmt_num(total_turnout)}/{_fmt_num(total_registered)}); "
                    f"{muchulka_count} मुचुल्का हस्ताक्षर; "
                    f"{len(open_incidents)} सक्रिय घटना छन्।"
                ),
            }
        )

    return {
        "filtered": {
            "wards": wards,
            "toles": toles,
            "visits": visits,
            "issues": issues,
            "followUps": follow_ups,
            "transactions": transactions,
            "ads": ads,
            "events": events,
            "pollingStations": polling_stations,
            "incidents": incidents,
        },
        "summary": {
            "totalEst": total_est,
            "totalMet": total_met,
            "totalNotHome": total_not_home,
            "totalDoNotVisit": total_dnv,
            "coveragePct": coverage_pct,
            "remainingHouseholds": remaining_households,
            "daysToPolling": days_to_polling,
            "canvassingDaysLeft": canvassing_days_left,
            "neededDailyPace": needed_daily_pace,
            "totalIncome": total_income,
            "totalExpense": total_expense,
            "totalAdsSpend": total_ads_spend,
            "missingReceiptsCount": len(missing_receipts),
            "cashViolationsCount": len(cash_violations),
            "mayorLimitPct": mayor_limit_pct,
            "deputyLimitPct": deputy_limit_pct,
            "wardLimitPct": ward_limit_pct,
            "spendByPost": spend_by_post,
            "turnoutPct": turnout_pct,
            "totalTurnout": total_turnout,
            "totalRegistered": total_registered,
            "checkedInAgents": checked_in_agents,
            "muchulkaCount": muchulka_count,
            "openIncidentsCount": len(open_incidents),
        },
        "wardRows": ward_rows,
        "priorityToles": priority_toles,
        "topTopics": top_topics,
        "insights": insights,
    }
