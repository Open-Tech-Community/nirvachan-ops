from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.dependencies import (
    get_campaign_clock,
    get_db,
    require_roles,
    require_tenant_id,
)
from app.models import PollingIncident, PollingStation, User
from app.schemas.campaign import (
    IncidentCreate,
    IncidentUpdate,
    StationAgentUpdate,
    StationReportUpdate,
    StationTalliesUpdate,
)
from app.services.serializers import append_audit_log, serialize_incident, serialize_station

router = APIRouter(prefix="/api/v1", tags=["polling"])


@router.get("/polling-stations")
def list_polling_stations(
    ward_id: Optional[str] = Query(default=None, alias="wardId"),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    agent_checked_in: Optional[bool] = Query(default=None, alias="agentCheckedIn"),
    user: User = Depends(require_roles("campaign_manager", "candidate", "polling_desk")),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    query = db.query(PollingStation).filter(PollingStation.tenant_id == tenant_id)
    if ward_id and ward_id != "ALL":
        query = query.filter(PollingStation.ward_code == ward_id)
    if status_filter and status_filter != "ALL":
        query = query.filter(PollingStation.status == status_filter)
    if agent_checked_in is not None:
        query = query.filter(PollingStation.agent_checked_in.is_(agent_checked_in))

    stations = query.order_by(PollingStation.short_id).all()
    return {"pollingStations": [serialize_station(ps) for ps in stations]}


@router.patch("/polling-stations/{station_id}/report")
def update_station_report(
    station_id: str,
    payload: StationReportUpdate,
    user: User = Depends(require_roles("campaign_manager", "polling_desk")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    ps = (
        db.query(PollingStation)
        .filter(PollingStation.tenant_id == tenant_id, PollingStation.short_id == station_id)
        .first()
    )
    if not ps:
        raise HTTPException(status_code=404, detail="Polling station not found")

    ps.turnout_reported = payload.turnout_reported
    ps.status = payload.status
    if payload.counts is not None:
        ps.counts = {k: max(0, int(v)) for k, v in payload.counts.items()}

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="UPDATE_POLLING_STATION",
        record=f"{ps.short_id} turnout={payload.turnout_reported}",
        clock=clock,
    )
    db.commit()
    db.refresh(ps)
    return {"pollingStation": serialize_station(ps)}


@router.patch("/polling-stations/{station_id}/tallies")
def update_station_tallies(
    station_id: str,
    payload: StationTalliesUpdate,
    user: User = Depends(require_roles("campaign_manager", "polling_desk")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    ps = (
        db.query(PollingStation)
        .filter(PollingStation.tenant_id == tenant_id, PollingStation.short_id == station_id)
        .first()
    )
    if not ps:
        raise HTTPException(status_code=404, detail="Polling station not found")

    merged = dict(ps.counts or {})
    for k, v in payload.counts.items():
        merged[k] = max(0, int(v))
    ps.counts = merged

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="UPDATE_BALLOT_TALLIES",
        record=f"{ps.short_id} mayor={merged.get('mayor', '-')}",
        clock=clock,
    )
    db.commit()
    db.refresh(ps)
    return {"pollingStation": serialize_station(ps)}


@router.patch("/polling-stations/{station_id}/agent")
def update_station_agent(
    station_id: str,
    payload: StationAgentUpdate,
    user: User = Depends(require_roles("campaign_manager", "polling_desk")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    ps = (
        db.query(PollingStation)
        .filter(PollingStation.tenant_id == tenant_id, PollingStation.short_id == station_id)
        .first()
    )
    if not ps:
        raise HTTPException(status_code=404, detail="Polling station not found")

    changes = []
    if payload.agent_name is not None:
        ps.agent_name = payload.agent_name
        changes.append(f"agentName={payload.agent_name}")
    if payload.agent_phone is not None:
        ps.agent_phone = payload.agent_phone
        changes.append(f"agentPhone={payload.agent_phone}")
    if payload.relief_agent_name is not None:
        ps.relief_agent_name = payload.relief_agent_name
        changes.append(f"reliefAgentName={payload.relief_agent_name}")
    if payload.agent_checked_in is not None:
        ps.agent_checked_in = payload.agent_checked_in
        changes.append(f"agentCheckedIn={payload.agent_checked_in}")
    if payload.muchulka_signed is not None:
        ps.muchulka_signed = payload.muchulka_signed
        changes.append(f"muchulkaSigned={payload.muchulka_signed}")

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="UPDATE_POLLING_AGENT",
        record=f"{ps.short_id} → {', '.join(changes)}",
        clock=clock,
    )
    db.commit()
    db.refresh(ps)
    return {"pollingStation": serialize_station(ps)}


@router.get("/incidents")
def list_incidents(
    ward_id: Optional[str] = Query(default=None, alias="wardId"),
    user: User = Depends(require_roles("campaign_manager", "candidate", "polling_desk")),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    station_map = {
        ps.id: ps.short_id
        for ps in db.query(PollingStation).filter(PollingStation.tenant_id == tenant_id).all()
    }
    query = db.query(PollingIncident).filter(PollingIncident.tenant_id == tenant_id)
    if ward_id and ward_id != "ALL":
        query = query.filter(PollingIncident.ward_code == ward_id)
    rows = query.all()
    return {
        "incidents": [
            serialize_incident(inc, station_map.get(inc.station_id, "")) for inc in rows
        ]
    }


@router.post("/incidents", status_code=status.HTTP_201_CREATED)
def create_incident(
    payload: IncidentCreate,
    user: User = Depends(require_roles("campaign_manager", "polling_desk")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    ps = (
        db.query(PollingStation)
        .filter(PollingStation.tenant_id == tenant_id, PollingStation.short_id == payload.station_id)
        .first()
    )
    if not ps:
        raise HTTPException(status_code=404, detail="Polling station not found")

    count = db.query(PollingIncident).filter(PollingIncident.tenant_id == tenant_id).count()
    short_id = f"INC-{count + 1:02d}"
    inc = PollingIncident(
        id=f"{tenant_id}:{short_id}",
        short_id=short_id,
        tenant_id=tenant_id,
        station_id=ps.id,
        ward_code=payload.ward_id,
        severity=payload.severity,
        title=payload.title.strip(),
        reported_by="Agent (Outside Station)",
        status="open",
        time=clock.strftime("%H:%M"),
    )
    db.add(inc)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="LOG_POLLING_INCIDENT",
        record=f"{ps.short_id} [{payload.severity}]: {inc.title}",
        clock=clock,
    )
    db.commit()
    db.refresh(inc)
    return {"incident": serialize_incident(inc, ps.short_id)}


@router.patch("/incidents/{incident_id}")
def update_incident(
    incident_id: str,
    payload: IncidentUpdate,
    user: User = Depends(require_roles("campaign_manager", "polling_desk")),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    inc = (
        db.query(PollingIncident)
        .filter(PollingIncident.tenant_id == tenant_id, PollingIncident.short_id == incident_id)
        .first()
    )
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")

    inc.status = payload.status
    db.commit()
    db.refresh(inc)
    ps = db.get(PollingStation, inc.station_id)
    return {"incident": serialize_incident(inc, ps.short_id if ps else "")}
