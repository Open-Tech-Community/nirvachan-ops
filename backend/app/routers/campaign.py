from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.dependencies import (
    enforce_ward_read_scope,
    get_campaign_clock,
    get_current_user,
    get_db,
    require_roles,
    require_tenant_id,
)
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
from app.models.campaign import Voter
from app.schemas.campaign import CampaignConfigUpdate, WardTargetUpdate
from app.services.serializers import (
    append_audit_log,
    serialize_ad,
    serialize_audit,
    serialize_config,
    serialize_event,
    serialize_follow_up,
    serialize_incident,
    serialize_issue,
    serialize_notice,
    serialize_rejected_visit,
    serialize_shift,
    serialize_station,
    serialize_tole,
    serialize_transaction,
    serialize_visit,
    serialize_volunteer,
    serialize_voter,
    serialize_ward,
    serialize_wipe,
)

router = APIRouter(prefix="/api/v1", tags=["campaign"])


@router.get("/campaign/bootstrap")
def campaign_bootstrap(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    ward_scope = enforce_ward_read_scope(user, None)

    wards_q = db.query(Ward).filter(Ward.tenant_id == tenant_id).order_by(Ward.number)
    toles_q = db.query(Tole).filter(Tole.tenant_id == tenant_id)
    stations_q = db.query(PollingStation).filter(PollingStation.tenant_id == tenant_id)
    issues_q = db.query(Issue).filter(Issue.tenant_id == tenant_id)
    followups_q = db.query(FollowUp).filter(FollowUp.tenant_id == tenant_id)
    visits_q = db.query(Visit).filter(Visit.tenant_id == tenant_id)
    rejected_q = db.query(RejectedVisit).filter(RejectedVisit.tenant_id == tenant_id)
    events_q = db.query(Event).filter(Event.tenant_id == tenant_id)
    volunteers_q = db.query(Volunteer).filter(Volunteer.tenant_id == tenant_id)
    shifts_q = db.query(VolunteerShift).filter(VolunteerShift.tenant_id == tenant_id)
    incidents_q = db.query(PollingIncident).filter(PollingIncident.tenant_id == tenant_id)

    if ward_scope:
        toles_q = toles_q.filter(Tole.ward_code == ward_scope)
        stations_q = stations_q.filter(PollingStation.ward_code == ward_scope)
        issues_q = issues_q.filter(Issue.ward_code == ward_scope)
        followups_q = followups_q.filter(FollowUp.ward_code == ward_scope)
        visits_q = visits_q.filter(Visit.ward_code == ward_scope)
        rejected_q = rejected_q.filter(RejectedVisit.ward_code == ward_scope)
        events_q = events_q.filter(Event.ward_code == ward_scope)
        volunteers_q = volunteers_q.filter(Volunteer.ward_code == ward_scope)
        shifts_q = shifts_q.filter(VolunteerShift.ward_code == ward_scope)
        incidents_q = incidents_q.filter(PollingIncident.ward_code == ward_scope)

    all_toles_map = {
        tl.id: tl.short_id
        for tl in db.query(Tole).filter(Tole.tenant_id == tenant_id).all()
    }
    all_stations_map = {
        ps.id: ps.short_id
        for ps in db.query(PollingStation).filter(PollingStation.tenant_id == tenant_id).all()
    }

    # Strictly omit voter records for system_admin per Individual Privacy Act & least privilege
    voters_out = []
    if user.role_id != "system_admin":
        voters_q = db.query(Voter).filter(Voter.tenant_id == tenant_id)
        if ward_scope:
            voters_q = voters_q.filter(Voter.ward_code == ward_scope)
        voters_out = [
            serialize_voter(v, all_stations_map.get(v.polling_station_id, ""))
            for v in voters_q.order_by(Voter.short_id).all()
        ]

    tx_out = []
    ads_out = []
    if user.role_id in ("campaign_manager", "candidate", "finance_officer"):
        tx_out = [
            serialize_transaction(tx)
            for tx in db.query(Transaction)
            .filter(Transaction.tenant_id == tenant_id)
            .order_by(Transaction.date.desc(), Transaction.created_at.desc())
            .all()
        ]
        ads_out = [
            serialize_ad(ad)
            for ad in db.query(PaidAd)
            .filter(PaidAd.tenant_id == tenant_id)
            .order_by(PaidAd.date.desc())
            .all()
        ]

    notices_out = [
        serialize_notice(n)
        for n in db.query(Notice).filter(Notice.tenant_id == tenant_id).order_by(Notice.sent_at.desc()).all()
    ]
    wipes_out = [
        serialize_wipe(w)
        for w in db.query(DeviceWipe).filter(DeviceWipe.tenant_id == tenant_id).all()
    ]
    audits_out = []
    if user.role_id in ("campaign_manager", "system_admin"):
        audits_out = [
            serialize_audit(a)
            for a in db.query(AuditLog)
            .filter(AuditLog.tenant_id == tenant_id)
            .order_by(AuditLog.created_at.desc())
            .limit(200)
            .all()
        ]

    all_volunteers = volunteers_q.order_by(Volunteer.short_id).all()
    vol_map = {
        v.id: v
        for v in db.query(Volunteer).filter(Volunteer.tenant_id == tenant_id).all()
    }

    return {
        "config": serialize_config(tenant),
        "wards": [serialize_ward(w) for w in wards_q.all()],
        "toles": [serialize_tole(tl) for tl in toles_q.order_by(Tole.short_id).all()],
        "pollingStations": [
            serialize_station(ps) for ps in stations_q.order_by(PollingStation.short_id).all()
        ],
        "voters": voters_out,
        "visits": [
            serialize_visit(v, all_toles_map.get(v.tole_id, ""))
            for v in visits_q.order_by(Visit.visited_at.desc()).all()
        ],
        "rejectedVisits": [
            serialize_rejected_visit(rv, all_toles_map.get(rv.tole_id, ""))
            for rv in rejected_q.order_by(RejectedVisit.rejected_at.desc()).all()
        ],
        "issues": [
            serialize_issue(iss)
            for iss in issues_q.order_by(Issue.date.desc(), Issue.short_id).all()
        ],
        "followUps": [
            serialize_follow_up(fu)
            for fu in followups_q.order_by(FollowUp.date.desc()).all()
        ],
        "transactions": tx_out,
        "ads": ads_out,
        "events": [serialize_event(ev) for ev in events_q.order_by(Event.date).all()],
        "volunteers": [serialize_volunteer(v) for v in all_volunteers],
        "shifts": [
            serialize_shift(
                sh,
                vol_map[sh.volunteer_id].short_id if sh.volunteer_id in vol_map else sh.volunteer_id,
                vol_map[sh.volunteer_id].name if sh.volunteer_id in vol_map else "",
            )
            for sh in shifts_q.order_by(VolunteerShift.started_at.desc()).all()
        ],
        "notices": notices_out,
        "incidents": [
            serialize_incident(inc, all_stations_map.get(inc.station_id, ""))
            for inc in incidents_q.all()
        ],
        "pendingDeviceWipes": wipes_out,
        "auditLogs": audits_out,
    }


@router.patch("/campaign/config")
def update_campaign_config(
    payload: CampaignConfigUpdate,
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    updated_fields = []
    if payload.local_level_type is not None:
        tenant.local_level_type = payload.local_level_type
        updated_fields.append("localLevelType")
    if payload.local_level_name_en is not None:
        tenant.local_level_name_en = payload.local_level_name_en
        updated_fields.append("localLevelNameEn")
    if payload.local_level_name_ne is not None:
        tenant.local_level_name_ne = payload.local_level_name_ne
        updated_fields.append("localLevelNameNe")
    if payload.party_name_optional is not None:
        tenant.party_name_optional = payload.party_name_optional
        updated_fields.append("partyNameOptional")
    if payload.mayor_limit is not None:
        tenant.mayor_limit = payload.mayor_limit
        updated_fields.append("mayorLimit")
    if payload.ward_limit is not None:
        tenant.ward_limit = payload.ward_limit
        updated_fields.append("wardLimit")
    if payload.two_factor_enforced is not None:
        tenant.two_factor_enforced = payload.two_factor_enforced
        updated_fields.append("twoFactorEnforced")

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="UPDATE_CAMPAIGN_SETUP",
        record=", ".join(updated_fields) or "no-op",
        clock=clock,
    )
    db.commit()
    db.refresh(tenant)
    return {"config": serialize_config(tenant)}


@router.patch("/wards/{ward_id}/target")
def update_ward_target(
    ward_id: str,
    payload: WardTargetUpdate,
    user: User = Depends(require_roles("campaign_manager")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    ward = (
        db.query(Ward)
        .filter(Ward.tenant_id == tenant_id, Ward.ward_code == ward_id)
        .first()
    )
    if not ward:
        raise HTTPException(status_code=404, detail="Ward not found")

    ward.target_2084_votes = payload.target_2084_votes
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="UPDATE_VOTE_TARGET",
        record=f"{ward.ward_code} → {payload.target_2084_votes}",
        clock=clock,
    )
    db.commit()
    db.refresh(ward)
    return {"ward": serialize_ward(ward)}
