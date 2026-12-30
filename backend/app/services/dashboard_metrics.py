from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional


def _parse_date(val: Any) -> Optional[date]:
    if not val:
        return None
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    try:
        return date.fromisoformat(str(val)[:10])
    except ValueError:
        return None


def _parse_dt(val: Any) -> Optional[datetime]:
    if not val:
        return None
    if isinstance(val, datetime):
        return val.replace(tzinfo=None)
    s = str(val).strip()
    if not s or s == "Never":
        return None
    try:
        # Handle "YYYY-MM-DD HH:MM" or ISO with optional offset/Z
        clean = s.replace("Z", "")
        if len(clean) > 19 and (clean[19] in ("+", "-")):
            clean = clean[:19]
        if " " in clean and "T" not in clean:
            clean = clean.replace(" ", "T")
        if len(clean) == 16:
            clean = f"{clean}:00"
        return datetime.fromisoformat(clean[:19])
    except ValueError:
        return None


def _pct_delta(curr: float, prev: float) -> Optional[float]:
    if prev <= 0:
        return None
    return round(((curr - prev) / prev) * 100, 1)


def _compute_window_state(clock_naive: datetime, election_date: date) -> str:
    days_to_polling = (election_date - clock_naive.date()).days
    mins = clock_naive.hour * 60 + clock_naive.minute
    if days_to_polling > 17:
        return "PRE_WINDOW"
    if days_to_polling == 0:
        return "POLLING_DAY"
    if days_to_polling < 0:
        return "POST_RESULTS"
    if days_to_polling <= 2:
        return "SILENCE"
    if mins < 7 * 60 or mins > 19 * 60:
        return "AFTER_HOURS"
    return "ACTIVE"


def _resolve_period_bounds(
    timeframe: str,
    end_date: date,
    election_date: date,
) -> tuple[date, date, Optional[date], Optional[date]]:
    tf = (timeframe or "14d").lower()
    if tf == "7d":
        start_date = end_date - timedelta(days=6)
        prev_end = start_date - timedelta(days=1)
        prev_start = prev_end - timedelta(days=6)
        return start_date, end_date, prev_start, prev_end
    if tf == "30d":
        start_date = end_date - timedelta(days=29)
        prev_end = start_date - timedelta(days=1)
        prev_start = prev_end - timedelta(days=29)
        return start_date, end_date, prev_start, prev_end
    if tf == "window":
        window_start = election_date - timedelta(days=17)
        if end_date < window_start:
            return window_start, election_date - timedelta(days=3), None, None
        window_end = min(end_date, election_date)
        return window_start, max(window_start, window_end), None, None

    # Default 14d
    start_date = end_date - timedelta(days=13)
    prev_end = start_date - timedelta(days=1)
    prev_start = prev_end - timedelta(days=13)
    return start_date, end_date, prev_start, prev_end


