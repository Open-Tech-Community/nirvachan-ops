from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, JSONBType


class PlatformPlan(Base):
    __tablename__ = "platform_plans"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name_en: Mapped[str] = mapped_column(String(160), nullable=False)
    name_ne: Mapped[str] = mapped_column(String(160), nullable=False)
    monthly_npr: Mapped[int] = mapped_column(Integer, nullable=False)
    max_volunteers: Mapped[int] = mapped_column(Integer, nullable=False)
    sms_included: Mapped[int] = mapped_column(Integer, nullable=False)
    features: Mapped[List[str]] = mapped_column(JSONBType, nullable=False, default=list)


class Tenant(Base):
    __tablename__ = "tenants"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    campaign_name_en: Mapped[str] = mapped_column(String(255), nullable=False)
    campaign_name_ne: Mapped[str] = mapped_column(String(255), nullable=False)
    customer_type: Mapped[str] = mapped_column(String(120), nullable=False, default="Independent Slate")
    local_level_type: Mapped[str] = mapped_column(String(40), nullable=False, default="municipality")
    local_level_name_en: Mapped[str] = mapped_column(String(160), nullable=False)
    local_level_name_ne: Mapped[str] = mapped_column(String(160), nullable=False)
    district_en: Mapped[str] = mapped_column(String(100), nullable=False, default="Kathmandu")
    district_ne: Mapped[str] = mapped_column(String(100), nullable=False, default="काठमाडौँ")
    province: Mapped[str] = mapped_column(String(80), nullable=False, default="Bagmati")
    party_name_optional: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    election_date_ad: Mapped[date] = mapped_column(Date, nullable=False)
    results_date_ad: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    mayor_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=450000)
    ward_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=200000)
    two_factor_enforced: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_backup_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    plan_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("platform_plans.id"), nullable=False, default="municipality"
    )
    monthly_fee_npr: Mapped[int] = mapped_column(Integer, nullable=False, default=14500)
    volunteers_active: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    volunteers_max: Mapped[int] = mapped_column(Integer, nullable=False, default=200)
    sms_used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sms_quota: Mapped[int] = mapped_column(Integer, nullable=False, default=5000)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    billing_status: Mapped[str] = mapped_column(String(32), nullable=False, default="paid")
    contact_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    contact_email: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    isolation_schema: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    candidate_profile: Mapped[Dict[str, Any]] = mapped_column(JSONBType, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    plan: Mapped[PlatformPlan] = relationship("PlatformPlan")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (Index("ix_users_tenant_role", "tenant_id", "role_id"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    tenant_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=True
    )
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    name_en: Mapped[str] = mapped_column(String(160), nullable=False)
    name_ne: Mapped[str] = mapped_column(String(160), nullable=False)
    role_id: Mapped[str] = mapped_column(String(48), nullable=False)
    portal: Mapped[str] = mapped_column(String(24), nullable=False, default="private")
    assigned_ward_id: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    requires_2fa: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    totp_secret: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class PlatformInvoice(Base):
    __tablename__ = "platform_invoices"
    __table_args__ = (Index("ix_platform_invoices_tenant", "tenant_id", "status"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    tenant_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    customer_name: Mapped[str] = mapped_column(String(255), nullable=False)
    plan_name: Mapped[str] = mapped_column(String(160), nullable=False)
    period: Mapped[str] = mapped_column(String(120), nullable=False)
    amount_npr: Mapped[int] = mapped_column(Integer, nullable=False)
    method: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    issued_date: Mapped[date] = mapped_column(Date, nullable=False)
    paid_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    last_reminded_at: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"

    jti: Mapped[str] = mapped_column(String(64), primary_key=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
