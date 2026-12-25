from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete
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
from app.models import Tole, User, Ward
from app.schemas.campaign import (
    GeoJsonImportRequest,
    ToleCreate,
    ToleRatingUpdate,
    ToleTurfUpdate,
)
from app.services.importers import build_geo_polygon_ring, parse_geojson_toles
from app.services.serializers import append_audit_log, serialize_tole, serialize_ward

router = APIRouter(prefix="/api/v1/toles", tags=["toles"])

KIRTIPUR_CENTER = [85.2769, 27.6695]


@router.get("")
def list_toles(
    ward_id: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    scope_ward = enforce_ward_read_scope(user, ward_id)
    q = db.query(Tole).filter(Tole.tenant_id == tenant_id)
    if scope_ward:
        q = q.filter(Tole.ward_code == scope_ward)
    return {"toles": [serialize_tole(tl) for tl in q.order_by(Tole.short_id).all()]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_tole(
    payload: ToleCreate,
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    ward = (
        db.query(Ward)
        .filter(Ward.tenant_id == tenant_id, Ward.ward_code == payload.ward_id)
        .first()
    )
    if not ward:
        raise HTTPException(status_code=404, detail="Ward not found")

    existing_toles = db.query(Tole).filter(Tole.tenant_id == tenant_id).all()
    idx = len(existing_toles)
    col = idx % 3
    row = (idx // 3) % 3
    x = 60 + col * 240
    y = 60 + row * 130

    ward_toles = [tl for tl in existing_toles if tl.ward_code == payload.ward_id and tl.geo_center]
    if payload.lng is not None:
        base_lng = payload.lng
    elif ward_toles:
        base_lng = ward_toles[0].geo_center[0] + (len(ward_toles) % 3) * 0.0036 - 0.0018
    else:
        base_lng = KIRTIPUR_CENTER[0] + ((idx % 3) - 1) * 0.004

    if payload.lat is not None:
        base_lat = payload.lat
    elif ward_toles:
        base_lat = ward_toles[0].geo_center[1] + (len(ward_toles) // 3 + 1) * 0.0032
    else:
        base_lat = KIRTIPUR_CENTER[1] + (row - 1) * 0.0035

    center_lng = round(float(base_lng), 5)
    center_lat = round(float(base_lat), 5)
    short_id = f"T{idx + 701}"

    tole = Tole(
        id=f"{tenant_id}:{short_id}",
        short_id=short_id,
        tenant_id=tenant_id,
        ward_code=payload.ward_id,
        name_en=payload.name_en.strip(),
        name_ne=(payload.name_ne or payload.name_en).strip(),
        households_est=payload.households_est,
        met=0,
        not_home=0,
        do_not_visit=0,
        rating="contested",
        rated_date=clock.date(),
        rated_by=user.name_en,
        turf_team_name="Unassigned",
        team_size=10,
        polygon=f"{x},{y} {x + 110},{y} {x + 110},{y + 80} {x},{y + 80}",
        cx=x + 55,
        cy=y + 40,
        geo_center=[center_lng, center_lat],
        geo_polygon=build_geo_polygon_ring(center_lng, center_lat),
    )
    db.add(tole)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="SETUP_ADD_TOLE",
        record=f"{short_id} {tole.name_en} ({tole.ward_code})",
        clock=clock,
    )
    db.commit()
    db.refresh(tole)
    return {"tole": serialize_tole(tole)}


@router.patch("/{tole_id}/rating")
def update_tole_rating(
    tole_id: str,
    payload: ToleRatingUpdate,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    tole = (
        db.query(Tole)
        .filter(Tole.tenant_id == tenant_id, Tole.short_id == tole_id)
        .first()
    )
    if not tole:
        raise HTTPException(status_code=404, detail="Tole not found")

    enforce_ward_write_scope(user, tole.ward_code)
    tole.rating = payload.rating
    tole.rated_date = clock.date()
    tole.rated_by = user.name_en

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="UPDATE_TOLE_RATING",
        record=f"{tole.short_id} {tole.name_en} → {payload.rating}",
        clock=clock,
    )
    db.commit()
    db.refresh(tole)
    return {"tole": serialize_tole(tole)}


@router.patch("/{tole_id}/turf")
def assign_tole_turf(
    tole_id: str,
    payload: ToleTurfUpdate,
    user: User = Depends(require_roles("campaign_manager", "ward_coordinator")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    if payload.team_size < 1 or payload.team_size > 25:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "detail": "Code of Conduct Rule: Door-to-door turf teams must be between 1 and 25 volunteers.",
                "code": "TURF_SIZE_LIMIT",
            },
        )

    tenant_id = require_tenant_id(user)
    tole = (
        db.query(Tole)
        .filter(Tole.tenant_id == tenant_id, Tole.short_id == tole_id)
        .first()
    )
    if not tole:
        raise HTTPException(status_code=404, detail="Tole not found")

    enforce_ward_write_scope(user, tole.ward_code)
    tole.turf_team_name = payload.turf_team_name.strip()
    tole.team_size = payload.team_size

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="ASSIGN_TURF",
        record=f"{tole.short_id} → {tole.turf_team_name} ({tole.team_size} volunteers)",
        clock=clock,
    )
    db.commit()
    db.refresh(tole)
    return {"tole": serialize_tole(tole)}


@router.post("/import-geojson")
def import_geojson_toles(
    payload: GeoJsonImportRequest,
    user: User = Depends(require_roles("campaign_manager", "system_admin")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    wards = [
        serialize_ward(w)
        for w in db.query(Ward).filter(Ward.tenant_id == tenant_id).all()
    ]
    existing_count = 0 if payload.replace_existing else db.query(Tole).filter(Tole.tenant_id == tenant_id).count()

    parsed = parse_geojson_toles(
        payload.geojson,
        wards,
        rated_date=clock.date().isoformat(),
        rated_by=user.name_en,
        existing_count=existing_count,
    )
    if not parsed["ok"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"detail": parsed["reason"], "code": "INVALID_GEOJSON"},
        )

    if payload.replace_existing:
        db.execute(delete(Tole).where(Tole.tenant_id == tenant_id))

    created = []
    for item in parsed["toles"]:
        row = Tole(
            id=f"{tenant_id}:{item['id']}",
            short_id=item["id"],
            tenant_id=tenant_id,
            ward_code=item["wardId"],
            name_en=item["nameEn"],
            name_ne=item["nameNe"],
            households_est=item["householdsEst"],
            met=0,
            not_home=0,
            do_not_visit=0,
            rating=item["rating"],
            rated_date=clock.date(),
            rated_by=user.name_en,
            turf_team_name=item["turfTeamName"],
            team_size=item["teamSize"],
            polygon=item["polygon"],
            cx=item["cx"],
            cy=item["cy"],
            geo_center=item["geoCenter"],
            geo_polygon=item["geoPolygon"],
        )
        db.add(row)
        created.append(item)

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="IMPORT_GEOJSON_TOLES",
        record=f"{'Replaced with' if payload.replace_existing else 'Added'} {len(created)} GeoJSON tole(s)",
        clock=clock,
    )
    db.commit()
    return {"ok": True, "toles": created, "replaceExisting": payload.replace_existing}
