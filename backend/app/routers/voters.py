from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.dependencies import (
    enforce_ward_read_scope,
    get_campaign_clock,
    get_current_user,
    get_db,
    require_roles,
    require_tenant_id,
)
from app.models import PollingStation, User, Voter, Ward
from app.services.importers import parse_sanitized_voter_csv
from app.services.serializers import (
    append_audit_log,
    serialize_station,
    serialize_voter,
    serialize_ward,
)

router = APIRouter(prefix="/api/v1/voters", tags=["voters"])


@router.get("")
def list_voters(
    ward_id: Optional[str] = Query(default=None, alias="wardId"),
    q: str = Query(default=""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    if user.role_id == "system_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "detail": "System Admin is blocked from viewing voter roll records per privacy policy.",
                "code": "SYSTEM_ADMIN_VOTER_BLOCKED",
            },
        )

    tenant_id = require_tenant_id(user)
    scope_ward = enforce_ward_read_scope(user, ward_id)
    station_map = {
        ps.id: ps.short_id
        for ps in db.query(PollingStation).filter(PollingStation.tenant_id == tenant_id).all()
    }

    query = db.query(Voter).filter(Voter.tenant_id == tenant_id)
    if scope_ward:
        query = query.filter(Voter.ward_code == scope_ward)

    clean_q = q.strip()
    if clean_q:
        pat = f"%{clean_q}%"
        query = query.filter(
            or_(
                Voter.name_en.ilike(pat),
                Voter.name_ne.ilike(pat),
                Voter.voter_number.ilike(pat),
            )
        )
        if len(clean_q) >= 3:
            append_audit_log(
                db,
                tenant_id=tenant_id,
                user_label=user.name_en,
                action="VOTER_LOOKUP_SEARCH",
                record=f'Query "{clean_q}" ({scope_ward or "ALL"})',
                clock=clock,
            )
            db.commit()

    voters = query.order_by(Voter.short_id).all()
    return {
        "voters": [
            serialize_voter(v, station_map.get(v.polling_station_id, "")) for v in voters
        ]
    }


@router.post("/import-csv")
async def import_voters_csv(
    request: Request,
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    csv_text = ""
    content_type = request.headers.get("content-type", "")
    if "multipart/form-data" in content_type:
        form = await request.form()
        upload = form.get("file")
        if upload is not None and hasattr(upload, "read"):
            raw = await upload.read()
            csv_text = raw.decode("utf-8-sig", errors="replace")
        elif "csvText" in form:
            csv_text = str(form.get("csvText") or "")
    else:
        try:
            body = await request.json()
            if isinstance(body, dict):
                csv_text = str(body.get("csvText") or body.get("csv_text") or "")
        except Exception:
            csv_text = ""

    if not csv_text.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"detail": "CSV content is empty", "code": "EMPTY_CSV"},
        )

    tenant_id = require_tenant_id(user)
    wards = [
        serialize_ward(w)
        for w in db.query(Ward).filter(Ward.tenant_id == tenant_id).all()
    ]
    stations_orm = db.query(PollingStation).filter(PollingStation.tenant_id == tenant_id).all()
    stations = [serialize_station(ps) for ps in stations_orm]
    station_short_to_pk = {ps.short_id: ps.id for ps in stations_orm}

    res = parse_sanitized_voter_csv(csv_text, wards, stations)
    if not res["ok"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"detail": res["reason"], "code": "INVALID_VOTER_CSV"},
        )

    existing_numbers = {
        v.voter_number
        for v in db.query(Voter.voter_number).filter(Voter.tenant_id == tenant_id).all()
    }
    added = []
    for item in res["voters"]:
        vnum = item["voterNumber"]
        if vnum in existing_numbers:
            continue
        existing_numbers.add(vnum)
        ps_pk = station_short_to_pk.get(item["pollingStationId"])
        if not ps_pk:
            continue
        db.add(
            Voter(
                id=f"{tenant_id}:{item['id']}",
                short_id=item["id"],
                tenant_id=tenant_id,
                name_en=item["nameEn"],
                name_ne=item["nameNe"],
                voter_number=vnum,
                ward_code=item["wardId"],
                polling_station_id=ps_pk,
            )
        )
        added.append(item)

    stripped_info = (
        f" (stripped disallowed columns: {', '.join(res['strippedColumns'])})"
        if res["strippedColumns"]
        else ""
    )
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="IMPORT_VOTER_ROLL",
        record=f"Imported {len(added)} sanitized voters{stripped_info}",
        clock=clock,
    )
    db.commit()
    return {
        "ok": True,
        "addedCount": len(added),
        "skippedRows": res["skippedRows"],
        "strippedColumns": res["strippedColumns"],
        "voters": added,
    }


@router.post("/{voter_id}/slip-audit")
def log_voter_slip_audit(
    voter_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    if user.role_id == "system_admin":
        raise HTTPException(status_code=403, detail="System Admin cannot access voter records")

    tenant_id = require_tenant_id(user)
    voter = (
        db.query(Voter)
        .filter(Voter.tenant_id == tenant_id, Voter.short_id == voter_id)
        .first()
    )
    if not voter:
        raise HTTPException(status_code=404, detail="Voter not found")

    if user.role_id in ("ward_coordinator", "volunteer") and voter.ward_code != user.assigned_ward_id:
        raise HTTPException(status_code=403, detail="Ward-scoped access denied")

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="PRINT_VOTER_SLIP",
        record=f"Voter {voter.voter_number} ({voter.ward_code})",
        clock=clock,
    )
    db.commit()
    return {"ok": True}
