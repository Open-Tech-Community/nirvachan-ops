from __future__ import annotations

import time
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.dependencies import (
    enforce_ward_read_scope,
    get_campaign_clock,
    get_current_user,
    get_db,
    require_roles,
    require_tenant_id,
)
from app.models import AuditLog, DeviceWipe, Tenant, User, Volunteer
from app.schemas.campaign import VolunteerCreate
from app.services.backup import create_encrypted_backup
from app.services.compliance import execute_post_results_erasure_for_tenant
from app.services.serializers import (
    append_audit_log,
    serialize_audit,
    serialize_config,
    serialize_volunteer,
    serialize_wipe,
)

router = APIRouter(prefix="/api/v1", tags=["admin-volunteers"])


@router.get("/volunteers")
def list_volunteers(
    ward_id: Optional[str] = Query(default=None, alias="wardId"),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    q: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    scope_ward = enforce_ward_read_scope(user, ward_id)
    query = db.query(Volunteer).filter(Volunteer.tenant_id == tenant_id)
    if scope_ward:
        query = query.filter(Volunteer.ward_code == scope_ward)
    if status_filter and status_filter != "ALL":
        query = query.filter(Volunteer.status == status_filter)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(
            Volunteer.name.ilike(pat)
            | Volunteer.phone.ilike(pat)
            | Volunteer.turf_name.ilike(pat)
        )
    rows = query.order_by(Volunteer.short_id).all()
    return {"volunteers": [serialize_volunteer(v) for v in rows]}


@router.post("/volunteers", status_code=status.HTTP_201_CREATED)
def add_volunteer(
    payload: VolunteerCreate,
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    linked_user_id = None
    if payload.user_id:
        linked_user = (
            db.query(User)
            .filter(User.id == payload.user_id, User.tenant_id == tenant_id)
            .first()
        )
        if not linked_user:
            raise HTTPException(status_code=404, detail="Linked user not found in tenant")
        linked_user_id = linked_user.id

    count = db.query(Volunteer).filter(Volunteer.tenant_id == tenant_id).count()
    short_id = f"VOL-{count + 1:02d}"
    vol = Volunteer(
        id=f"{tenant_id}:{short_id}",
        short_id=short_id,
        tenant_id=tenant_id,
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        ward_code=payload.ward_id,
        turf_name=payload.turf_name.strip(),
        status="active",
        user_id=linked_user_id,
        device_pending_wipe=False,
        last_sync_at=None,
    )
    db.add(vol)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="ONBOARD_VOLUNTEER",
        record=f"{vol.name} ({vol.ward_code} · {vol.turf_name})",
        clock=clock,
    )
    db.commit()
    db.refresh(vol)
    return {"volunteer": serialize_volunteer(vol)}


@router.post("/volunteers/{vol_id}/toggle-status")
def toggle_volunteer_status(
    vol_id: str,
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    vol = (
        db.query(Volunteer)
        .filter(Volunteer.tenant_id == tenant_id, Volunteer.short_id == vol_id)
        .first()
    )
    if not vol:
        raise HTTPException(status_code=404, detail="Volunteer not found")

    next_status = "deactivated" if vol.status == "active" else "active"
    vol.status = next_status
    vol.device_pending_wipe = next_status == "deactivated"

    wipe_out = None
    if next_status == "deactivated":
        wipe_short = f"WIPE-{int(time.time() * 1000) % 100000}"
        wipe = DeviceWipe(
            id=f"{tenant_id}:{wipe_short}",
            short_id=wipe_short,
            tenant_id=tenant_id,
            kind="volunteer_token",
            target=f"{vol.short_id} ({vol.name})",
            queued_at=clock.strftime("%Y-%m-%d %H:%M"),
            acknowledged_by_devices=[],
        )
        db.add(wipe)
        wipe_out = serialize_wipe(wipe)

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="DEACTIVATE_VOLUNTEER" if next_status == "deactivated" else "REACTIVATE_VOLUNTEER",
        record=(
            f"{vol.short_id} {vol.name}"
            + (" (remote sign-out & local wipe queued)" if next_status == "deactivated" else "")
        ),
        clock=clock,
    )
    db.commit()
    db.refresh(vol)
    return {"volunteer": serialize_volunteer(vol), "deviceWipe": wipe_out}


def _bg_backup_task(tenant_id: str, settings: Settings) -> None:
    from app.database import SessionLocal

    bg_db = SessionLocal()
    try:
        create_encrypted_backup(bg_db, settings, tenant_id=tenant_id)
    finally:
        bg_db.close()


@router.post("/admin/backup")
def trigger_manual_backup(
    background_tasks: BackgroundTasks,
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    tenant.last_backup_at = clock
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="ENCRYPTED_BACKUP",
        record=f"Snapshot verified at {clock.strftime('%Y-%m-%dT%H:%M:%SZ')}",
        clock=clock,
    )
    db.commit()
    db.refresh(tenant)

    background_tasks.add_task(_bg_backup_task, tenant_id, settings)
    return {"ok": True, "config": serialize_config(tenant)}


@router.post("/admin/post-results-erasure")
def trigger_post_results_erasure(
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    wipe = execute_post_results_erasure_for_tenant(
        db,
        tenant_id=tenant_id,
        actor_label=user.name_en,
        time_label=clock.strftime("%Y-%m-%d %H:%M"),
    )
    db.commit()
    return {"ok": True, "deviceWipe": serialize_wipe(wipe)}


@router.get("/admin/audit-logs")
def list_audit_logs(
    q: Optional[str] = Query(default=None),
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    query = db.query(AuditLog).filter(AuditLog.tenant_id == tenant_id)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(
            AuditLog.user_label.ilike(pat)
            | AuditLog.action.ilike(pat)
            | AuditLog.record.ilike(pat)
        )
    rows = query.order_by(AuditLog.created_at.desc()).limit(300).all()
    return {"auditLogs": [serialize_audit(a) for a in rows]}
