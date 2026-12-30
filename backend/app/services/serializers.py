from __future__ import annotations

import time
from datetime import datetime
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.dependencies import NEPAL_TZ
from app.models import (
    AuditLog,
    DeviceWipe,
    Event,
    FollowUp,
    Issue,
    Notice,
    PaidAd,
    PollingIncident,
    PollingStation,
    RejectedVisit,
    Tenant,
    Tole,
    Transaction,
    User,
    Visit,
    Volunteer,
    VolunteerShift,
    Ward,
)


def serialize_user(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "nameEn": user.name_en,
        "nameNe": user.name_ne,
        "roleId": user.role_id,
        "portal": user.portal,
        "tenantId": user.tenant_id,
        "assignedWardId": user.assigned_ward_id,
        "requires2FA": user.requires_2fa,
    }


def serialize_config(tenant: Tenant) -> Dict[str, Any]:
    return {
        "campaignId": tenant.id,
        "campaignNameEn": tenant.campaign_name_en,
        "campaignNameNe": tenant.campaign_name_ne,
        "localLevelType": tenant.local_level_type,
        "localLevelNameEn": tenant.local_level_name_en,
        "localLevelNameNe": tenant.local_level_name_ne,
        "districtEn": tenant.district_en,
        "districtNe": tenant.district_ne,
        "partyNameOptional": tenant.party_name_optional,
        "electionDateAd": tenant.election_date_ad.isoformat(),
        "resultsDateAd": tenant.results_date_ad.isoformat() if tenant.results_date_ad else None,
        "mayorLimit": tenant.mayor_limit,
        "wardLimit": tenant.ward_limit,
        "twoFactorEnforced": tenant.two_factor_enforced,
        "lastBackupAt": (
            tenant.last_backup_at.isoformat().replace("+00:00", "Z")
            if tenant.last_backup_at
            else None
        ),
        "postsContested": [
            "Mayor",
            "Deputy Mayor",
            "Ward Chair",
            "Woman Member",
            "Dalit Woman Member",
            "Open Member 1",
            "Open Member 2",
        ],
    }


def serialize_ward(ward: Ward) -> Dict[str, Any]:
    return {
        "id": ward.ward_code,
        "number": ward.number,
        "nameEn": ward.name_en,
        "nameNe": ward.name_ne,
        "coordinatorName": ward.coordinator_name,
        "margin2022": ward.margin_2022,
        "winner2022Votes": ward.winner_2022_votes,
        "runnerUp2022Votes": ward.runner_up_2022_votes,
        "target2084Votes": ward.target_2084_votes,
        "registeredVoters": ward.registered_voters,
    }


def serialize_tole(tole: Tole) -> Dict[str, Any]:
    return {
        "id": tole.short_id,
        "wardId": tole.ward_code,
        "nameEn": tole.name_en,
        "nameNe": tole.name_ne,
        "householdsEst": tole.households_est,
        "met": tole.met,
        "notHome": tole.not_home,
        "doNotVisit": tole.do_not_visit,
        "rating": tole.rating,
        "ratedDate": tole.rated_date.isoformat(),
        "ratedBy": tole.rated_by,
        "turfTeamName": tole.turf_team_name,
        "teamSize": tole.team_size,
        "polygon": tole.polygon,
        "cx": tole.cx,
        "cy": tole.cy,
        "geoCenter": tole.geo_center,
        "geoPolygon": tole.geo_polygon,
    }


def serialize_station(ps: PollingStation) -> Dict[str, Any]:
    return {
        "id": ps.short_id,
        "code": ps.code,
        "wardId": ps.ward_code,
        "nameEn": ps.name_en,
        "nameNe": ps.name_ne,
        "registeredVoters": ps.registered_voters,
        "turnoutReported": ps.turnout_reported,
        "x": ps.x,
        "y": ps.y,
        "lng": ps.lng,
        "lat": ps.lat,
        "status": ps.status,
        "agentName": ps.agent_name,
        "agentPhone": ps.agent_phone,
        "reliefAgentName": ps.relief_agent_name,
        "agentCheckedIn": ps.agent_checked_in,
        "muchulkaSigned": ps.muchulka_signed,
        "counts": ps.counts,
    }


