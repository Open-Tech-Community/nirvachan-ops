from __future__ import annotations

import time
from collections import defaultdict, deque
from datetime import datetime
from typing import Deque, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.dependencies import get_campaign_clock, get_db
from app.models import (
    Event,
    FollowUp,
    Issue,
    PaidAd,
    PollingStation,
    Tenant,
    Tole,
    Transaction,
    Ward,
)
from app.schemas.campaign import PublicIssueCreate
from app.services.seeding import CONSENT_TEXT_NE, DEFAULT_CANDIDATE_PROFILE
from app.services.serializers import (
    append_audit_log,
    serialize_config,
    serialize_event,
    serialize_issue,
)

router = APIRouter(prefix="/api/v1/public", tags=["public"])

# Simple per-IP sliding-window rate limiter for public station lookup (30 req/min)
_LOOKUP_HITS: Dict[str, Deque[float]] = defaultdict(deque)


def _check_lookup_rate_limit(request: Request, max_per_minute: int = 30) -> None:
    ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    q = _LOOKUP_HITS[ip]
    while q and now - q[0] > 60.0:
        q.popleft()
    if len(q) >= max_per_minute:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"detail": "Rate limit exceeded. Please wait a minute.", "code": "RATE_LIMITED"},
        )
    q.append(now)


def _resolve_public_tenant(db: Session, tenant_id: Optional[str]) -> Tenant:
    if tenant_id:
        tenant = db.get(Tenant, tenant_id)
    else:
        tenant = db.query(Tenant).filter(Tenant.status == "active").order_by(Tenant.created_at).first()
    if not tenant:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"detail": "Campaign not found", "code": "TENANT_NOT_FOUND"},
        )
    return tenant


@router.get("/bootstrap")
def public_bootstrap(
    tenant_id: Optional[str] = Query(default=None, alias="tenantId"),
    db: Session = Depends(get_db),
) -> dict:
    tenant = _resolve_public_tenant(db, tenant_id)
    wards = (
        db.query(Ward)
        .filter(Ward.tenant_id == tenant.id)
        .order_by(Ward.number)
        .all()
    )
    events = (
        db.query(Event)
        .filter(Event.tenant_id == tenant.id)
        .order_by(Event.date)
        .all()
    )
    issues = (
        db.query(Issue)
        .filter(Issue.tenant_id == tenant.id)
        .order_by(Issue.count_current.desc())
        .limit(12)
        .all()
    )
    stations = (
        db.query(PollingStation)
        .filter(PollingStation.tenant_id == tenant.id)
        .order_by(PollingStation.short_id)
        .all()
    )

    mayor_expenses = sum(
        tx.amount
        for tx in db.query(Transaction)
        .filter(
            Transaction.tenant_id == tenant.id,
            Transaction.type == "expense",
            Transaction.candidate_post == "Mayor",
        )
        .all()
    )
    ads = db.query(PaidAd).filter(PaidAd.tenant_id == tenant.id).all()
    mayor_ads = sum(ad.cost for ad in ads if ad.candidate_post == "Mayor")
    total_ads_spend = sum(ad.cost for ad in ads)
    mayor_limit = tenant.mayor_limit or 450000
    mayor_limit_pct = round(((mayor_expenses + mayor_ads) / mayor_limit) * 1000) / 10

    cfg = serialize_config(tenant)
    public_cfg = {
        "campaignId": cfg["campaignId"],
        "campaignNameEn": cfg["campaignNameEn"],
        "campaignNameNe": cfg["campaignNameNe"],
        "localLevelType": cfg["localLevelType"],
        "localLevelNameEn": cfg["localLevelNameEn"],
        "localLevelNameNe": cfg["localLevelNameNe"],
        "districtEn": cfg["districtEn"],
        "districtNe": cfg["districtNe"],
        "partyNameOptional": cfg["partyNameOptional"],
        "electionDateAd": cfg["electionDateAd"],
        "mayorLimit": cfg["mayorLimit"],
    }

    return {
        "config": public_cfg,
        "candidateProfile": tenant.candidate_profile or DEFAULT_CANDIDATE_PROFILE,
        "wards": [
            {
                "id": w.ward_code,
                "number": w.number,
                "nameEn": w.name_en,
                "nameNe": w.name_ne,
            }
            for w in wards
        ],
        "pollingStations": [
            {
                "id": ps.short_id,
                "code": ps.code,
                "wardId": ps.ward_code,
                "nameEn": ps.name_en,
                "nameNe": ps.name_ne,
                "lng": ps.lng,
                "lat": ps.lat,
            }
            for ps in stations
        ],
        "events": [serialize_event(ev) for ev in events],
        "issues": [serialize_issue(iss, include_notes=False) for iss in issues],
        "financeSummary": {
            "mayorLimitPct": mayor_limit_pct,
            "mayorLimit": mayor_limit,
            "totalAdsSpend": total_ads_spend,
            "adsCount": len(ads),
        },
        "consentTextNe": CONSENT_TEXT_NE,
    }


