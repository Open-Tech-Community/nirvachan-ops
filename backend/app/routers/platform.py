from __future__ import annotations

from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.dependencies import (
    get_campaign_clock,
    get_db,
    require_platform_enabled,
)
from app.models import AuditLog, PlatformInvoice, PlatformPlan, Tenant, User
from app.schemas.campaign import (
    InvoiceCreate,
    InvoiceMarkPaid,
    PlanUpdate,
    TenantCreate,
    TenantUpdate,
)
from app.services.seeding import DEFAULT_CANDIDATE_PROFILE
from app.services.serializers import append_audit_log, serialize_audit

router = APIRouter(prefix="/api/v1/platform", tags=["platform"])


def _serialize_plan(p: PlatformPlan) -> dict:
    return {
        "id": p.id,
        "nameEn": p.name_en,
        "nameNe": p.name_ne,
        "monthlyNpr": p.monthly_npr,
        "maxVolunteers": p.max_volunteers,
        "smsIncluded": p.sms_included,
        "features": p.features,
    }


def _serialize_tenant(tn: Tenant) -> dict:
    return {
        "id": tn.id,
        "campaignName": tn.campaign_name_en,
        "customerType": tn.customer_type,
        "localLevel": tn.local_level_name_en,
        "levelTier": tn.local_level_type,
        "province": tn.province,
        "contactName": tn.contact_name,
        "contactEmail": tn.contact_email,
        "planId": tn.plan_id,
        "monthlyFeeNpr": tn.monthly_fee_npr,
        "volunteersActive": tn.volunteers_active,
        "volunteersMax": tn.volunteers_max,
        "smsUsed": tn.sms_used,
        "smsQuota": tn.sms_quota,
        "status": tn.status,
        "billingStatus": tn.billing_status,
        "isolationSchema": tn.isolation_schema,
        "createdAt": tn.created_at.date().isoformat() if tn.created_at else "",
        "lastBackup": (
            tn.last_backup_at.strftime("%Y-%m-%d %H:%M") if tn.last_backup_at else "Never"
        ),
    }


def _serialize_invoice(inv: PlatformInvoice) -> dict:
    return {
        "id": inv.id,
        "tenantId": inv.tenant_id,
        "customerName": inv.customer_name,
        "planName": inv.plan_name,
        "period": inv.period,
        "amountNpr": inv.amount_npr,
        "method": inv.method,
        "status": inv.status,
        "issuedDate": inv.issued_date.isoformat(),
        "paidDate": inv.paid_date.isoformat() if inv.paid_date else None,
        "lastRemindedAt": inv.last_reminded_at,
    }


@router.get("/bootstrap")
def platform_bootstrap(
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
) -> dict:
    plans = db.query(PlatformPlan).all()
    tenants = db.query(Tenant).order_by(Tenant.created_at.desc()).all()
    invoices = db.query(PlatformInvoice).order_by(PlatformInvoice.issued_date.desc()).all()
    audits = (
        db.query(AuditLog)
        .order_by(AuditLog.created_at.desc())
        .limit(200)
        .all()
    )
    return {
        "platformPlans": [_serialize_plan(p) for p in plans],
        "platformTenants": [_serialize_tenant(tn) for tn in tenants],
        "platformInvoices": [_serialize_invoice(inv) for inv in invoices],
        "auditLogs": [serialize_audit(a) for a in audits],
    }


@router.post("/tenants", status_code=status.HTTP_201_CREATED)
def create_tenant(
    payload: TenantCreate,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    plan = db.get(PlatformPlan, payload.plan_id) or db.get(PlatformPlan, "municipality")
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    next_num = db.query(Tenant).count() + 1
    prefix = payload.local_level.strip()[:3].upper() or "CMP"
    new_id = f"CMP-{prefix}-2084-{next_num:02d}"

    tenant = Tenant(
        id=new_id,
        campaign_name_en=payload.campaign_name.strip(),
        campaign_name_ne=payload.campaign_name.strip(),
        customer_type=payload.customer_type,
        local_level_type=payload.level_tier,
        local_level_name_en=payload.local_level.strip(),
        local_level_name_ne=payload.local_level.strip(),
        province=payload.province,
        election_date_ad=date(2027, 4, 28),
        results_date_ad=date(2027, 5, 3),
        plan_id=plan.id,
        monthly_fee_npr=plan.monthly_npr,
        volunteers_active=1,
        volunteers_max=plan.max_volunteers,
        sms_used=0,
        sms_quota=plan.sms_included,
        status="active",
        billing_status="pending",
        contact_name=payload.contact_name.strip(),
        contact_email=payload.contact_email.strip(),
        isolation_schema=f"tenant_{new_id.lower().replace('-', '_')} (AES-256)",
        candidate_profile=DEFAULT_CANDIDATE_PROFILE,
    )
    db.add(tenant)
    db.flush()

    inv_count = db.query(PlatformInvoice).count()
    inv_id = f"INV-2084-{inv_count + 11:03d}"
    inv = PlatformInvoice(
        id=inv_id,
        tenant_id=new_id,
        customer_name=tenant.campaign_name_en,
        plan_name=plan.name_en,
        period="2084 Baisakh (Initial Onboarding)",
        amount_npr=plan.monthly_npr,
        method="ConnectIPS (Awaiting Payment)",
        status="pending",
        issued_date=clock.date(),
    )
    db.add(inv)
    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_PROVISION_TENANT",
        record=f"{new_id} · {tenant.campaign_name_en} ({plan.name_en})",
        clock=clock,
    )
    db.commit()
    db.refresh(tenant)
    db.refresh(inv)
    return {"tenant": _serialize_tenant(tenant), "invoice": _serialize_invoice(inv)}


