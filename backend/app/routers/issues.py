from __future__ import annotations

import time
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.dependencies import (
    enforce_ward_read_scope,
    enforce_ward_write_scope,
    get_campaign_clock,
    get_current_user,
    get_db,
    require_roles,
    require_tenant_id,
)
from app.models import DeviceWipe, FollowUp, Issue, IssueNote, User, Ward
from app.schemas.campaign import (
    FollowUpCreate,
    FollowUpUpdate,
    IssueCreate,
    IssueNoteCreate,
    IssueUpdate,
)
from app.services.serializers import (
    append_audit_log,
    serialize_follow_up,
    serialize_issue,
    serialize_wipe,
)

router = APIRouter(prefix="/api/v1", tags=["issues"])


@router.get("/issues")
def list_issues(
    ward_id: Optional[str] = Query(default=None, alias="wardId"),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    priority: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    scope_ward = enforce_ward_read_scope(user, ward_id)
    query = db.query(Issue).filter(Issue.tenant_id == tenant_id)
    if scope_ward:
        query = query.filter(Issue.ward_code == scope_ward)
    if status_filter and status_filter != "ALL":
        query = query.filter(Issue.status == status_filter)
    if priority and priority != "ALL":
        query = query.filter(Issue.priority == priority)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(
            Issue.topic_en.ilike(pat)
            | Issue.topic_ne.ilike(pat)
            | Issue.summary_en.ilike(pat)
        )
    rows = query.order_by(Issue.date.desc(), Issue.short_id).all()
    return {"issues": [serialize_issue(iss) for iss in rows]}


@router.post("/issues", status_code=status.HTTP_201_CREATED)
def create_issue(
    payload: IssueCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    enforce_ward_write_scope(user, payload.ward_id)

    ward = (
        db.query(Ward)
        .filter(Ward.tenant_id == tenant_id, Ward.ward_code == payload.ward_id)
        .first()
    )
    assigned = f"{ward.coordinator_name} ({payload.ward_id})" if ward else "Ward Desk"

    count = db.query(Issue).filter(Issue.tenant_id == tenant_id).count()
    short_id = f"ISS-{count + 1:02d}"
    iss_pk = f"{tenant_id}:{short_id}"
    issue = Issue(
        id=iss_pk,
        short_id=short_id,
        tenant_id=tenant_id,
        ward_code=payload.ward_id,
        tole_id=payload.tole_id,
        topic_en=payload.topic_en.strip(),
        topic_ne=(payload.topic_ne or payload.topic_en).strip(),
        summary_en=payload.summary_en.strip(),
        count_current=1,
        date=clock.date(),
        status="reported",
        priority=payload.priority,
        assigned_to=assigned,
        escalated_agency="Pending Triage",
        manifesto_pledge=False,
        source="staff",
    )
    db.add(issue)
    note_short = f"N-{int(time.time() * 1000) % 10000}"
    db.add(
        IssueNote(
            id=f"{iss_pk}:{note_short}",
            short_id=note_short,
            issue_id=iss_pk,
            author=user.name_en,
            time_label=clock.strftime("%Y-%m-%d %H:%M"),
            text="Logged from ground / resident intake.",
        )
    )
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="LOG_CIVIC_ISSUE",
        record=f"{payload.ward_id}/{payload.tole_id}: {payload.topic_en}",
        clock=clock,
    )
    db.commit()
    db.refresh(issue)
    return {"issue": serialize_issue(issue)}


@router.patch("/issues/{issue_id}")
def update_issue(
    issue_id: str,
    payload: IssueUpdate,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    issue = (
        db.query(Issue)
        .filter(Issue.tenant_id == tenant_id, Issue.short_id == issue_id)
        .first()
    )
    if not issue:
        raise HTTPException(status_code=404, detail="Issue not found")

    enforce_ward_write_scope(user, issue.ward_code)

    changes = []
    if payload.status is not None:
        issue.status = payload.status
        changes.append(f"status={payload.status}")
    if payload.priority is not None:
        issue.priority = payload.priority
        changes.append(f"priority={payload.priority}")
    if payload.assigned_to is not None:
        issue.assigned_to = payload.assigned_to
        changes.append(f"assignedTo={payload.assigned_to}")
    if payload.escalated_agency is not None:
        issue.escalated_agency = payload.escalated_agency
        changes.append(f"escalatedAgency={payload.escalated_agency}")
    if payload.manifesto_pledge is not None:
        issue.manifesto_pledge = payload.manifesto_pledge
        changes.append(f"manifestoPledge={payload.manifesto_pledge}")

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="UPDATE_GROUND_ISSUE",
        record=f"{issue.short_id} → {', '.join(changes)}",
        clock=clock,
    )
    db.commit()
    db.refresh(issue)
    return {"issue": serialize_issue(issue)}


@router.post("/issues/{issue_id}/notes")
def add_issue_note(
    issue_id: str,
    payload: IssueNoteCreate,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    issue = (
        db.query(Issue)
        .filter(Issue.tenant_id == tenant_id, Issue.short_id == issue_id)
        .first()
    )
    if not issue:
        raise HTTPException(status_code=404, detail="Issue not found")

    enforce_ward_write_scope(user, issue.ward_code)
    note_short = f"N-{int(time.time() * 1000) % 100000}"
    db.add(
        IssueNote(
            id=f"{issue.id}:{note_short}",
            short_id=note_short,
            issue_id=issue.id,
            author=user.name_en,
            time_label=clock.strftime("%Y-%m-%d %H:%M"),
            text=payload.text.strip(),
        )
    )
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="ADD_ISSUE_FIELD_NOTE",
        record=f"{issue.short_id}: {payload.text.strip()[:60]}",
        clock=clock,
    )
    db.commit()
    db.refresh(issue)
    return {"issue": serialize_issue(issue)}


@router.post("/issues/{issue_id}/mention")
def increment_issue_mention(
    issue_id: str,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    issue = (
        db.query(Issue)
        .filter(Issue.tenant_id == tenant_id, Issue.short_id == issue_id)
        .first()
    )
    if not issue:
        raise HTTPException(status_code=404, detail="Issue not found")

    enforce_ward_write_scope(user, issue.ward_code)
    issue.count_current += 1
    db.commit()
    db.refresh(issue)
    return {"issue": serialize_issue(issue)}


@router.get("/follow-ups")
def list_follow_ups(
    ward_id: Optional[str] = Query(default=None, alias="wardId"),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    q: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    scope_ward = enforce_ward_read_scope(user, ward_id)
    query = db.query(FollowUp).filter(FollowUp.tenant_id == tenant_id)
    if scope_ward:
        query = query.filter(FollowUp.ward_code == scope_ward)
    if status_filter and status_filter != "ALL":
        query = query.filter(FollowUp.status == status_filter)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(FollowUp.name.ilike(pat) | FollowUp.topic.ilike(pat))

    rows = query.order_by(FollowUp.date.desc(), FollowUp.short_id).all()
    return {"followUps": [serialize_follow_up(f) for f in rows]}


@router.post("/follow-ups", status_code=status.HTTP_201_CREATED)
def create_follow_up(
    payload: FollowUpCreate,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    if not payload.consent_given or not payload.consent_text_ne.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "detail": "Resident consent in Nepali is mandatory before recording follow-up contact details.",
                "code": "CONSENT_REQUIRED",
            },
        )

    tenant_id = require_tenant_id(user)
    enforce_ward_write_scope(user, payload.ward_id)

    count = db.query(FollowUp).filter(FollowUp.tenant_id == tenant_id).count()
    short_id = f"FU-{count + 1:02d}"
    fu = FollowUp(
        id=f"{tenant_id}:{short_id}-{int(time.time() * 1000) % 10000}",
        short_id=short_id,
        tenant_id=tenant_id,
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        ward_code=payload.ward_id,
        tole_id=payload.tole_id,
        topic=payload.topic.strip(),
        consent_given=True,
        consent_text_ne=payload.consent_text_ne.strip(),
        date=clock.date(),
        status="open",
    )
    db.add(fu)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="RECORD_FOLLOWUP_CONSENT",
        record=f"{payload.ward_id}/{payload.tole_id} (Consent recorded)",
        clock=clock,
    )
    db.commit()
    db.refresh(fu)
    return {"followUp": serialize_follow_up(fu)}


@router.patch("/follow-ups/{follow_up_id}")
def update_follow_up(
    follow_up_id: str,
    payload: FollowUpUpdate,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    fu = (
        db.query(FollowUp)
        .filter(FollowUp.tenant_id == tenant_id, FollowUp.short_id == follow_up_id)
        .first()
    )
    if not fu:
        raise HTTPException(status_code=404, detail="Follow-up record not found")

    enforce_ward_write_scope(user, fu.ward_code)
    fu.status = payload.status
    db.commit()
    db.refresh(fu)
    return {"followUp": serialize_follow_up(fu)}


@router.delete("/follow-ups/{follow_up_id}")
def delete_follow_up(
    follow_up_id: str,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    fu = (
        db.query(FollowUp)
        .filter(FollowUp.tenant_id == tenant_id, FollowUp.short_id == follow_up_id)
        .first()
    )
    if not fu:
        raise HTTPException(status_code=404, detail="Follow-up record not found")

    enforce_ward_write_scope(user, fu.ward_code)
    target_desc = f"{fu.short_id} ({fu.ward_code}/{fu.tole_id})"
    db.delete(fu)

    wipe_short = f"WIPE-{int(time.time() * 1000) % 100000}"
    wipe = DeviceWipe(
        id=f"{tenant_id}:{wipe_short}",
        short_id=wipe_short,
        tenant_id=tenant_id,
        kind="follow_up_erasure",
        target=target_desc,
        queued_at=clock.strftime("%Y-%m-%d %H:%M"),
        acknowledged_by_devices=[],
    )
    db.add(wipe)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="DATA_ERASURE_REQUEST",
        record=f"Deleted follow-up {follow_up_id}; device wipe queued for next sync",
        clock=clock,
    )
    db.commit()
    return {"ok": True, "deviceWipe": serialize_wipe(wipe)}
