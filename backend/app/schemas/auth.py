from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import Field

from app.schemas.base import CamelSchema


class LoginRequest(CamelSchema):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=1)
    otp_code: Optional[str] = ""


class UserOut(CamelSchema):
    id: str
    email: str
    name_en: str
    name_ne: str
    role_id: str
    portal: str
    tenant_id: Optional[str] = None
    assigned_ward_id: Optional[str] = None
    requires_2fa: bool = False


class LoginResponse(CamelSchema):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class MeResponse(CamelSchema):
    user: UserOut
    allowed_tabs: List[str]
    ward_restricted: bool
    config: Optional[Dict[str, Any]] = None