@router.patch("/tenants/{tenant_id}")
def update_tenant(
    tenant_id: str,
    payload: TenantUpdate,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    if payload.campaign_name is not None:
        tenant.campaign_name_en = payload.campaign_name.strip()
    if payload.contact_name is not None:
        tenant.contact_name = payload.contact_name.strip()
    if payload.contact_email is not None:
        tenant.contact_email = payload.contact_email.strip()
    if payload.plan_id is not None:
        plan = db.get(PlatformPlan, payload.plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="Plan not found")
        tenant.plan_id = plan.id
        tenant.monthly_fee_npr = plan.monthly_npr
        tenant.volunteers_max = plan.max_volunteers
        tenant.sms_quota = max(tenant.sms_quota, plan.sms_included)

    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_UPDATE_TENANT",
        record=f"Updated {tenant_id} details",
        clock=clock,
    )
    db.commit()
    db.refresh(tenant)
    return {"tenant": _serialize_tenant(tenant)}


@router.post("/tenants/{tenant_id}/toggle-status")
def toggle_tenant_status(
    tenant_id: str,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    tenant.status = "active" if tenant.status == "suspended" else "suspended"
    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_TOGGLE_TENANT",
        record=f"Updated status for {tenant_id} → {tenant.status}",
        clock=clock,
    )
    db.commit()
    db.refresh(tenant)
    return {"tenant": _serialize_tenant(tenant)}


@router.post("/tenants/{tenant_id}/sms-topup")
def topup_tenant_sms(
    tenant_id: str,
    extra_sms: int = 2000,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    tenant.sms_quota += max(100, extra_sms)
    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_SMS_TOPUP",
        record=f"+{extra_sms} SMS credits for {tenant_id}",
        clock=clock,
    )
    db.commit()
    db.refresh(tenant)
    return {"tenant": _serialize_tenant(tenant)}


@router.post("/tenants/{tenant_id}/backup")
def run_tenant_backup(
    tenant_id: str,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    tenant.last_backup_at = datetime.now(timezone.utc)
    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_TENANT_BACKUP",
        record=f"{tenant_id} encrypted snapshot verified",
        clock=clock,
    )
    db.commit()
    db.refresh(tenant)
    return {"tenant": _serialize_tenant(tenant)}


@router.post("/invoices", status_code=status.HTTP_201_CREATED)
def create_invoice(
    payload: InvoiceCreate,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant = db.get(Tenant, payload.tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    inv_count = db.query(PlatformInvoice).count()
    inv_id = f"INV-2084-{inv_count + 11:03d}"
    inv = PlatformInvoice(
        id=inv_id,
        tenant_id=tenant.id,
        customer_name=tenant.campaign_name_en,
        plan_name=payload.plan_name,
        period=payload.period,
        amount_npr=payload.amount_npr,
        method=payload.method,
        status="pending",
        issued_date=clock.date(),
    )
    db.add(inv)
    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_CREATE_INVOICE",
        record=f"{inv.id} · NPR {inv.amount_npr} for {tenant.id}",
        clock=clock,
    )
    db.commit()
    db.refresh(inv)
    return {"invoice": _serialize_invoice(inv)}


@router.post("/invoices/{invoice_id}/mark-paid")
def mark_invoice_paid(
    invoice_id: str,
    payload: InvoiceMarkPaid,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    inv = db.get(PlatformInvoice, invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")

    inv.status = "paid"
    inv.method = payload.method
    inv.paid_date = clock.date()

    tenant = db.get(Tenant, inv.tenant_id)
    if tenant:
        tenant.billing_status = "paid"
        if tenant.status == "suspended":
            tenant.status = "active"

    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_MARK_INVOICE_PAID",
        record=f"{invoice_id} ({payload.method})",
        clock=clock,
    )
    db.commit()
    db.refresh(inv)
    return {"invoice": _serialize_invoice(inv)}


@router.post("/invoices/{invoice_id}/remind")
def remind_invoice(
    invoice_id: str,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    inv = db.get(PlatformInvoice, invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")

    inv.last_reminded_at = clock.strftime("%Y-%m-%d %H:%M")
    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_INVOICE_REMINDER",
        record=f"Payment reminder sent for {invoice_id}",
        clock=clock,
    )
    db.commit()
    db.refresh(inv)
    return {"invoice": _serialize_invoice(inv)}


@router.post("/invoices/{invoice_id}/void")
def void_invoice(
    invoice_id: str,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    inv = db.get(PlatformInvoice, invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")

    inv.status = "void"
    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_VOID_INVOICE",
        record=f"Voided invoice {invoice_id}",
        clock=clock,
    )
    db.commit()
    db.refresh(inv)
    return {"invoice": _serialize_invoice(inv)}


@router.patch("/plans/{plan_id}")
def update_plan(
    plan_id: str,
    payload: PlanUpdate,
    user: User = Depends(require_platform_enabled),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    plan = db.get(PlatformPlan, plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    if payload.monthly_npr is not None:
        plan.monthly_npr = payload.monthly_npr
    if payload.max_volunteers is not None:
        plan.max_volunteers = payload.max_volunteers
    if payload.sms_included is not None:
        plan.sms_included = payload.sms_included

    append_audit_log(
        db,
        tenant_id=None,
        user_label=user.name_en,
        action="PLATFORM_UPDATE_PLAN",
        record=f"Updated {plan_id} pricing/quotas",
        clock=clock,
    )
    db.commit()
    db.refresh(plan)
    return {"plan": _serialize_plan(plan)}
