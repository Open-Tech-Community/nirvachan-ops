from __future__ import annotations

import time
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.dependencies import (
    api_error,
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
    VolunteerShift,
)
from app.schemas.campaign import (
    OfflineSyncRequest,
    ShiftCheckInRequest,
    ShiftCheckOutRequest,
    VisitCreate,
)
from app.services.compliance import is_timestamp_allowed_in_window
from app.services.serializers import (
    append_audit_log,
    serialize_rejected_visit,
    serialize_shift,
    serialize_tole,
    serialize_visit,
    serialize_wipe,
)

router = APIRouter(prefix="/api/v1", tags=["visits"])


def _resolve_volunteer_for_user(
    db: Session, tenant_id: str, user: User
) -> Optional[Volunteer]:
    vol = (
        db.query(Volunteer)
        .filter(Volunteer.tenant_id == tenant_id, Volunteer.user_id == user.id)
        .first()
    )
    if vol:
        return vol

    name_clean = (user.name_en or "").strip().lower()
    if name_clean:
        vol = (
            db.query(Volunteer)
            .filter(
                Volunteer.tenant_id == tenant_id,
                func.lower(Volunteer.name) == name_clean,
            )
            .first()
        )
        if vol:
            return vol
        if "(" in name_clean:
            base_name = name_clean.split("(", 1)[0].strip()
            vol = (
                db.query(Volunteer)
                .filter(
                    Volunteer.tenant_id == tenant_id,
                    func.lower(Volunteer.name) == base_name,
                )
                .first()
            )
            if vol:
                return vol
    return None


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

    matched_vol = _resolve_volunteer_for_user(db, tenant_id, user)
    if matched_vol:
        matched_vol.last_sync_at = clock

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

    matched_vol = _resolve_volunteer_for_user(db, tenant_id, user)
    if matched_vol:
        matched_vol.last_sync_at = clock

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


