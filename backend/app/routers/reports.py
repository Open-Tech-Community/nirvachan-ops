from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.dependencies import (
    enforce_ward_read_scope,
    get_campaign_clock,
    get_db,
    require_roles,
    require_tenant_id,
)
from app.models import (
    Event,
    FollowUp,
    Issue,
    PaidAd,
    PollingIncident,
    PollingStation,
    Tenant,
    Tole,
    Transaction,
    User,
    Visit,
    Ward,
)
from app.schemas.campaign import PdfAuditRequest
from app.services.insights import build_campaign_insights
from app.services.serializers import (
    append_audit_log,
    serialize_ad,
    serialize_config,
    serialize_event,
    serialize_follow_up,
    serialize_incident,
    serialize_issue,
    serialize_station,
    serialize_tole,
    serialize_transaction,
    serialize_visit,
    serialize_ward,
)

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])


@router.get("/insights")
def get_report_insights(
    report_type: str = Query(default="all", alias="reportType"),
    ward_id: str = Query(default="ALL", alias="wardId"),
    rating: str = Query(default="ALL"),
    issue_status: str = Query(default="ALL", alias="issueStatus"),
    post: str = Query(default="ALL"),
    date_from: str = Query(default="", alias="dateFrom"),
    date_to: str = Query(default="", alias="dateTo"),
    include_training: bool = Query(default=False, alias="includeTraining"),
    user: User = Depends(
        require_roles(
            "campaign_manager",
            "candidate",
            "ward_coordinator",
            "finance_officer",
            "polling_desk",
        )
    ),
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
        "issues": [
            serialize_issue(iss)
            for iss in db.query(Issue).filter(Issue.tenant_id == tenant_id).all()
        ],
        "followUps": [
            serialize_follow_up(fu)
            for fu in db.query(FollowUp).filter(FollowUp.tenant_id == tenant_id).all()
        ],
        "transactions": [
            serialize_transaction(tx)
            for tx in db.query(Transaction).filter(Transaction.tenant_id == tenant_id).all()
        ],
        "ads": [
            serialize_ad(ad)
            for ad in db.query(PaidAd).filter(PaidAd.tenant_id == tenant_id).all()
        ],
        "events": [
            serialize_event(ev)
            for ev in db.query(Event).filter(Event.tenant_id == tenant_id).all()
        ],
        "incidents": [
            serialize_incident(inc, station_map.get(inc.station_id, ""))
            for inc in db.query(PollingIncident).filter(PollingIncident.tenant_id == tenant_id).all()
        ],
    }

    report = build_campaign_insights(
        state_dict,
        {
            "wardId": effective_ward,
            "rating": rating,
            "issueStatus": issue_status,
            "post": post,
            "dateFrom": date_from,
            "dateTo": date_to,
            "includeTraining": include_training,
        },
        current_date_ad=clock.date().isoformat(),
    )

    if report_type != "all":
        report["insights"] = [
            ins for ins in report["insights"] if ins["category"] == report_type
        ]
    return report


@router.post("/pdf-audit")
def log_pdf_audit(
    payload: PdfAuditRequest,
    user: User = Depends(
        require_roles(
            "campaign_manager",
            "candidate",
            "ward_coordinator",
            "finance_officer",
            "polling_desk",
        )
    ),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action=payload.action,
        record=payload.record,
        clock=clock,
    )
    db.commit()
    return {"ok": True}
