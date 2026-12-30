from __future__ import annotations

from datetime import date, datetime
from typing import List, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, JSONBType


class Issue(Base):
    __tablename__ = "issues"
    __table_args__ = (
        UniqueConstraint("tenant_id", "short_id", name="uq_issues_tenant_short_id"),
        Index("ix_issues_tenant_ward", "tenant_id", "ward_code"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    tole_id: Mapped[str] = mapped_column(String(48), nullable=False)
    topic_en: Mapped[str] = mapped_column(String(200), nullable=False)
    topic_ne: Mapped[str] = mapped_column(String(200), nullable=False)
    summary_en: Mapped[str] = mapped_column(Text, nullable=False)
    count_current: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    count_prev: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="reported")
    priority: Mapped[str] = mapped_column(String(24), nullable=False, default="normal")
    assigned_to: Mapped[str] = mapped_column(String(160), nullable=False, default="Ward Desk")
    escalated_agency: Mapped[str] = mapped_column(String(200), nullable=False, default="Pending Triage")
    manifesto_pledge: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="staff")

    notes: Mapped[List["IssueNote"]] = relationship(
        "IssueNote",
        back_populates="issue",
        cascade="all, delete-orphan",
        order_by="IssueNote.created_at",
    )


class IssueNote(Base):
    __tablename__ = "issue_notes"

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    issue_id: Mapped[str] = mapped_column(
        String(96), ForeignKey("issues.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author: Mapped[str] = mapped_column(String(160), nullable=False)
    time_label: Mapped[str] = mapped_column(String(64), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    issue: Mapped[Issue] = relationship("Issue", back_populates="notes")


class FollowUp(Base):
    __tablename__ = "follow_ups"
    __table_args__ = (
        CheckConstraint("consent_given = true", name="ck_follow_ups_consent_given"),
        Index("ix_follow_ups_tenant_ward", "tenant_id", "ward_code"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    phone: Mapped[str] = mapped_column(String(64), nullable=False)
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    tole_id: Mapped[str] = mapped_column(String(48), nullable=False)
    topic: Mapped[str] = mapped_column(Text, nullable=False)
    consent_given: Mapped[bool] = mapped_column(Boolean, nullable=False)
    consent_text_ne: Mapped[str] = mapped_column(Text, nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="open")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (Index("ix_transactions_tenant_date", "tenant_id", "date"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    type: Mapped[str] = mapped_column(String(24), nullable=False)
    category: Mapped[str] = mapped_column(String(160), nullable=False)
    party: Mapped[str] = mapped_column(String(255), nullable=False)
    method: Mapped[str] = mapped_column(String(24), nullable=False)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    candidate_post: Mapped[str] = mapped_column(String(48), nullable=False)
    receipt_id: Mapped[str] = mapped_column(String(96), nullable=False, default="")
    has_receipt: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class PaidAd(Base):
    __tablename__ = "paid_ads"
    __table_args__ = (Index("ix_paid_ads_tenant_date", "tenant_id", "date"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    platform: Mapped[str] = mapped_column(String(160), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    candidate_post: Mapped[str] = mapped_column(String(48), nullable=False)
    cost: Mapped[int] = mapped_column(Integer, nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    disclosed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (Index("ix_events_tenant_ward", "tenant_id", "ward_code"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    title_en: Mapped[str] = mapped_column(String(255), nullable=False)
    title_ne: Mapped[str] = mapped_column(String(255), nullable=False)
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    tole_id: Mapped[str] = mapped_column(String(48), nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    time: Mapped[str] = mapped_column(String(16), nullable=False)
    headcount: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    permission_status: Mapped[str] = mapped_column(String(160), nullable=False, default="Notified")
    type: Mapped[str] = mapped_column(String(80), nullable=False, default="Corner Meeting")


class Volunteer(Base):
    __tablename__ = "volunteers"
    __table_args__ = (
        UniqueConstraint("tenant_id", "short_id", name="uq_volunteers_tenant_short_id"),
        Index("ix_volunteers_tenant_ward", "tenant_id", "ward_code"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    phone: Mapped[str] = mapped_column(String(48), nullable=False)
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    turf_name: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="active")
    user_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    device_pending_wipe: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_sync_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class VolunteerShift(Base):
    __tablename__ = "volunteer_shifts"
    __table_args__ = (
        UniqueConstraint("tenant_id", "short_id", name="uq_volunteer_shifts_tenant_short_id"),
        Index("ix_volunteer_shifts_tenant_ward", "tenant_id", "ward_code"),
        Index("ix_volunteer_shifts_tenant_volunteer", "tenant_id", "volunteer_id"),
    )

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True
    )
    volunteer_id: Mapped[str] = mapped_column(
        String(96), ForeignKey("volunteers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    tole_id: Mapped[Optional[str]] = mapped_column(String(48), nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), nullable=False)
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=False), nullable=True)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_training: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Notice(Base):
    __tablename__ = "notices"
    __table_args__ = (Index("ix_notices_tenant", "tenant_id"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    message: Mapped[str] = mapped_column(Text, nullable=False)
    channel: Mapped[str] = mapped_column(String(64), nullable=False)
    recipients_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sent_at: Mapped[str] = mapped_column(String(64), nullable=False)


class PollingIncident(Base):
    __tablename__ = "polling_incidents"
    __table_args__ = (Index("ix_incidents_tenant_ward", "tenant_id", "ward_code"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    station_id: Mapped[str] = mapped_column(
        String(96), ForeignKey("polling_stations.id", ondelete="CASCADE"), nullable=False
    )
    ward_code: Mapped[str] = mapped_column(String(16), nullable=False)
    severity: Mapped[str] = mapped_column(String(24), nullable=False, default="medium")
    title: Mapped[str] = mapped_column(Text, nullable=False)
    reported_by: Mapped[str] = mapped_column(String(120), nullable=False, default="Agent (Outside Station)")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="open")
    time: Mapped[str] = mapped_column(String(16), nullable=False)


class DeviceWipe(Base):
    __tablename__ = "device_wipes"
    __table_args__ = (Index("ix_device_wipes_tenant", "tenant_id"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(64), nullable=False)
    target: Mapped[str] = mapped_column(String(255), nullable=False)
    queued_at: Mapped[str] = mapped_column(String(64), nullable=False)
    acknowledged_by_devices: Mapped[List[str]] = mapped_column(JSONBType, nullable=False, default=list)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_logs_tenant_created", "tenant_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    short_id: Mapped[str] = mapped_column(String(48), nullable=False)
    tenant_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=True
    )
    user_label: Mapped[str] = mapped_column(String(160), nullable=False)
    action: Mapped[str] = mapped_column(String(96), nullable=False)
    record: Mapped[str] = mapped_column(Text, nullable=False)
    time_label: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