def _shift_minutes_in_range(
    shifts: List[Dict[str, Any]],
    start_d: date,
    end_d: date,
    clock_naive: datetime,
    include_training: bool,
) -> float:
    total_mins = 0
    for sh in shifts:
        if not include_training and sh.get("isTraining"):
            continue
        started = _parse_dt(sh.get("startedAt"))
        if not started:
            continue
        if not (start_d <= started.date() <= end_d):
            continue
        if sh.get("endedAt"):
            total_mins += max(0, int(sh.get("durationMinutes") or 0))
        else:
            if clock_naive >= started:
                total_mins += max(1, int((clock_naive - started).total_seconds() // 60))
    return round(total_mins / 60, 1)


def _visit_matches_volunteer(visit: Dict[str, Any], vol: Dict[str, Any]) -> bool:
    v_vid = visit.get("volunteerId") or ""
    if v_vid and (v_vid == vol.get("id") or (vol.get("userId") and v_vid == vol.get("userId"))):
        return True
    v_name = (visit.get("volunteerName") or "").strip().lower()
    vol_name = (vol.get("name") or "").strip().lower()
    if vol_name and v_name and (v_name == vol_name or v_name.startswith(f"{vol_name} (")):
        return True
    return False


def build_dashboard_summary(
    state: Dict[str, Any],
    filters: Dict[str, Any],
    clock_naive: datetime,
    role_id: str,
    allowed_tabs: List[str],
) -> Dict[str, Any]:
    """Compute unified Today's Briefing dashboard analytics, KPIs, alerts, and readiness.

    Mirrors frontend/src/utils/dashboardMetrics.js for Live API vs Demo Mode parity.
    """
    timeframe = (filters.get("timeframe") or "14d").lower()
    ward_id = filters.get("wardId") or "ALL"
    rating = filters.get("rating") or "ALL"
    include_training = bool(filters.get("includeTraining", False))

    config = state.get("config", {})
    election_date = _parse_date(config.get("electionDateAd")) or date(2027, 4, 28)
    clock_date = clock_naive.date()
    silence_start = election_date - timedelta(days=2)
    days_to_polling = (election_date - clock_date).days
    days_to_silence = max(0, days_to_polling - 2)
    window_state = _compute_window_state(clock_naive, election_date)

    # Filter toles
    toles = [
        tl
        for tl in state.get("toles", [])
        if (ward_id == "ALL" or tl.get("wardId") == ward_id)
        and (rating == "ALL" or tl.get("rating") == rating)
    ]
    matching_tole_ids = {tl.get("id") for tl in toles}

    total_est = sum(int(tl.get("householdsEst") or 0) for tl in toles)
    total_met = sum(int(tl.get("met") or 0) for tl in toles)
    total_not_home = sum(int(tl.get("notHome") or 0) for tl in toles)
    total_dnv = sum(int(tl.get("doNotVisit") or 0) for tl in toles)
    remaining_hh = max(0, total_est - total_met - total_dnv)
    coverage_pct = round((total_met / total_est) * 100, 1) if total_est > 0 else 0.0

    required_daily_pace = (
        round(remaining_hh / max(1, days_to_silence), 1)
        if remaining_hh > 0
        else 0.0
    )

    # Filter visits & rejected visits by ward, rating (when rating != ALL), and training
    all_visits = [
        v
        for v in state.get("visits", [])
        if (include_training or not v.get("isTraining"))
        and (ward_id == "ALL" or v.get("wardId") == ward_id)
        and (rating == "ALL" or v.get("toleId") in matching_tole_ids)
    ]
    all_rejected = [
        rv
        for rv in state.get("rejectedVisits", [])
        if (ward_id == "ALL" or rv.get("wardId") == ward_id)
        and (rating == "ALL" or rv.get("toleId") in matching_tole_ids)
    ]

    # Recent 7-day average met visits per active day
    seven_start = clock_date - timedelta(days=6)
    recent_met_count = 0
    recent_active_days = set()
    for v in all_visits:
        vd = _parse_date(v.get("timestamp"))
        if vd and seven_start <= vd <= clock_date:
            recent_active_days.add(vd)
            if v.get("status") == "met":
                recent_met_count += 1
    recent_daily_avg = (
        round(recent_met_count / len(recent_active_days), 1)
        if recent_active_days
        else 0.0
    )

    if total_est > 0 and remaining_hh <= 0:
        pace_status = "completed"
    elif window_state in ("SILENCE", "POLLING_DAY", "POST_RESULTS"):
        pace_status = "silence"
    elif window_state == "PRE_WINDOW":
        pace_status = "pre_window"
    elif recent_daily_avg >= required_daily_pace:
        pace_status = "on_track"
    else:
        pace_status = "behind"

    goal_progress = {
        "totalHouseholdsEst": total_est,
        "totalMet": total_met,
        "totalNotHome": total_not_home,
        "totalDoNotVisit": total_dnv,
        "remainingHouseholds": remaining_hh,
        "coveragePct": coverage_pct,
        "daysToPolling": days_to_polling,
        "daysToSilence": days_to_silence,
        "windowState": window_state,
        "silenceStartsDateAd": silence_start.isoformat(),
        "requiredDailyPace": required_daily_pace,
        "recentDailyAvg": recent_daily_avg,
        "paceStatus": pace_status,
    }

    start_d, end_d, prev_start, prev_end = _resolve_period_bounds(
        timeframe, clock_date, election_date
    )

    # Build continuous daily series
    day_buckets: Dict[str, Dict[str, int]] = {}
    cur_d = start_d
    while cur_d <= end_d:
        day_buckets[cur_d.isoformat()] = {
            "visits": 0,
            "met": 0,
            "notHome": 0,
            "doNotVisit": 0,
        }
        cur_d += timedelta(days=1)

    period_visits: List[Dict[str, Any]] = []
    prev_visits_count = 0
    prev_met_count = 0

    for v in all_visits:
        vd = _parse_date(v.get("timestamp"))
        if not vd:
            continue
        if start_d <= vd <= end_d:
            period_visits.append(v)
            key = vd.isoformat()
            if key in day_buckets:
                day_buckets[key]["visits"] += 1
                st = v.get("status")
                if st == "met":
                    day_buckets[key]["met"] += 1
                elif st == "not_home":
                    day_buckets[key]["notHome"] += 1
                elif st == "do_not_visit":
                    day_buckets[key]["doNotVisit"] += 1
        elif prev_start and prev_end and prev_start <= vd <= prev_end:
            prev_visits_count += 1
            if v.get("status") == "met":
                prev_met_count += 1

    daily_series = []
    for iso_d, counts in day_buckets.items():
        d_obj = date.fromisoformat(iso_d)
        daily_series.append(
            {
                "date": iso_d,
                "label": d_obj.strftime("%b %d"),
                **counts,
            }
        )

    visits_count = len(period_visits)
    met_count = sum(1 for v in period_visits if v.get("status") == "met")
    not_home_count = sum(1 for v in period_visits if v.get("status") == "not_home")
    dnv_count = sum(1 for v in period_visits if v.get("status") == "do_not_visit")
    contact_rate_pct = round((met_count / visits_count) * 100, 1) if visits_count > 0 else 0.0

    period_rejected = [
        rv
        for rv in all_rejected
        if (d := _parse_date(rv.get("timestamp"))) is not None and start_d <= d <= end_d
    ]
    rejected_count = len(period_rejected)
    total_interactions = met_count + not_home_count + dnv_count + rejected_count

    def _split_item(c: int) -> Dict[str, Any]:
        return {
            "count": c,
            "pct": round((c / total_interactions) * 100, 1) if total_interactions > 0 else 0.0,
        }

    disposition_split = {
        "met": _split_item(met_count),
        "notHome": _split_item(not_home_count),
        "doNotVisit": _split_item(dnv_count),
        "rejected": _split_item(rejected_count),
        "totalInteractions": total_interactions,
    }

    # Volunteers & shifts
    volunteers = [
        vol
        for vol in state.get("volunteers", [])
        if ward_id == "ALL" or vol.get("wardId") == ward_id
    ]
    active_volunteers = [vol for vol in volunteers if vol.get("status") == "active"]

    shifts = [
        sh
        for sh in state.get("shifts", [])
        if ward_id == "ALL" or sh.get("wardId") == ward_id
    ]
    open_shift_vol_ids = {sh.get("volunteerId") for sh in shifts if not sh.get("endedAt")}

    online_now_count = 0
    stale_volunteers_count = 0
    for vol in active_volunteers:
        last_sync_dt = _parse_dt(vol.get("lastSync") or vol.get("lastSyncAt"))
        is_recent_sync = False
        if last_sync_dt is not None:
            diff_sec = (clock_naive - last_sync_dt).total_seconds()
            if 0 <= diff_sec <= 2 * 3600:
                is_recent_sync = True
            if diff_sec > 24 * 3600:
                stale_volunteers_count += 1
        else:
            stale_volunteers_count += 1

        if vol.get("id") in open_shift_vol_ids or is_recent_sync:
            online_now_count += 1

    vol_hours = _shift_minutes_in_range(shifts, start_d, end_d, clock_naive, include_training)
    prev_vol_hours = (
        _shift_minutes_in_range(shifts, prev_start, prev_end, clock_naive, include_training)
        if prev_start and prev_end
        else 0.0
    )

    kpis = {
        "visitsCount": visits_count,
        "visitsDeltaPct": _pct_delta(visits_count, prev_visits_count) if prev_start else None,
        "metCount": met_count,
        "metDeltaPct": _pct_delta(met_count, prev_met_count) if prev_start else None,
        "contactRatePct": contact_rate_pct,
        "activeVolunteersCount": len(active_volunteers),
        "onlineNowCount": online_now_count,
        "volunteerHours": vol_hours,
        "volunteerHoursDeltaPct": _pct_delta(vol_hours, prev_vol_hours) if prev_start else None,
    }

    # Top volunteers ranking
    top_volunteers = []
    for vol in active_volunteers:
        v_list = [v for v in period_visits if _visit_matches_volunteer(v, vol)]
        r_list = [rv for rv in period_rejected if _visit_matches_volunteer(rv, vol)]
        v_met = sum(1 for v in v_list if v.get("status") == "met")
        top_volunteers.append(
            {
                "id": vol.get("id"),
                "name": vol.get("name"),
                "wardId": vol.get("wardId"),
                "turfName": vol.get("turfName"),
                "visitsCount": len(v_list),
                "metCount": v_met,
                "rejectedCount": len(r_list),
                "cleanCompliance": len(r_list) == 0,
                "lastSyncAt": vol.get("lastSync") or "Never",
            }
        )
    top_volunteers.sort(
        key=lambda x: (-x["metCount"], x["rejectedCount"], -x["visitsCount"], x["name"])
    )
    top_volunteers = top_volunteers[:8]

    # Recent visits (latest 10 across matching scope)
    sorted_visits = sorted(
        all_visits,
        key=lambda v: v.get("timestamp") or "",
        reverse=True,
    )
    recent_visits = sorted_visits[:10]

    # Readiness & compliance items
    pending_wipes = state.get("pendingDeviceWipes", [])
    pending_wipes_count = len(pending_wipes)

    follow_ups = [
        fu
        for fu in state.get("followUps", [])
        if ward_id == "ALL" or fu.get("wardId") == ward_id
    ]
    overdue_follow_ups = [
        fu
        for fu in follow_ups
        if fu.get("status") != "resolved"
        and (d := _parse_date(fu.get("date"))) is not None
        and (clock_date - d).days >= 2
    ]

    issues = [
        iss
        for iss in state.get("issues", [])
        if ward_id == "ALL" or iss.get("wardId") == ward_id
    ]
    urgent_issues = [
        iss
        for iss in issues
        if iss.get("priority") == "urgent" and iss.get("status") != "resolved"
    ]

    stations = [
        ps
        for ps in state.get("pollingStations", [])
        if ward_id == "ALL" or ps.get("wardId") == ward_id
    ]
    stations_total = len(stations)
    stations_with_agent = sum(1 for ps in stations if (ps.get("agentName") or "").strip())
    stations_checked_in = sum(1 for ps in stations if ps.get("agentCheckedIn"))
    stations_muchulka_signed = sum(1 for ps in stations if ps.get("muchulkaSigned"))

    incidents = [
        inc
        for inc in state.get("incidents", [])
        if ward_id == "ALL" or inc.get("wardId") == ward_id
    ]
    open_incidents = [inc for inc in incidents if inc.get("status") != "resolved"]

    events = [
        ev
        for ev in state.get("events", [])
        if ward_id == "ALL" or ev.get("wardId") == ward_id
    ]
    events_near_silence = [
        ev
        for ev in events
        if (d := _parse_date(ev.get("date"))) is not None
        and (silence_start - timedelta(days=1)) <= d <= election_date
    ]

    # Finance calculations (for roles permitted finance)
    can_finance = role_id in ("campaign_manager", "candidate", "finance_officer")
    transactions = state.get("transactions", []) if can_finance else []
    ads = state.get("ads", []) if can_finance else []
    missing_receipts = [
        tx for tx in transactions if tx.get("type") == "expense" and not tx.get("hasReceipt")
    ]
    cash_violations = [
        tx
        for tx in transactions
        if tx.get("type") == "income"
        and tx.get("method") == "cash"
        and int(tx.get("amount") or 0) > 25000
    ]
    mayor_spend = sum(
        int(tx.get("amount") or 0)
        for tx in transactions
        if tx.get("type") == "expense" and tx.get("candidatePost") == "Mayor"
    ) + sum(int(ad.get("cost") or 0) for ad in ads if ad.get("candidatePost") == "Mayor")
    mayor_limit = int(config.get("mayorLimit") or 450000)
    mayor_limit_pct = round((mayor_spend / mayor_limit) * 100, 1) if mayor_limit > 0 else 0.0

    # Role-filtered alerts
    alerts: List[Dict[str, Any]] = []
    can_field = role_id in ("campaign_manager", "ward_coordinator", "volunteer")
    can_issues = "issues" in allowed_tabs
    can_admin = role_id in ("campaign_manager", "system_admin")
    can_polling = role_id in ("campaign_manager", "candidate", "polling_desk")

    if can_field and len(all_rejected) > 0:
        alerts.append(
            {
                "id": "ALT-REJECTED-VISITS",
                "severity": "warning",
                "category": "field",
                "titleEn": f"{len(all_rejected)} visit(s) rejected by Window Lock",
                "titleNe": f"{len(all_rejected)} भेटघाट समय-सीमा नियमले अस्वीकृत",
                "detailEn": "Logged outside 7 AM–7 PM or during silence period; review in Field Log.",
                "detailNe": "बिहान ७–बेलुका ७ बाहिर वा मौन अवधिमा दर्ता भएका प्रविष्टि जाँच गर्नुहोस्।",
                "targetTab": "field",
                "count": len(all_rejected),
            }
        )

    if can_finance:
        if len(cash_violations) > 0:
            alerts.append(
                {
                    "id": "ALT-CASH-VIOLATION",
                    "severity": "critical",
                    "category": "finance",
                    "titleEn": f"{len(cash_violations)} cash contribution(s) > NPR 25,000",
                    "titleNe": f"रु. २५,००० भन्दा बढीका {len(cash_violations)} नगद चन्दा",
                    "detailEn": "Contributions above NPR 25,000 must route through the campaign bank account.",
                    "detailNe": "रु. २५,००० माथिको सहयोग अभियान बैंक खातामा जम्मा गर्नुपर्छ।",
                    "targetTab": "finance",
                    "count": len(cash_violations),
                }
            )
        if len(missing_receipts) > 0:
            alerts.append(
                {
                    "id": "ALT-MISSING-RECEIPTS",
                    "severity": "warning",
                    "category": "finance",
                    "titleEn": f"{len(missing_receipts)} expense(s) missing receipt",
                    "titleNe": f"{len(missing_receipts)} खर्चमा बिल/रसिद छुटेको",
                    "detailEn": "Attach vendor bills or voucher numbers to maintain audit readiness.",
                    "detailNe": "लेखापरीक्षण तयारीका लागि बिल वा भौचर नम्बर अद्यावधिक गर्नुहोस्।",
                    "targetTab": "finance",
                    "count": len(missing_receipts),
                }
            )
        if mayor_limit_pct >= 80:
            alerts.append(
                {
                    "id": "ALT-SPEND-CEILING",
                    "severity": "critical" if mayor_limit_pct >= 95 else "warning",
                    "category": "finance",
                    "titleEn": f"Mayor spend ceiling at {mayor_limit_pct}%",
                    "titleNe": f"प्रमुख खर्च सीमा {mayor_limit_pct}% पुग्यो",
                    "detailEn": "Statutory campaign expenditure limit watch triggered (>= 80%).",
                    "detailNe": "निर्वाचन आचारसंहिता खर्च सीमाको ८०% नाघेको छ।",
                    "targetTab": "finance",
                    "count": 1,
                }
            )

    if can_issues:
        if len(urgent_issues) > 0:
            alerts.append(
                {
                    "id": "ALT-URGENT-ISSUES",
                    "severity": "critical",
                    "category": "issues",
                    "titleEn": f"{len(urgent_issues)} urgent unresolved ground issue(s)",
                    "titleNe": f"{len(urgent_issues)} अत्यावश्यक नागरिक समस्या बाँकी",
                    "detailEn": "Prioritize ward triage or agency escalation before silence period.",
                    "detailNe": "मौन अवधि अघि वडा समन्वय वा निकायमा पठाउन प्राथमिकता दिनुहोस्।",
                    "targetTab": "issues",
                    "count": len(urgent_issues),
                }
            )
        if len(overdue_follow_ups) > 0:
            alerts.append(
                {
                    "id": "ALT-OVERDUE-FOLLOWUPS",
                    "severity": "warning",
                    "category": "issues",
                    "titleEn": f"{len(overdue_follow_ups)} resident callback(s) > 48h open",
                    "titleNe": f"{len(overdue_follow_ups)} नागरिक फलो-अप ४८ घण्टा नाघे",
                    "detailEn": "Consented resident callbacks awaiting ward coordinator response.",
                    "detailNe": "मञ्जुरी प्राप्त नागरिक फलो-अप कल प्रतीक्षामा छन्।",
                    "targetTab": "issues",
                    "count": len(overdue_follow_ups),
                }
            )

    if can_admin and pending_wipes_count > 0:
        alerts.append(
            {
                "id": "ALT-PENDING-WIPES",
                "severity": "critical",
                "category": "admin",
                "titleEn": f"{pending_wipes_count} pending offline device wipe(s)",
                "titleNe": f"{pending_wipes_count} डिभाइस डाटा वाइप प्रतीक्षारत",
                "detailEn": "Deactivated volunteer or erasure wipes queued for next device sync.",
                "detailNe": "निष्क्रिय स्वयंसेवक वा डाटा मेटाउने आदेश अर्को सिंकमा लागू हुनेछ।",
                "targetTab": "admin",
                "count": pending_wipes_count,
            }
        )

    if (can_admin or role_id == "ward_coordinator") and stale_volunteers_count > 0:
        alerts.append(
            {
                "id": "ALT-STALE-SYNC",
                "severity": "info",
                "category": "admin",
                "titleEn": f"{stale_volunteers_count} volunteer(s) > 24h without sync",
                "titleNe": f"{stale_volunteers_count} स्वयंसेवकले २४ घण्टादेखि सिंक गरेका छैनन्",
                "detailEn": "Check offline device connectivity to flush queued household visits.",
                "detailNe": "अफलाइन घरदैलो विवरण सिंक गर्न डिभाइस जडान जाँच गर्नुहोस्।",
                "targetTab": "admin" if can_admin else "field",
                "count": stale_volunteers_count,
            }
        )

    if can_polling and len(open_incidents) > 0:
        alerts.append(
            {
                "id": "ALT-POLLING-INCIDENTS",
                "severity": "warning",
                "category": "polling",
                "titleEn": f"{len(open_incidents)} open polling station incident(s)",
                "titleNe": f"{len(open_incidents)} मतदान केन्द्र घटना सक्रिय छन्",
                "detailEn": "Monitor booth escalations and agent check-ins in Polling Desk.",
                "detailNe": "मतदान डेस्कमा केन्द्र घटना र प्रतिनिधि उपस्थिति निगरानी गर्नुहोस्।",
                "targetTab": "polling",
                "count": len(open_incidents),
            }
        )

    # Checklist
    checklist: List[Dict[str, Any]] = []
    if role_id != "system_admin":
        checklist.append(
            {
                "id": "CHK-AGENTS",
                "labelEn": "Booth Agents Checked In",
                "labelNe": "मतदान प्रतिनिधि उपस्थित",
                "status": (
                    "pass"
                    if stations_total > 0 and stations_checked_in == stations_total
                    else ("warn" if stations_checked_in > 0 else "fail")
                ),
                "valueText": f"{stations_checked_in}/{stations_total}",
                "targetTab": "polling" if "polling" in allowed_tabs else "overview",
            }
        )
        checklist.append(
            {
                "id": "CHK-MUCHULKA",
                "labelEn": "Muchulka Readiness Signed",
                "labelNe": "मुचुल्का हस्ताक्षर तयारी",
                "status": (
                    "pass"
                    if stations_total > 0 and stations_muchulka_signed == stations_total
                    else ("warn" if stations_muchulka_signed > 0 else "fail")
                ),
                "valueText": f"{stations_muchulka_signed}/{stations_total}",
                "targetTab": "polling" if "polling" in allowed_tabs else "overview",
            }
        )
    checklist.append(
        {
            "id": "CHK-STALE-SYNC",
            "labelEn": "Volunteer Sync Freshness (>24h)",
            "labelNe": "स्वयंसेवक सिंक अवस्था (>२४ घण्टा)",
            "status": "pass" if stale_volunteers_count == 0 else "warn",
            "valueText": f"{stale_volunteers_count} stale",
            "targetTab": "admin" if "admin" in allowed_tabs else ("field" if "field" in allowed_tabs else "overview"),
        }
    )
    if can_admin:
        checklist.append(
            {
                "id": "CHK-WIPES",
                "labelEn": "Pending Remote Device Wipes",
                "labelNe": "प्रतीक्षारत रिमोट डिभाइस वाइप",
                "status": "pass" if pending_wipes_count == 0 else "fail",
                "valueText": f"{pending_wipes_count} queued",
                "targetTab": "admin",
            }
        )
    if can_issues:
        checklist.append(
            {
                "id": "CHK-FOLLOWUPS",
                "labelEn": "Overdue Callbacks (>48h)",
                "labelNe": "ढिला भएका नागरिक फलो-अप (>४८ घण्टा)",
                "status": "pass" if len(overdue_follow_ups) == 0 else "warn",
                "valueText": f"{len(overdue_follow_ups)} open",
                "targetTab": "issues",
            }
        )

    readiness = {
        "staleVolunteersCount": stale_volunteers_count,
        "pendingWipesCount": pending_wipes_count,
        "overdueFollowUpsCount": len(overdue_follow_ups),
        "stationsTotal": stations_total,
        "stationsWithAgent": stations_with_agent,
        "stationsCheckedIn": stations_checked_in,
        "stationsMuchulkaSigned": stations_muchulka_signed,
        "openPollingIncidents": len(open_incidents),
        "eventsNearSilenceCount": len(events_near_silence),
        "checklist": checklist,
    }

    return {
        "goalProgress": goal_progress,
        "kpis": kpis,
        "dailySeries": daily_series,
        "dispositionSplit": disposition_split,
        "topVolunteers": top_volunteers,
        "recentVisits": recent_visits,
        "alerts": alerts,
        "readiness": readiness,
    }