@router.get("/station-lookup")
def public_station_lookup(
    request: Request,
    q: str = Query(default=""),
    tenant_id: Optional[str] = Query(default=None, alias="tenantId"),
    db: Session = Depends(get_db),
) -> dict:
    _check_lookup_rate_limit(request)
    query = q.strip()
    if len(query) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "detail": "Search query must be at least 2 characters",
                "code": "QUERY_TOO_SHORT",
            },
        )
    tenant = _resolve_public_tenant(db, tenant_id)
    from app.models import Voter

    like_pat = f"%{query}%"
    voters = (
        db.query(Voter)
        .filter(
            Voter.tenant_id == tenant.id,
            or_(
                Voter.name_en.ilike(like_pat),
                Voter.name_ne.ilike(like_pat),
                Voter.voter_number.ilike(like_pat),
            ),
        )
        .limit(10)
        .all()
    )
    station_map = {
        ps.id: ps
        for ps in db.query(PollingStation).filter(PollingStation.tenant_id == tenant.id).all()
    }

    results = []
    for v in voters:
        ps = station_map.get(v.polling_station_id)
        results.append(
            {
                "id": v.short_id,
                "nameEn": v.name_en,
                "nameNe": v.name_ne,
                "voterNumber": v.voter_number,
                "wardId": v.ward_code,
                "pollingStation": (
                    {
                        "id": ps.short_id,
                        "code": ps.code,
                        "nameEn": ps.name_en,
                        "nameNe": ps.name_ne,
                        "lat": ps.lat,
                        "lng": ps.lng,
                    }
                    if ps
                    else None
                ),
            }
        )
    return {"matches": results}


@router.post("/issues", status_code=status.HTTP_201_CREATED)
def submit_public_issue(
    payload: PublicIssueCreate,
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant = _resolve_public_tenant(db, payload.tenant_id)
    ward = (
        db.query(Ward)
        .filter(Ward.tenant_id == tenant.id, Ward.ward_code == payload.ward_id)
        .first()
    )
    if not ward:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"detail": "Ward not found", "code": "WARD_NOT_FOUND"},
        )

    tole_short = payload.tole_id
    if not tole_short:
        first_tole = (
            db.query(Tole)
            .filter(Tole.tenant_id == tenant.id, Tole.ward_code == ward.ward_code)
            .first()
        )
        tole_short = first_tole.short_id if first_tole else f"{ward.ward_code}-GEN"

    if payload.want_follow_up:
        if not payload.consent_given or not (payload.consent_text_ne or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={
                    "detail": "Explicit Nepali consent is mandatory for follow-up callbacks",
                    "code": "CONSENT_REQUIRED",
                },
            )
        if not (payload.resident_name or "").strip() or not (payload.resident_phone or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={
                    "detail": "Name and phone number are required when requesting follow-up",
                    "code": "FOLLOWUP_CONTACT_REQUIRED",
                },
            )

    issue_count = db.query(Issue).filter(Issue.tenant_id == tenant.id).count()
    issue_short = f"ISS-{issue_count + 1:02d}"
    issue_pk = f"{tenant.id}:{issue_short}"
    issue = Issue(
        id=issue_pk,
        short_id=issue_short,
        tenant_id=tenant.id,
        ward_code=ward.ward_code,
        tole_id=tole_short,
        topic_en="Resident Website Submission",
        topic_ne="वेबसाइटबाट प्राप्त नागरिक सुझाव",
        summary_en=payload.summary_en.strip(),
        count_current=1,
        date=clock.date(),
        status="reported",
        priority="normal",
        assigned_to=f"{ward.coordinator_name} ({ward.ward_code})",
        escalated_agency="Pending Triage",
        manifesto_pledge=False,
        source="public_portal",
    )
    db.add(issue)
    append_audit_log(
        db,
        tenant_id=tenant.id,
        user_label="Public Website Resident",
        action="LOG_CIVIC_ISSUE",
        record=f"{ward.ward_code}/{tole_short}: Public website submission",
        clock=clock,
    )

    created_fu = None
    if payload.want_follow_up:
        fu_count = db.query(FollowUp).filter(FollowUp.tenant_id == tenant.id).count()
        fu_short = f"FU-{fu_count + 1:02d}"
        created_fu = FollowUp(
            id=f"{tenant.id}:{fu_short}",
            short_id=fu_short,
            tenant_id=tenant.id,
            name=payload.resident_name.strip(),
            phone=payload.resident_phone.strip(),
            ward_code=ward.ward_code,
            tole_id=tole_short,
            topic=payload.summary_en.strip(),
            consent_given=True,
            consent_text_ne=payload.consent_text_ne.strip(),
            date=clock.date(),
            status="open",
        )
        db.add(created_fu)
        append_audit_log(
            db,
            tenant_id=tenant.id,
            user_label="Public Website Resident",
            action="RECORD_FOLLOWUP_CONSENT",
            record=f"{ward.ward_code}/{tole_short} (Public Consent recorded)",
            clock=clock,
        )

    db.commit()
    db.refresh(issue)
    return {
        "ok": True,
        "issue": serialize_issue(issue, include_notes=False),
        "followUpRecorded": created_fu is not None,
    }