@router.get("/volunteers/shifts")
def list_volunteer_shifts(
    ward_id: Optional[str] = Query(default=None, alias="wardId"),
    date_from: Optional[str] = Query(default=None, alias="dateFrom"),
    date_to: Optional[str] = Query(default=None, alias="dateTo"),
    active_only: bool = Query(default=False, alias="activeOnly"),
    user: User = Depends(
        require_roles("campaign_manager", "ward_coordinator", "volunteer", "candidate")
    ),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    scope_ward = enforce_ward_read_scope(user, ward_id)
    vol_map = {
        v.id: v
        for v in db.query(Volunteer).filter(Volunteer.tenant_id == tenant_id).all()
    }

    query = db.query(VolunteerShift).filter(VolunteerShift.tenant_id == tenant_id)
    if scope_ward:
        query = query.filter(VolunteerShift.ward_code == scope_ward)
    if active_only:
        query = query.filter(VolunteerShift.ended_at.is_(None))
    if date_from:
        try:
            dt_from = datetime.fromisoformat(f"{date_from[:10]}T00:00:00")
            query = query.filter(VolunteerShift.started_at >= dt_from)
        except ValueError:
            pass
    if date_to:
        try:
            dt_to = datetime.fromisoformat(f"{date_to[:10]}T23:59:59")
            query = query.filter(VolunteerShift.started_at <= dt_to)
        except ValueError:
            pass

    rows = query.order_by(VolunteerShift.started_at.desc()).all()
    shifts_out = [
        serialize_shift(
            sh,
            vol_map[sh.volunteer_id].short_id if sh.volunteer_id in vol_map else sh.volunteer_id,
            vol_map[sh.volunteer_id].name if sh.volunteer_id in vol_map else "",
        )
        for sh in rows
    ]

    matched_vol = _resolve_volunteer_for_user(db, tenant_id, user)
    active_shift = None
    for sh in rows:
        if sh.ended_at is None and (
            sh.user_id == user.id or (matched_vol and sh.volunteer_id == matched_vol.id)
        ):
            active_shift = serialize_shift(
                sh,
                vol_map[sh.volunteer_id].short_id if sh.volunteer_id in vol_map else sh.volunteer_id,
                vol_map[sh.volunteer_id].name if sh.volunteer_id in vol_map else "",
            )
            break

    return {"shifts": shifts_out, "activeShift": active_shift}


@router.post("/volunteers/shifts/check-in")
def check_in_shift(
    payload: ShiftCheckInRequest,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    enforce_ward_write_scope(user, payload.ward_id)

    vol = _resolve_volunteer_for_user(db, tenant_id, user)
    if not vol:
        # Ensure staff/coordinators without a pre-seeded volunteer row can also log shifts
        count = db.query(Volunteer).filter(Volunteer.tenant_id == tenant_id).count()
        short_id = f"VOL-{count + 1:02d}"
        vol = Volunteer(
            id=f"{tenant_id}:{short_id}",
            short_id=short_id,
            tenant_id=tenant_id,
            name=user.name_en.split("(", 1)[0].strip() or user.name_en,
            phone="—",
            ward_code=payload.ward_id,
            turf_name="Ward Desk",
            status="active",
            user_id=user.id,
            device_pending_wipe=False,
            last_sync_at=clock,
        )
        db.add(vol)
        db.flush()

    existing_open = (
        db.query(VolunteerShift)
        .filter(
            VolunteerShift.tenant_id == tenant_id,
            VolunteerShift.volunteer_id == vol.id,
            VolunteerShift.ended_at.is_(None),
        )
        .first()
    )
    if existing_open:
        raise api_error(
            409,
            "An active field shift is already open for this volunteer.",
            "SHIFT_ALREADY_ACTIVE",
        )

    shift_count = db.query(VolunteerShift).filter(VolunteerShift.tenant_id == tenant_id).count()
    short_id = f"SHF-{shift_count + 1:03d}"
    suffix = str(int(time.time() * 1000))[-4:]
    started_naive = clock.replace(tzinfo=None)

    shift = VolunteerShift(
        id=f"{tenant_id}:{short_id}-{suffix}",
        short_id=short_id,
        tenant_id=tenant_id,
        volunteer_id=vol.id,
        user_id=user.id,
        ward_code=payload.ward_id,
        tole_id=payload.tole_id,
        started_at=started_naive,
        ended_at=None,
        duration_minutes=0,
        is_training=payload.is_training,
    )
    db.add(shift)
    vol.last_sync_at = clock
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="VOLUNTEER_SHIFT_START",
        record=f"{vol.short_id} · {payload.ward_id}" + (f" · {payload.tole_id}" if payload.tole_id else ""),
        clock=clock,
    )
    db.commit()
    db.refresh(shift)
    return {"shift": serialize_shift(shift, vol.short_id, vol.name)}


@router.post("/volunteers/shifts/check-out")
def check_out_shift(
    payload: Optional[ShiftCheckOutRequest] = None,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator", "volunteer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    shift_id = payload.shift_id if payload else None

    query = db.query(VolunteerShift).filter(
        VolunteerShift.tenant_id == tenant_id,
        VolunteerShift.ended_at.is_(None),
    )
    if shift_id and user.role_id in ("campaign_manager", "ward_coordinator"):
        shift = query.filter(VolunteerShift.short_id == shift_id).first()
        if shift and user.role_id == "ward_coordinator":
            enforce_ward_write_scope(user, shift.ward_code)
    else:
        vol = _resolve_volunteer_for_user(db, tenant_id, user)
        if vol:
            shift = query.filter(
                (VolunteerShift.user_id == user.id) | (VolunteerShift.volunteer_id == vol.id)
            ).first()
        else:
            shift = query.filter(VolunteerShift.user_id == user.id).first()

    if not shift:
        raise api_error(404, "No active open shift found to check out.", "NO_ACTIVE_SHIFT")

    ended_naive = clock.replace(tzinfo=None)
    duration_mins = max(1, int((ended_naive - shift.started_at).total_seconds() // 60))
    shift.ended_at = ended_naive
    shift.duration_minutes = duration_mins

    vol = db.get(Volunteer, shift.volunteer_id)
    if vol:
        vol.last_sync_at = clock

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="VOLUNTEER_SHIFT_END",
        record=f"{shift.short_id} · {duration_mins} min ({shift.ward_code})",
        clock=clock,
    )
    db.commit()
    db.refresh(shift)
    return {
        "shift": serialize_shift(
            shift,
            vol.short_id if vol else shift.volunteer_id,
            vol.name if vol else "",
        )
    }
