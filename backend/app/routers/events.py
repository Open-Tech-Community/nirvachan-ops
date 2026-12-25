from __future__ import annotations

from datetime import date, datetime
from typing import Optional

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.dependencies import (
    enforce_ward_read_scope,
    enforce_ward_write_scope,
    get_campaign_clock,
    get_current_user,
    get_db,
    require_roles,
    require_tenant_id,
)
from app.models import Event, Notice, Tenant, User, Volunteer
from app.schemas.campaign import EventCreate, NoticeCreate
from app.services.compliance import is_timestamp_allowed_in_window
from app.services.serializers import append_audit_log, serialize_event, serialize_notice

router = APIRouter(prefix="/api/v1", tags=["events-notices"])


def _dispatch_sms_webhook(webhook_url: str, message: str, recipients_count: int) -> None:
    if not webhook_url:
        return
    try:
        httpx.post(
            webhook_url,
            json={"message": message, "recipientsCount": recipients_count},
            timeout=5.0,
        )
    except Exception:
        pass


@router.get("/events")
def list_events(
    ward_id: Optional[str] = Query(default=None, alias="wardId"),
    event_type: Optional[str] = Query(default=None, alias="type"),
    q: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    scope_ward = enforce_ward_read_scope(user, ward_id)
    query = db.query(Event).filter(Event.tenant_id == tenant_id)
    if scope_ward:
        query = query.filter(Event.ward_code == scope_ward)
    if event_type and event_type != "ALL":
        query = query.filter(Event.type == event_type)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(Event.title_en.ilike(pat) | Event.title_ne.ilike(pat))

    rows = query.order_by(Event.date).all()
    return {"events": [serialize_event(ev) for ev in rows]}


@router.post("/events", status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreate,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    enforce_ward_write_scope(user, payload.ward_id)
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Campaign not found")

    ts_str = f"{payload.date[:10]}T{payload.time or '10:00'}:00"
    check = is_timestamp_allowed_in_window(ts_str, tenant.election_date_ad)
    if not check["ok"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"detail": f"Event Blocked: {check['reason']}", "code": "WINDOW_VIOLATION"},
        )

    count = db.query(Event).filter(Event.tenant_id == tenant_id).count()
    short_id = f"EVT-{count + 1:02d}"
    ev = Event(
        id=f"{tenant_id}:{short_id}",
        short_id=short_id,
        tenant_id=tenant_id,
        title_en=payload.title_en.strip(),
        title_ne=(payload.title_ne or payload.title_en).strip(),
        ward_code=payload.ward_id,
        tole_id=payload.tole_id,
        date=date.fromisoformat(payload.date[:10]),
        time=payload.time,
        headcount=payload.headcount,
        permission_status=payload.permission_status,
        type=payload.type,
    )
    db.add(ev)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="SCHEDULE_EVENT",
        record=f"{ev.title_en} on {ev.date.isoformat()}",
        clock=clock,
    )
    db.commit()
    db.refresh(ev)
    return {"event": serialize_event(ev)}


@router.get("/notices")
def list_notices(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    rows = (
        db.query(Notice)
        .filter(Notice.tenant_id == tenant_id)
        .order_by(Notice.sent_at.desc())
        .all()
    )
    return {"notices": [serialize_notice(n) for n in rows]}


@router.post("/notices", status_code=status.HTTP_201_CREATED)
def send_volunteer_notice(
    payload: NoticeCreate,
    background_tasks: BackgroundTasks,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    active_count = (
        db.query(Volunteer)
        .filter(Volunteer.tenant_id == tenant_id, Volunteer.status == "active")
        .count()
    )

    count = db.query(Notice).filter(Notice.tenant_id == tenant_id).count()
    short_id = f"NOT-{count + 1:02d}"
    notice = Notice(
        id=f"{tenant_id}:{short_id}",
        short_id=short_id,
        tenant_id=tenant_id,
        message=payload.message.strip(),
        channel=payload.channel.strip(),
        recipients_count=active_count,
        sent_at=clock.strftime("%Y-%m-%d %H:%M"),
    )
    db.add(notice)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="SEND_VOLUNTEER_NOTICE",
        record=f"Sent via {notice.channel} to {active_count} active volunteers (0 voters)",
        clock=clock,
    )
    db.commit()
    db.refresh(notice)

    if settings.SMS_WEBHOOK_URL:
        background_tasks.add_task(
            _dispatch_sms_webhook, settings.SMS_WEBHOOK_URL, notice.message, active_count
        )

    return {"notice": serialize_notice(notice)}
