from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.dependencies import (
    ROLES_PERMISSIONS,
    enforce_ward_read_scope,
    get_campaign_clock,
    get_current_user,
    get_db,
    require_tenant_id,
)
from app.models import (
    DeviceWipe,
    Event,
    FollowUp,
    Issue,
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
from app.schemas.campaign import DashboardSummaryOut
from app.services.dashboard_metrics import build_dashboard_summary
from app.services.serializers import (
    serialize_ad,
    serialize_config,
    serialize_event,
    serialize_follow_up,
    serialize_incident,
    serialize_issue,
    serialize_rejected_visit,
    serialize_shift,
    serialize_station,
    serialize_tole,
    serialize_transaction,
    serialize_visit,
    serialize_volunteer,
    serialize_ward,
    serialize_wipe,
)

router = APIRouter(prefix="/api/v1/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummaryOut)
def get_dashboard_summary(
    timeframe: str = Query(default="14d"),
    ward_id: str = Query(default="ALL", alias="wardId"),
    rating: str = Query(default="ALL"),
    include_training: bool = Query(default=False, alias="includeTraining"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    effective_ward = enforce_ward_read_scope(user, ward_id) or "ALL"

    tole_map = {
        tl.id: tl.short_id
        for tl in db.query(Tole).filter(Tole.tenant_id == tenant_id).all()
    }
    station_map = {
        ps.id: ps.short_id
        for ps in db.query(PollingStation).filter(PollingStation.tenant_id == tenant_id).all()
    }
    volunteers_rows = db.query(Volunteer).filter(Volunteer.tenant_id == tenant_id).all()
    vol_map = {v.id: v for v in volunteers_rows}

    tx_out = []
    ads_out = []
    if user.role_id in ("campaign_manager", "candidate", "finance_officer"):
        tx_out = [
            serialize_transaction(tx)
            for tx in db.query(Transaction).filter(Transaction.tenant_id == tenant_id).all()
        ]
        ads_out = [
            serialize_ad(ad)
            for ad in db.query(PaidAd).filter(PaidAd.tenant_id == tenant_id).all()
        ]

    # system_admin receives operational/sync/wipe stats without voter PII
    shifts_rows = db.query(VolunteerShift).filter(VolunteerShift.tenant_id == tenant_id).all()
    shifts_out = [
        serialize_shift(
            sh,
            vol_map[sh.volunteer_id].short_id if sh.volunteer_id in vol_map else sh.volunteer_id,
            vol_map[sh.volunteer_id].name if sh.volunteer_id in vol_map else "",
        )
        for sh in shifts_rows
    ]

    state_dict = {
        "config": serialize_config(tenant),
        "wards": [
            serialize_ward(w)
            for w in db.query(Ward).filter(Ward.tenant_id == tenant_id).order_by(Ward.number).all()
        ],
        "toles": [
            serialize_tole(tl)
            for tl in db.query(Tole).filter(Tole.tenant_id == tenant_id).all()
        ],
        "pollingStations": [
            serialize_station(ps)
            for ps in db.query(PollingStation).filter(PollingStation.tenant_id == tenant_id).all()
        ],
        "visits": [
            serialize_visit(v, tole_map.get(v.tole_id, ""))
            for v in db.query(Visit).filter(Visit.tenant_id == tenant_id).all()
        ],
        "rejectedVisits": [
            serialize_rejected_visit(rv, tole_map.get(rv.tole_id, ""))
            for rv in db.query(RejectedVisit).filter(RejectedVisit.tenant_id == tenant_id).all()
        ],
        "issues": [
            serialize_issue(iss)
            for iss in db.query(Issue).filter(Issue.tenant_id == tenant_id).all()
        ],
        "followUps": [
            serialize_follow_up(fu)
            for fu in db.query(FollowUp).filter(FollowUp.tenant_id == tenant_id).all()
        ],
        "transactions": tx_out,
        "ads": ads_out,
        "events": [
            serialize_event(ev)
            for ev in db.query(Event).filter(Event.tenant_id == tenant_id).all()
        ],
        "volunteers": [serialize_volunteer(v) for v in volunteers_rows],
        "shifts": shifts_out,
        "incidents": [
            serialize_incident(inc, station_map.get(inc.station_id, ""))
            for inc in db.query(PollingIncident).filter(PollingIncident.tenant_id == tenant_id).all()
        ],
        "pendingDeviceWipes": [
            serialize_wipe(w)
            for w in db.query(DeviceWipe).filter(DeviceWipe.tenant_id == tenant_id).all()
        ],
    }

    role_perms = ROLES_PERMISSIONS.get(user.role_id, {"allowedTabs": []})
    return build_dashboard_summary(
        state_dict,
        {
            "timeframe": timeframe,
            "wardId": effective_ward,
            "rating": rating,
            "includeTraining": include_training,
        },
        clock_naive=clock.replace(tzinfo=None),
        role_id=user.role_id,
        allowed_tabs=role_perms.get("allowedTabs", []),
    )
