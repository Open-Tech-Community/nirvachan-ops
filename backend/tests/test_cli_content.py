from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Tenant
from app.services.seeding import (
    DEFAULT_CANDIDATE_PROFILE,
    seed_initial_production,
    update_tenant_content,
)


def test_seed_initial_and_update_content_sample_vs_custom(tmp_path):
    db_file = tmp_path / "prod_content.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)

    db = Session()
    try:
        # 1. Seed fresh production with custom candidate profile
        custom_profile = {
            **DEFAULT_CANDIDATE_PROFILE,
            "candidateNameEn": "Sita Koirala",
            "candidateNameNe": "सीता कोइराला",
        }
        seeded = seed_initial_production(
            db,
            admin_email="lead@pokhara2084.np",
            admin_password="StrongPassword2084",
            municipality_en="Pokhara Metropolitan City",
            municipality_ne="पोखरा महानगरपालिका",
            campaign_name_en="Hamro Pokhara",
            campaign_name_ne="हाम्रो पोखरा",
            candidate_profile=custom_profile,
        )
        assert seeded["tenantId"] == "CMP-PROD-2084-01"
        tenant = db.get(Tenant, "CMP-PROD-2084-01")
        assert tenant is not None
        assert tenant.campaign_name_en == "Hamro Pokhara"
        assert tenant.candidate_profile["candidateNameEn"] == "Sita Koirala"

        # 2. Content-only update: replace with new partial content
        updated = update_tenant_content(
            db,
            profile_patch={"candidateNameEn": "Hari Gurung", "taglineEn": "Clean Lakes"},
            campaign_name_en="Pokhara Green Campaign",
            mayor_limit=750000,
        )
        assert updated["candidateNameEn"] == "Hari Gurung"
        assert updated["campaignNameEn"] == "Pokhara Green Campaign"
        db.refresh(tenant)
        assert tenant.mayor_limit == 750000
        assert tenant.candidate_profile["taglineEn"] == "Clean Lakes"

        # 3. Content-only update: restore default sample content
        restored = update_tenant_content(db, use_default_sample=True)
        assert restored["candidateNameEn"] == DEFAULT_CANDIDATE_PROFILE["candidateNameEn"]
    finally:
        db.close()
        engine.dispose()
