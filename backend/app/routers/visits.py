from __future__ import annotations

import time
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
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
from app.models import (
    DeviceWipe,
    RejectedVisit,
    Tenant,
    Tole,
    User,
    Visit,
    Volunteer,
)
from app.schemas.campaign import OfflineSyncRequest, VisitCreate
from app.services.compliance import is_timestamp_allowed_in_window
from app.services.serializers import (
    append_audit_log,
    serialize_rejected_visit,
    serialize_tole,
    serialize_visit,
    serialize_wipe,
)

router = APIRouter(prefix="/api/v1", tags=["visits"])


def _apply_visit_to_tole(tole: Tole, status_val: str, is_training: bool) -> None:
    if is_training:
        return
    if status_val == "met":
        tole.met += 1
    elif status_val == "not_home":
        tole.not_home += 1
    elif status_val == "do_not_visit":
        tole.do_not_visit += 1


@router.get("/visits")
def list_visits(
    tole_id: Optional[str] = Query(default=None, alias="toleId"),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    include_training: bool = Query(default=True, alias="includeTraining"),
    q: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    scope_ward = enforce_ward_read_scope(user, None)
    tole_map = {
        tl.id: tl.short_id
        for tl in db.query(Tole).filter(Tole.tenant_id == tenant_id).all()
    }
    short_to_pk = {v: k for k, v in tole_map.items()}

    query = db.query(Visit).filter(Visit.tenant_id == tenant_id)
    if scope_ward:
        query = query.filter(Visit.ward_code == scope_ward)
    if tole_id and tole_id != "ALL":
        pk = short_to_pk.get(tole_id)
        if pk:
            query = query.filter(Visit.tole_id == pk)
    if status_filter and status_filter != "ALL":
        query = query.filter(Visit.status == status_filter)
    if not include_training:
        query = query.filter(Visit.is_training.is_(False))
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(Visit.house_label.ilike(pat) | Visit.volunteer_name.ilike(pat))

    rows = query.order_by(Visit.visited_at.desc()).all()
    return {"visits": [serialize_visit(v, tole_map.get(v.tole_id, "")) for v in rows]}


@router.post("/visits")
def record_visit(
    payload: VisitCreate,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    enforce_ward_write_scope(user, payload.ward_id)

    tenant = db.get(Tenant, tenant_id)
    tole = (
        db.query(Tole)
        .filter(Tole.tenant_id == tenant_id, Tole.short_id == payload.tole_id)
        .first()
    )
    if not tenant or not tole:
        raise HTTPException(status_code=404, detail="Tole or campaign not found")

    if payload.timestamp:
        ts_str = payload.timestamp[:19]
    else:
        time_part = payload.custom_time or clock.strftime("%H:%M")
        ts_str = f"{clock.date().isoformat()}T{time_part}:00"

    try:
        visited_dt = datetime.fromisoformat(ts_str.replace("Z", ""))
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid visit timestamp")

    house_label = payload.house_label.strip() or f"HH-{int(time.time()) % 900 + 100}"
    short_id = f"VIS-{int(time.time() * 1000) % 1000000}"

    if not payload.is_training:
        check = is_timestamp_allowed_in_window(ts_str, tenant.election_date_ad)
        if not check["ok"]:
            rej = RejectedVisit(
                id=f"{tenant_id}:REJ-{short_id}",
                short_id=short_id,
                tenant_id=tenant_id,
                ward_code=payload.ward_id,
                tole_id=tole.id,
                house_label=house_label,
                status=payload.status,
                volunteer_id=user.id,
                volunteer_name=user.name_en,
                visited_at=visited_dt,
                is_training=False,
                synced=False,
                client_offline_id=payload.client_offline_id,
                rejection_reason=str(check["reason"]),
            )
            db.add(rej)
            append_audit_log(
                db,
                tenant_id=tenant_id,
                user_label=user.name_en,
                action="VISIT_REJECTED_WINDOW",
                record=f"{house_label} ({check['reason']})",
                clock=clock,
            )
            db.commit()
            return {
                "ok": False,
                "rejected": True,
                "reason": check["reason"],
                "rejectedVisit": serialize_rejected_visit(rej, tole.short_id),
            }

    if payload.client_offline_id:
        existing = (
            db.query(Visit)
            .filter(
                Visit.tenant_id == tenant_id,
                Visit.client_offline_id == payload.client_offline_id,
            )
            .first()
        )
        if existing:
            return {
                "ok": True,
                "rejected": False,
                "visit": serialize_visit(existing, tole.short_id),
                "tole": serialize_tole(tole),
            }

    visit = Visit(
        id=f"{tenant_id}:{short_id}",
        short_id=short_id,
        tenant_id=tenant_id,
        ward_code=payload.ward_id,
        tole_id=tole.id,
        house_label=house_label,
        status=payload.status,
        volunteer_id=user.id,
        volunteer_name=user.name_en,
        visited_at=visited_dt,
        is_training=payload.is_training,
        synced=True,
        client_offline_id=payload.client_offline_id,
    )
    db.add(visit)
    _apply_visit_to_tole(tole, payload.status, payload.is_training)

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="RECORD_TRAINING_VISIT" if payload.is_training else "RECORD_VISIT",
        record=f"{house_label} ({payload.status})",
        clock=clock,
    )
    db.commit()
    db.refresh(tole)
    return {
        "ok": True,
        "rejected": False,
        "visit": serialize_visit(visit, tole.short_id),
        "tole": serialize_tole(tole),
    }


@router.post("/sync")
def sync_offline_queue(
    payload: OfflineSyncRequest,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Campaign not found")

    toles_by_short = {
        tl.short_id: tl for tl in db.query(Tole).filter(Tole.tenant_id == tenant_id).all()
    }

    accepted = []
    rejected = []

    for idx, item in enumerate(payload.queued_visits):
        enforce_ward_write_scope(user, item.ward_id)
        tole = toles_by_short.get(item.tole_id)
        if not tole:
            continue

        offline_id = item.client_offline_id
        if offline_id:
            dup = (
                db.query(Visit)
                .filter(Visit.tenant_id == tenant_id, Visit.client_offline_id == offline_id)
                .first()
            )
            if dup:
                accepted.append(serialize_visit(dup, tole.short_id))
                continue

        ts_str = (item.timestamp or f"{clock.date().isoformat()}T{clock.strftime('%H:%M')}:00")[:19]
        try:
            visited_dt = datetime.fromisoformat(ts_str.replace("Z", ""))
        except ValueError:
            visited_dt = clock.replace(tzinfo=None)

        short_id = f"VIS-S-{int(time.time() * 1000) % 100000}-{idx}"
        house_label = item.house_label.strip() or f"HH-{idx + 100}"

        if not item.is_training:
            check = is_timestamp_allowed_in_window(ts_str, tenant.election_date_ad)
            if not check["ok"]:
                rej = RejectedVisit(
                    id=f"{tenant_id}:REJ-{short_id}",
                    short_id=short_id,
                    tenant_id=tenant_id,
                    ward_code=item.ward_id,
                    tole_id=tole.id,
                    house_label=house_label,
                    status=item.status,
                    volunteer_id=user.id,
                    volunteer_name=user.name_en,
                    visited_at=visited_dt,
                    is_training=False,
                    synced=False,
                    client_offline_id=offline_id,
                    rejection_reason=str(check["reason"]),
                )
                db.add(rej)
                rejected.append(serialize_rejected_visit(rej, tole.short_id))
                continue

        visit = Visit(
            id=f"{tenant_id}:{short_id}",
            short_id=short_id,
            tenant_id=tenant_id,
            ward_code=item.ward_id,
            tole_id=tole.id,
            house_label=house_label,
            status=item.status,
            volunteer_id=user.id,
            volunteer_name=user.name_en,
            visited_at=visited_dt,
            is_training=item.is_training,
            synced=True,
            client_offline_id=offline_id,
        )
        db.add(visit)
        _apply_visit_to_tole(tole, item.status, item.is_training)
        accepted.append(serialize_visit(visit, tole.short_id))

    pending_wipes = db.query(DeviceWipe).filter(DeviceWipe.tenant_id == tenant_id).all()
    wipes_out = [serialize_wipe(w) for w in pending_wipes]
    for w in pending_wipes:
        db.delete(w)

    deactivated_vols = (
        db.query(Volunteer)
        .filter(Volunteer.tenant_id == tenant_id, Volunteer.status == "deactivated")
        .all()
    )
    for vol in deactivated_vols:
        vol.device_pending_wipe = False

    summary = (
        f"Synced {len(accepted)} valid, rejected {len(rejected)} window-violating, "
        f"pushed {len(wipes_out)} device wipe(s)."
    )
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="OFFLINE_SYNC_COMPLETE",
        record=summary,
        clock=clock,
    )
    db.commit()

    return {
        "ok": True,
        "accepted": accepted,
        "rejected": rejected,
        "pendingDeviceWipes": wipes_out,
        "updatedToles": [serialize_tole(tl) for tl in toles_by_short.values()],
    }
