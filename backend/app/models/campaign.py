from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, JSONBType


class Ward(Base):
    __tablename__ = "wards"
    __table_args__ = (
        UniqueConstraint("tenant_id", "ward_code", name="uq_wards_tenant_code"),
        Index("ix_wards_tenant_code", "tenant_id", "ward_code"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    name_en: Mapped[str] = mapped_column(String(160), nullable=False)
    name_ne: Mapped[str] = mapped_column(String(160), nullable=False)
    coordinator_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    margin_2022: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    winner_2022_votes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    runner_up_2022_votes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    target_2084_votes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    registered_voters: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Tole(Base):
    __tablename__ = "toles"
    __table_args__ = (
        UniqueConstraint("tenant_id", "short_id", name="uq_toles_tenant_short_id"),
        CheckConstraint("team_size >= 1 AND team_size <= 25", name="ck_toles_team_size"),
        Index("ix_toles_tenant_ward", "tenant_id", "ward_code"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    name_en: Mapped[str] = mapped_column(String(160), nullable=False)
    name_ne: Mapped[str] = mapped_column(String(160), nullable=False)
    households_est: Mapped[int] = mapped_column(Integer, nullable=False, default=150)
    met: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    not_home: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    do_not_visit: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    rating: Mapped[str] = mapped_column(String(24), nullable=False, default="contested")
    rated_date: Mapped[date] = mapped_column(Date, nullable=False)
    rated_by: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    turf_team_name: Mapped[str] = mapped_column(String(120), nullable=False, default="Unassigned")
    team_size: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    polygon: Mapped[str] = mapped_column(Text, nullable=False, default="")
    cx: Mapped[int] = mapped_column(Integer, nullable=False, default=400)
    cy: Mapped[int] = mapped_column(Integer, nullable=False, default=250)
    geo_center: Mapped[List[float]] = mapped_column(JSONBType, nullable=False, default=list)
    geo_polygon: Mapped[List[Any]] = mapped_column(JSONBType, nullable=False, default=list)


class PollingStation(Base):
    __tablename__ = "polling_stations"
    __table_args__ = (
        UniqueConstraint("tenant_id", "short_id", name="uq_stations_tenant_short_id"),
        Index("ix_stations_tenant_ward", "tenant_id", "ward_code"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    code: Mapped[str] = mapped_column(String(48), nullable=False)
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    name_en: Mapped[str] = mapped_column(String(200), nullable=False)
    name_ne: Mapped[str] = mapped_column(String(200), nullable=False)
    registered_voters: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    turnout_reported: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    x: Mapped[int] = mapped_column(Integer, nullable=False, default=400)
    y: Mapped[int] = mapped_column(Integer, nullable=False, default=250)
    lng: Mapped[float] = mapped_column(Float, nullable=False, default=85.2769)
    lat: Mapped[float] = mapped_column(Float, nullable=False, default=27.6695)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="normal")
    agent_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    agent_phone: Mapped[str] = mapped_column(String(48), nullable=False, default="")
    relief_agent_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    agent_checked_in: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    muchulka_signed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    counts: Mapped[Dict[str, int]] = mapped_column(JSONBType, nullable=False, default=dict)


class Voter(Base):
    """Privacy-strict voter station lookup table (Individual Privacy Act, 2075).

    Stores ONLY name_en, name_ne, voter_number, ward_code, and polling_station_id.
    Never stores phone, citizenship, DOB, caste, religion, ethnicity, or political profiling.
    """

    __tablename__ = "voters"
    __table_args__ = (
        UniqueConstraint("tenant_id", "voter_number", name="uq_voters_tenant_number"),
        Index("ix_voters_tenant_ward", "tenant_id", "ward_code"),
        Index("ix_voters_tenant_number", "tenant_id", "voter_number"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(64), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    name_en: Mapped[str] = mapped_column(String(200), nullable=False)
    name_ne: Mapped[str] = mapped_column(String(200), nullable=False)
    voter_number: Mapped[str] = mapped_column(String(64), nullable=False)
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    polling_station_id: Mapped[str] = mapped_column(
        String(96), ForeignKey("polling_stations.id", ondelete="CASCADE"), nullable=False
    )


class Visit(Base):
    __tablename__ = "visits"
    __table_args__ = (
        UniqueConstraint("tenant_id", "client_offline_id", name="uq_visits_client_offline_id"),
        Index("ix_visits_tenant_ward", "tenant_id", "ward_code"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(64), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    tole_id: Mapped[str] = mapped_column(
        String(96), ForeignKey("toles.id", ondelete="CASCADE"), nullable=False
    )
    house_label: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    volunteer_id: Mapped[str] = mapped_column(String(64), nullable=False)
    volunteer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    visited_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), nullable=False)
    is_training: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    synced: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    client_offline_id: Mapped[Optional[str]] = mapped_column(String(96), nullable=True)


class RejectedVisit(Base):
    __tablename__ = "rejected_visits"
    __table_args__ = (Index("ix_rejected_visits_tenant_ward", "tenant_id", "ward_code"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(64), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    tole_id: Mapped[str] = mapped_column(
        String(96), ForeignKey("toles.id", ondelete="CASCADE"), nullable=False
    )
    house_label: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    volunteer_id: Mapped[str] = mapped_column(String(64), nullable=False)
    volunteer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    visited_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), nullable=False)
    is_training: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    synced: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    client_offline_id: Mapped[Optional[str]] = mapped_column(String(96), nullable=True)
    rejection_reason: Mapped[str] = mapped_column(Text, nullable=False)
    rejected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
