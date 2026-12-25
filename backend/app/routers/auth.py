from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.dependencies import (
    ROLES_PERMISSIONS,
    bearer_scheme,
    get_campaign_clock,
    get_current_user,
    get_db,
)
from app.models import RevokedToken, Tenant, User
from app.schemas.auth import LoginRequest
from app.security import (
    create_access_token,
    decode_access_token,
    verify_password,
    verify_totp_code,
)
from app.services.serializers import append_audit_log, serialize_config, serialize_user

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/login")
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"detail": "Invalid email or password", "code": "INVALID_CREDENTIALS"},
        )

    tenant = db.get(Tenant, user.tenant_id) if user.tenant_id else None
    if tenant and tenant.status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"detail": "Campaign tenant is suspended", "code": "TENANT_SUSPENDED"},
        )

    if user.portal == "platform" and not settings.PLATFORM_CONSOLE_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "detail": "Platform operator console is disabled on this server",
                "code": "PLATFORM_DISABLED",
            },
        )

    enforce_2fa = user.requires_2fa or (
        tenant is not None
        and tenant.two_factor_enforced
        and user.role_id in ("campaign_manager", "finance_officer")
    )
    if enforce_2fa:
        ok_2fa = verify_totp_code(
            user.totp_secret,
            payload.otp_code,
            allow_demo=settings.DEMO_AUTH_ENABLED,
            demo_code=settings.DEMO_OTP_CODE,
        )
        if not ok_2fa:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "detail": "Enter a valid 6-digit 2FA verification code",
                    "code": "2FA_REQUIRED",
                    "requires2FA": True,
                },
            )

    token = create_access_token(
        user.id,
        tenant_id=user.tenant_id,
        role_id=user.role_id,
        portal=user.portal,
    )

    append_audit_log(
        db,
        tenant_id=user.tenant_id,
        user_label=user.name_en,
        action="USER_SIGN_IN",
        record=f"{user.email} ({user.role_id}) · 2FA={'verified' if enforce_2fa else 'n/a'}",
        clock=clock,
    )
    db.commit()

    return {
        "accessToken": token,
        "tokenType": "bearer",
        "user": serialize_user(user),
    }


@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    clock: datetime = Depends(get_campaign_clock),
) -> dict:
    if credentials and credentials.credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            jti = payload.get("jti")
            exp = payload.get("exp")
            if jti and db.get(RevokedToken, jti) is None:
                exp_dt = (
                    datetime.fromtimestamp(exp, tz=timezone.utc)
                    if exp
                    else datetime.now(timezone.utc)
                )
                db.add(RevokedToken(jti=jti, expires_at=exp_dt))
        except Exception:
            pass

    append_audit_log(
        db,
        tenant_id=user.tenant_id,
        user_label=user.name_en,
        action="USER_SIGN_OUT",
        record=f"{user.email} signed out",
        clock=clock,
    )
    db.commit()
    return {"ok": True}


@router.get("/me")
def get_me(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    perms = ROLES_PERMISSIONS.get(user.role_id, {"allowedTabs": [], "wardRestricted": False})
    tenant = db.get(Tenant, user.tenant_id) if user.tenant_id else None
    return {
        "user": serialize_user(user),
        "allowedTabs": perms["allowedTabs"],
        "wardRestricted": perms["wardRestricted"],
        "config": serialize_config(tenant) if tenant else None,
    }