def serialize_voter(voter: Any, station_short_id: str) -> Dict[str, Any]:
    return {
        "id": voter.short_id,
        "nameEn": voter.name_en,
        "nameNe": voter.name_ne,
        "voterNumber": voter.voter_number,
        "wardId": voter.ward_code,
        "pollingStationId": station_short_id,
    }


def serialize_visit(visit: Visit, tole_short_id: str) -> Dict[str, Any]:
    return {
        "id": visit.short_id,
        "kind": "visit",
        "wardId": visit.ward_code,
        "toleId": tole_short_id,
        "houseLabel": visit.house_label,
        "status": visit.status,
        "volunteerId": visit.volunteer_id,
        "volunteerName": visit.volunteer_name,
        "timestamp": visit.visited_at.strftime("%Y-%m-%dT%H:%M:%S"),
        "isTraining": visit.is_training,
        "synced": visit.synced,
        "clientOfflineId": visit.client_offline_id,
    }


def serialize_rejected_visit(rv: RejectedVisit, tole_short_id: str) -> Dict[str, Any]:
    return {
        "id": rv.short_id,
        "kind": "visit",
        "wardId": rv.ward_code,
        "toleId": tole_short_id,
        "houseLabel": rv.house_label,
        "status": rv.status,
        "volunteerId": rv.volunteer_id,
        "volunteerName": rv.volunteer_name,
        "timestamp": rv.visited_at.strftime("%Y-%m-%dT%H:%M:%S"),
        "isTraining": rv.is_training,
        "synced": rv.synced,
        "clientOfflineId": rv.client_offline_id,
        "rejectionReason": rv.rejection_reason,
    }


def serialize_issue(issue: Issue, include_notes: bool = True) -> Dict[str, Any]:
    notes = []
    if include_notes:
        notes = [
            {
                "id": n.short_id,
                "author": n.author,
                "time": n.time_label,
                "text": n.text,
            }
            for n in issue.notes
        ]
    elif issue.notes:
        last = issue.notes[-1]
        notes = [
            {
                "id": last.short_id,
                "author": "Ward Desk",
                "time": last.time_label,
                "text": last.text,
            }
        ]
    return {
        "id": issue.short_id,
        "wardId": issue.ward_code,
        "toleId": issue.tole_id,
        "topicEn": issue.topic_en,
        "topicNe": issue.topic_ne,
        "summaryEn": issue.summary_en,
        "countCurrent": issue.count_current,
        "countPrev": issue.count_prev,
        "date": issue.date.isoformat(),
        "status": issue.status,
        "priority": issue.priority,
        "assignedTo": issue.assigned_to,
        "escalatedAgency": issue.escalated_agency,
        "manifestoPledge": issue.manifesto_pledge,
        "source": issue.source,
        "notes": notes,
    }


def serialize_follow_up(fu: FollowUp) -> Dict[str, Any]:
    return {
        "id": fu.short_id,
        "name": fu.name,
        "phone": fu.phone,
        "wardId": fu.ward_code,
        "toleId": fu.tole_id,
        "topic": fu.topic,
        "consentGiven": fu.consent_given,
        "consentTextNe": fu.consent_text_ne,
        "date": fu.date.isoformat(),
        "status": fu.status,
    }


def serialize_transaction(tx: Transaction) -> Dict[str, Any]:
    return {
        "id": tx.short_id,
        "type": tx.type,
        "category": tx.category,
        "party": tx.party,
        "method": tx.method,
        "amount": tx.amount,
        "candidatePost": tx.candidate_post,
        "receiptId": tx.receipt_id,
        "hasReceipt": tx.has_receipt,
        "date": tx.date.isoformat(),
    }


