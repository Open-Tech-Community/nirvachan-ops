from __future__ import annotations

import csv
import io
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.dependencies import (
    get_campaign_clock,
    get_db,
    require_roles,
    require_tenant_id,
)
from app.models import PaidAd, Tenant, Transaction, User
from app.schemas.campaign import PaidAdCreate, TransactionCreate
from app.services.serializers import append_audit_log, serialize_ad, serialize_transaction

router = APIRouter(prefix="/api/v1/finance", tags=["finance"])


@router.get("/ledger")
def get_ledger(
    tx_type: Optional[str] = Query(default=None, alias="type"),
    post: Optional[str] = Query(default=None),
    method: Optional[str] = Query(default=None),
    receipt_status: Optional[str] = Query(default=None, alias="receiptStatus"),
    q: Optional[str] = Query(default=None),
    user: User = Depends(require_roles("campaign_manager", "candidate", "finance_officer")),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    all_tx = (
        db.query(Transaction)
        .filter(Transaction.tenant_id == tenant_id)
        .order_by(Transaction.date.desc(), Transaction.created_at.desc())
        .all()
    )
    all_ads = (
        db.query(PaidAd)
        .filter(PaidAd.tenant_id == tenant_id)
        .order_by(PaidAd.date.desc())
        .all()
    )

    filtered = []
    for tx in all_tx:
        if tx_type and tx_type != "ALL" and tx.type != tx_type:
            continue
        if post and post != "ALL" and tx.candidate_post != post:
            continue
        if method and method != "ALL" and tx.method != method:
            continue
        if receipt_status == "missing" and tx.has_receipt:
            continue
        if receipt_status == "has" and not tx.has_receipt:
            continue
        if q and q.strip():
            ql = q.strip().lower()
            if (
                ql not in tx.party.lower()
                and ql not in tx.category.lower()
                and ql not in (tx.receipt_id or "").lower()
            ):
                continue
        filtered.append(serialize_transaction(tx))

    spend_by_post = {"Mayor": 0, "Deputy Mayor": 0, "Ward Chair": 0}
    total_income = 0
    total_expense = 0
    cash_violations = []
    for tx in all_tx:
        if tx.type == "income":
            total_income += tx.amount
            if tx.method == "cash" and tx.amount > 25000:
                cash_violations.append(serialize_transaction(tx))
        else:
            total_expense += tx.amount
            if tx.candidate_post in spend_by_post:
                spend_by_post[tx.candidate_post] += tx.amount

    total_ads_spend = 0
    for ad in all_ads:
        total_ads_spend += ad.cost
        total_expense += ad.cost
        if ad.candidate_post in spend_by_post:
            spend_by_post[ad.candidate_post] += ad.cost

    mayor_limit = tenant.mayor_limit or 450000
    ward_limit = tenant.ward_limit or 200000
    mayor_pct = round((spend_by_post["Mayor"] / mayor_limit) * 1000) / 10
    deputy_pct = round((spend_by_post["Deputy Mayor"] / mayor_limit) * 1000) / 10
    ward_pct = round((spend_by_post["Ward Chair"] / ward_limit) * 1000) / 10

    return {
        "transactions": filtered,
        "ads": [serialize_ad(ad) for ad in all_ads],
        "summary": {
            "totalIncome": total_income,
            "totalExpense": total_expense,
            "totalAdsSpend": total_ads_spend,
            "spendByPost": spend_by_post,
            "mayorLimitPct": mayor_pct,
            "deputyLimitPct": deputy_pct,
            "wardLimitPct": ward_pct,
            "over80Flags": {
                "Mayor": mayor_pct >= 80,
                "Deputy Mayor": deputy_pct >= 80,
                "Ward Chair": ward_pct >= 80,
            },
            "cashViolations": cash_violations,
        },
    }


@router.post("/transactions", status_code=status.HTTP_201_CREATED)
def add_transaction(
    payload: TransactionCreate,
    user: User = Depends(require_roles("campaign_manager", "finance_officer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    count = db.query(Transaction).filter(Transaction.tenant_id == tenant_id).count()
    short_id = f"TX-{count + 1:02d}"
    tx_date = date.fromisoformat(payload.date[:10]) if payload.date else clock.date()

    tx = Transaction(
        id=f"{tenant_id}:{short_id}",
        short_id=short_id,
        tenant_id=tenant_id,
        type=payload.type,
        category=payload.category.strip(),
        party=payload.party.strip(),
        method=payload.method,
        amount=payload.amount,
        candidate_post=payload.candidate_post,
        receipt_id=payload.receipt_id.strip() if payload.has_receipt else "",
        has_receipt=payload.has_receipt,
        date=tx_date,
    )
    db.add(tx)
    cash_violation_alert = (
        payload.type == "income" and payload.method == "cash" and payload.amount > 25000
    )

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="ADD_FINANCE_TX",
        record=f"{tx.type.upper()} NPR {tx.amount} ({tx.method}) · {tx.candidate_post}",
        clock=clock,
    )
    db.commit()
    db.refresh(tx)
    return {
        "transaction": serialize_transaction(tx),
        "cashViolationAlert": cash_violation_alert,
    }


@router.get("/ads")
def list_ads(
    user: User = Depends(require_roles("campaign_manager", "candidate", "finance_officer")),
    db: Session = Depends(get_db),
) -> dict:
    tenant_id = require_tenant_id(user)
    ads = (
        db.query(PaidAd)
        .filter(PaidAd.tenant_id == tenant_id)
        .order_by(PaidAd.date.desc())
        .all()
    )
    return {"ads": [serialize_ad(a) for a in ads]}


@router.post("/ads", status_code=status.HTTP_201_CREATED)
def add_paid_ad(
    payload: PaidAdCreate,
    user: User = Depends(require_roles("campaign_manager", "finance_officer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    tenant_id = require_tenant_id(user)
    count = db.query(PaidAd).filter(PaidAd.tenant_id == tenant_id).count()
    short_id = f"AD-{count + 1:02d}"
    ad_date = date.fromisoformat(payload.date[:10]) if payload.date else clock.date()

    ad = PaidAd(
        id=f"{tenant_id}:{short_id}",
        short_id=short_id,
        tenant_id=tenant_id,
        platform=payload.platform.strip(),
        title=payload.title.strip(),
        candidate_post=payload.candidate_post,
        cost=payload.cost,
        date=ad_date,
        disclosed=payload.disclosed,
    )
    db.add(ad)
    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="ADD_PAID_ONLINE_AD",
        record=f"{ad.platform}: {ad.title} (NPR {ad.cost})",
        clock=clock,
    )
    db.commit()
    db.refresh(ad)
    return {"ad": serialize_ad(ad)}


@router.get("/export.csv")
def export_finance_csv(
    user: User = Depends(require_roles("campaign_manager", "candidate", "finance_officer")),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> Response:
    tenant_id = require_tenant_id(user)
    txs = (
        db.query(Transaction)
        .filter(Transaction.tenant_id == tenant_id)
        .order_by(Transaction.date.desc())
        .all()
    )
    ads = (
        db.query(PaidAd)
        .filter(PaidAd.tenant_id == tenant_id)
        .order_by(PaidAd.date.desc())
        .all()
    )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "ID",
            "Source",
            "Type",
            "Post",
            "Category/Platform",
            "Party/Description",
            "Method",
            "Amount_NPR",
            "Receipt_ID",
            "Date",
        ]
    )
    for tx in txs:
        writer.writerow(
            [
                tx.short_id,
                "Ledger",
                tx.type,
                tx.candidate_post,
                tx.category,
                tx.party,
                tx.method,
                tx.amount,
                tx.receipt_id if tx.has_receipt else "MISSING",
                tx.date.isoformat(),
            ]
        )
    for ad in ads:
        writer.writerow(
            [
                ad.short_id,
                "PaidOnlineAd",
                "expense",
                ad.candidate_post,
                ad.platform,
                ad.title,
                "bank",
                ad.cost,
                "AD-DISCLOSED",
                ad.date.isoformat(),
            ]
        )

    append_audit_log(
        db,
        tenant_id=tenant_id,
        user_label=user.name_en,
        action="EXPORT_FINANCE_CSV",
        record=f"Exported {len(txs)} transactions + {len(ads)} paid ads",
        clock=clock,
    )
    db.commit()

    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="campaign_finance_{tenant_id}.csv"'
        },
    )
