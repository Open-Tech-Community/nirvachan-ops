from __future__ import annotations

from datetime import datetime
from typing import Callable, Generator, Optional
from zoneinfo import ZoneInfo

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import SessionLocal
from app.models import RevokedToken, Tenant, User
from app.security import decode_access_token

NEPAL_TZ = ZoneInfo("Asia/Kathmandu")

CLOCK_SCENARIOS_MAP = {
    "ACTIVE": "2027-04-19T10:30:00",
    "AFTER_HOURS": "2027-04-19T20:45:00",
    "SILENCE": "2027-04-26T11:00:00",
    "PRE_WINDOW": "2026-12-24T14:30:00",
    "POLLING_DAY": "2027-04-28T14:15:00",
    "POST_RESULTS": "2027-06-02T09:00:00",
}

ROLES_PERMISSIONS = {
    "campaign_manager": {
        "allowedTabs": [
            "overview", "map", "field", "voters", "issues",
            "finance", "events", "polling", "reports", "admin",
        ],
        "wardRestricted": False,
    },
    "candidate": {
        "allowedTabs": ["overview", "map", "issues", "finance", "events", "polling", "reports"],
        "wardRestricted": False,
    },
    "ward_coordinator": {
        "allowedTabs": ["overview", "map", "field", "voters", "issues", "events", "reports"],
        "wardRestricted": True,
    },
    "volunteer": {
        "allowedTabs": ["field", "voters", "issues"],
        "wardRestricted": True,
    },
    "finance_officer": {
        "allowedTabs": ["finance", "reports"],
        "wardRestricted": False,
    },
    "polling_desk": {
        "allowedTabs": ["polling", "reports"],
        "wardRestricted": False,
    },
    "system_admin": {
        "allowedTabs": ["overview", "admin"],
        "wardRestricted": False,
    },
    "platform_admin": {
        "allowedTabs": ["customers", "billing", "plans", "audit"],
        "wardRestricted": False,
    },
}

bearer_scheme = HTTPBearer(auto_error=False)


def api_error(status_code: int, detail: str, code: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"detail": detail, "code": code},
    )


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    token = credentials.credentials
    try:
        payload = decode_access_token(token)
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
        )

    jti = payload.get("jti")
    if jti and db.get(RevokedToken, jti) is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been signed out",
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed token subject",
        )

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found or deactivated",
        )

    if user.tenant_id:
        tenant = db.get(Tenant, user.tenant_id)
        if not tenant or tenant.status == "suspended":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Campaign tenant is suspended or unavailable",
            )
    return user


def require_roles(*allowed_roles: str) -> Callable[[User], User]:
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role_id not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role_id}' is not permitted for this operation",
            )
        return user

    return dependency


def require_platform_enabled(
    settings: Settings = Depends(get_settings),
    user: User = Depends(get_current_user),
) -> User:
    if not settings.PLATFORM_CONSOLE_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform operator console is disabled on this server",
        )
    if user.role_id != "platform_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform operator privileges required",
        )
    return user


def get_campaign_clock(
    x_campaign_clock: Optional[str] = Header(default=None, alias="X-Campaign-Clock"),
    settings: Settings = Depends(get_settings),
) -> datetime:
    """Return current Nepal Time (Asia/Kathmandu), or simulated clock when enabled."""
    if x_campaign_clock and settings.ALLOW_CLOCK_SIMULATION:
        val = x_campaign_clock.strip()
        if val in CLOCK_SCENARIOS_MAP:
            val = CLOCK_SCENARIOS_MAP[val]
        try:
            dt = datetime.fromisoformat(val.replace("Z", ""))
            return dt.replace(tzinfo=NEPAL_TZ) if dt.tzinfo is None else dt.astimezone(NEPAL_TZ)
        except ValueError:
            pass
    return datetime.now(NEPAL_TZ)


def enforce_ward_read_scope(user: User, requested_ward_id: Optional[str]) -> Optional[str]:
    """Enforce server-side ward scoping for ward_coordinator and volunteer."""
    if user.role_id in ("ward_coordinator", "volunteer"):
        if not user.assigned_ward_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Ward-scoped user has no assigned ward",
            )
        return user.assigned_ward_id
    if requested_ward_id and requested_ward_id != "ALL":
        return requested_ward_id
    return None


def enforce_ward_write_scope(user: User, target_ward_id: str) -> str:
    """Block ward-restricted users from mutating another ward's records."""
    if user.role_id in ("ward_coordinator", "volunteer"):
        if not user.assigned_ward_id or target_ward_id != user.assigned_ward_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Ward-scoped role is restricted to ward {user.assigned_ward_id}",
            )
    return target_ward_id


def require_tenant_id(user: User) -> str:
    if not user.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Operation requires a campaign tenant context",
        )
    return user.tenant_id