def serialize_ad(ad: PaidAd) -> Dict[str, Any]:
    return {
        "id": ad.short_id,
        "platform": ad.platform,
        "title": ad.title,
        "candidatePost": ad.candidate_post,
        "cost": ad.cost,
        "date": ad.date.isoformat(),
        "disclosed": ad.disclosed,
    }


def serialize_event(ev: Event) -> Dict[str, Any]:
    return {
        "id": ev.short_id,
        "titleEn": ev.title_en,
        "titleNe": ev.title_ne,
        "wardId": ev.ward_code,
        "toleId": ev.tole_id,
        "date": ev.date.isoformat(),
        "time": ev.time,
        "headcount": ev.headcount,
        "permissionStatus": ev.permission_status,
        "type": ev.type,
    }


def _format_sync_ts(dt: Optional[datetime]) -> str:
    if not dt:
        return "Never"
    if dt.tzinfo is not None:
        dt = dt.astimezone(NEPAL_TZ)
    return dt.strftime("%Y-%m-%d %H:%M")


def serialize_volunteer(vol: Volunteer) -> Dict[str, Any]:
    return {
        "id": vol.short_id,
        "name": vol.name,
        "phone": vol.phone,
        "wardId": vol.ward_code,
        "turfName": vol.turf_name,
        "status": vol.status,
        "userId": vol.user_id,
        "devicePendingWipe": vol.device_pending_wipe,
        "lastSync": _format_sync_ts(vol.last_sync_at),
    }


def serialize_shift(
    shift: VolunteerShift,
    volunteer_short_id: str,
    volunteer_name: str = "",
) -> Dict[str, Any]:
    return {
        "id": shift.short_id,
        "volunteerId": volunteer_short_id,
        "volunteerName": volunteer_name,
        "userId": shift.user_id,
        "wardId": shift.ward_code,
        "toleId": shift.tole_id,
        "startedAt": shift.started_at.strftime("%Y-%m-%dT%H:%M:%S"),
        "endedAt": shift.ended_at.strftime("%Y-%m-%dT%H:%M:%S") if shift.ended_at else None,
        "durationMinutes": shift.duration_minutes,
        "isTraining": shift.is_training,
    }


def serialize_notice(n: Notice) -> Dict[str, Any]:
    return {
        "id": n.short_id,
        "message": n.message,
        "channel": n.channel,
        "recipientsCount": n.recipients_count,
        "sentAt": n.sent_at,
    }


def serialize_incident(inc: PollingIncident, station_short_id: str) -> Dict[str, Any]:
    return {
        "id": inc.short_id,
        "stationId": station_short_id,
        "wardId": inc.ward_code,
        "severity": inc.severity,
        "title": inc.title,
        "reportedBy": inc.reported_by,
        "status": inc.status,
        "time": inc.time,
    }


def serialize_wipe(w: DeviceWipe) -> Dict[str, Any]:
    return {
        "id": w.short_id,
        "kind": w.kind,
        "target": w.target,
        "queuedAt": w.queued_at,
    }


def serialize_audit(a: AuditLog) -> Dict[str, Any]:
    return {
        "id": a.short_id,
        "user": a.user_label,
        "action": a.action,
        "record": a.record,
        "time": a.time_label,
    }


def append_audit_log(
    db: Session,
    *,
    tenant_id: Optional[str],
    user_label: str,
    action: str,
    record: str,
    clock: datetime,
) -> AuditLog:
    count = (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == tenant_id if tenant_id else AuditLog.tenant_id.is_(None))
        .count()
    )
    short_id = f"AUD-{count + 1:03d}"
    suffix = str(int(time.time() * 1000000))[-6:]
    prefix = tenant_id or "PLATFORM"
    row = AuditLog(
        id=f"{prefix}:{short_id}:{suffix}",
        short_id=short_id,
        tenant_id=tenant_id,
        user_label=user_label,
        action=action,
        record=record,
        time_label=clock.strftime("%Y-%m-%d %H:%M"),
    )
    db.add(row)
    return row
