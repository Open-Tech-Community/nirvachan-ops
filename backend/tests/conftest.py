from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Configure test env BEFORE importing app modules
os.environ["ENV"] = "test"
os.environ["DEMO_AUTH_ENABLED"] = "true"
os.environ["DEMO_OTP_CODE"] = "208401"
os.environ["ALLOW_CLOCK_SIMULATION"] = "true"
os.environ["PLATFORM_CONSOLE_ENABLED"] = "false"

from app.config import get_settings
from app.database import Base
from app.dependencies import get_db
from app.main import create_app
from app.services.seeding import seed_demo_data


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_nirvachan.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)

    db = TestingSessionLocal()
    try:
        seed_demo_data(db)
    finally:
        db.close()

    yield TestingSessionLocal
    engine.dispose()


@pytest.fixture()
def client(db_session_factory, tmp_path: Path, monkeypatch):
    monkeypatch.setenv("BACKUP_DIR", str(tmp_path / "backups"))
    get_settings.cache_clear()

    app = create_app()

    def override_get_db():
        db = db_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    get_settings.cache_clear()


def login_as(client: TestClient, email: str, password: str, otp: str = "208401") -> str:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password, "otpCode": otp},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["accessToken"]
