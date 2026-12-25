from __future__ import annotations

from functools import lru_cache
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "NirvachanOps API"
    ENV: str = "development"
    DATABASE_URL: str = "sqlite:///./nirvachanops_dev.db"

    JWT_SECRET_KEY: str = "dev-only-insecure-secret-change-in-production-2084"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 720
    TOTP_ENCRYPTION_KEY: str = ""

    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    PLATFORM_CONSOLE_ENABLED: bool = False
    DEMO_AUTH_ENABLED: bool = False
    DEMO_OTP_CODE: str = "208401"
    ALLOW_CLOCK_SIMULATION: bool = False

    BACKUP_DIR: str = "./backups"
    BACKUP_ENCRYPTION_PASSPHRASE: str = ""
    BACKUP_RETENTION_DAYS: int = 14

    SMS_WEBHOOK_URL: str = ""

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v: object) -> List[str]:
        if isinstance(v, str):
            stripped = v.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                import json

                return json.loads(stripped)
            return [item.strip() for item in stripped.split(",") if item.strip()]
        if isinstance(v, list):
            return [str(item) for item in v]
        return []


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
