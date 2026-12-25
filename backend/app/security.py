from __future__ import annotations

import base64
import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import jwt
import pyotp
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken

from app.config import get_settings

_ph = PasswordHasher()


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _ph.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _ph.verify(password_hash, plain_password)
    except (VerifyMismatchError, Exception):
        return False


def _get_fernet() -> Fernet:
    settings = get_settings()
    raw_key = settings.TOTP_ENCRYPTION_KEY or settings.JWT_SECRET_KEY
    digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
    fernet_key = base64.urlsafe_b64encode(digest)
    return Fernet(fernet_key)


def encrypt_totp_secret(secret: str) -> str:
    """Encrypt a TOTP base32 secret for at-rest storage."""
    return _get_fernet().encrypt(secret.encode("utf-8")).decode("utf-8")


def decrypt_totp_secret(encrypted_secret: str) -> Optional[str]:
    """Decrypt a stored TOTP secret."""
    try:
        return _get_fernet().decrypt(encrypted_secret.encode("utf-8")).decode("utf-8")
    except (InvalidToken, Exception):
        return None


def verify_totp_code(
    encrypted_secret: Optional[str],
    otp_code: Optional[str],
    *,
    allow_demo: bool = False,
    demo_code: str = "208401",
) -> bool:
    """Verify a 6-digit TOTP code (or configured demo code when DEMO_AUTH_ENABLED=true)."""
    code = (otp_code or "").strip()
    if not code:
        return False
    if allow_demo and code == demo_code:
        return True
    if not encrypted_secret:
        return False
    secret = decrypt_totp_secret(encrypted_secret)
    if not secret:
        return False
    return bool(pyotp.TOTP(secret).verify(code, valid_window=1))


def create_access_token(
    subject: str,
    *,
    tenant_id: Optional[str],
    role_id: str,
    portal: str,
    expires_minutes: Optional[int] = None,
) -> str:
    """Issue a signed JWT access token."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    delta = timedelta(minutes=expires_minutes or settings.JWT_EXPIRE_MINUTES)
    payload: Dict[str, Any] = {
        "sub": subject,
        "tenant_id": tenant_id,
        "role_id": role_id,
        "portal": portal,
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int((now + delta).timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> Dict[str, Any]:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    return jwt.decode(
        token,
        settings.JWT_SECRET_KEY,
        algorithms=[settings.JWT_ALGORITHM],
    )
