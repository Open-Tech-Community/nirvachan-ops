from __future__ import annotations

import argparse
import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional
from zoneinfo import ZoneInfo

from app.config import get_settings
from app.database import SessionLocal
from app.models import FollowUp, Tenant, Visit, Voter
from app.services.backup import create_encrypted_backup
from app.services.compliance import execute_post_results_erasure_for_tenant
from app.services.seeding import (
    seed_demo_data,
    seed_initial_production,
    update_tenant_content,
)

NEPAL_TZ = ZoneInfo("Asia/Kathmandu")


def _load_json_arg(raw: Optional[str]) -> Optional[Any]:
    if not raw:
        return None
    candidate_path = Path(raw)
    if candidate_path.is_file():
        return json.loads(candidate_path.read_text(encoding="utf-8"))
    return json.loads(raw)


def cmd_seed_demo() -> None:
    db = SessionLocal()
    try:
        seed_demo_data(db)
        print("Seeded Kirtipur 2084 demo dataset successfully.")
    finally:
        db.close()


def cmd_seed_initial(args: argparse.Namespace) -> None:
    profile_obj: Optional[Dict[str, Any]] = None
    if args.profile_json:
        loaded = _load_json_arg(args.profile_json)
        if not isinstance(loaded, dict):
            raise ValueError("--profile-json must be a JSON object")
        profile_obj = loaded

    db = SessionLocal()
    try:
        result = seed_initial_production(
            db,
            admin_email=args.email,
            admin_password=args.password,
            admin_name=args.admin_name,
            municipality_en=args.municipality_en,
            municipality_ne=args.municipality_ne,
            campaign_name_en=args.campaign_name_en,
            campaign_name_ne=args.campaign_name_ne,
            district_en=args.district_en,
            party_name_optional=args.party_name or "",
            election_date_str=args.election_date,
            num_wards=args.wards,
            candidate_profile=profile_obj,
        )
        print(json.dumps(result, indent=2))
    finally:
        db.close()


def cmd_update_content(args: argparse.Namespace) -> None:
    profile_override: Optional[Dict[str, Any]] = None
    if args.profile_json:
        loaded = _load_json_arg(args.profile_json)
        if not isinstance(loaded, dict):
            raise ValueError("--profile-json must be a JSON object")
        profile_override = loaded

    patch: Dict[str, Any] = {}
    field_map = {
        "candidateNameEn": args.candidate_en,
        "candidateNameNe": args.candidate_ne,
        "deputyNameEn": args.deputy_en,
        "deputyNameNe": args.deputy_ne,
        "officeEn": args.office_en,
        "officeNe": args.office_ne,
        "taglineEn": args.tagline_en,
        "taglineNe": args.tagline_ne,
        "bioEn": args.bio_en,
        "bioNe": args.bio_ne,
    }
    for k, v in field_map.items():
        if v is not None:
            patch[k] = v

    if args.pillars_json:
        patch["manifestoPillars"] = _load_json_arg(args.pillars_json)
    if args.slate_json:
        patch["slateMembers"] = _load_json_arg(args.slate_json)

    db = SessionLocal()
    try:
        result = update_tenant_content(
            db,
            tenant_id=args.tenant_id,
            use_default_sample=args.use_default_sample,
            candidate_profile_override=profile_override,
            profile_patch=patch or None,
            campaign_name_en=args.campaign_name_en,
            campaign_name_ne=args.campaign_name_ne,
            municipality_en=args.municipality_en,
            municipality_ne=args.municipality_ne,
            district_en=args.district_en,
            party_name_optional=args.party_name,
            election_date_str=args.election_date,
            mayor_limit=args.mayor_limit,
            ward_limit=args.ward_limit,
        )
        print(json.dumps(result, indent=2, ensure_ascii=False))
    finally:
        db.close()


def cmd_run_maintenance() -> None:
    settings = get_settings()
    db = SessionLocal()
    try:
        backup_info = create_encrypted_backup(db, settings)
        print(f"Backup completed: {backup_info['file']} (sha256:{backup_info['checksum']})")

        today_nepal = datetime.now(NEPAL_TZ).date()
        now_label = datetime.now(NEPAL_TZ).strftime("%Y-%m-%d %H:%M")
        tenants = db.query(Tenant).filter(Tenant.results_date_ad.is_not(None)).all()
        for tenant in tenants:
            if not tenant.results_date_ad:
                continue
            days_since = (today_nepal - tenant.results_date_ad).days
            if days_since >= 30:
                has_personal = (
                    db.query(Voter).filter(Voter.tenant_id == tenant.id).count() > 0
                    or db.query(Visit).filter(Visit.tenant_id == tenant.id).count() > 0
                    or db.query(FollowUp).filter(FollowUp.tenant_id == tenant.id).count() > 0
                )
                if has_personal:
                    execute_post_results_erasure_for_tenant(
                        db,
                        tenant.id,
                        actor_label="System Retention Timer (30-Day Policy)",
                        time_label=now_label,
                    )
                    db.commit()
                    print(f"Executed 30-day post-results erasure for tenant {tenant.id}.")
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="NirvachanOps backend CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("seed-demo", help="Seed Kirtipur 2084 demo data")

    p_init = sub.add_parser("seed-initial", help="Seed initial production tenant and admin")
    p_init.add_argument("--email", required=True)
    p_init.add_argument("--password", required=True)
    p_init.add_argument("--admin-name", default="Campaign Admin")
    p_init.add_argument("--municipality-en", default="Kirtipur Municipality")
    p_init.add_argument("--municipality-ne", default="कीर्तिपुर नगरपालिका")
    p_init.add_argument("--campaign-name-en", default=None)
    p_init.add_argument("--campaign-name-ne", default=None)
    p_init.add_argument("--district-en", default="Kathmandu")
    p_init.add_argument("--party-name", default="")
    p_init.add_argument("--election-date", default="2027-04-28")
    p_init.add_argument("--wards", type=int, default=6)
    p_init.add_argument("--profile-json", default=None)

    p_upd = sub.add_parser(
        "update-content",
        help="Update campaign metadata and public candidate profile content",
    )
    p_upd.add_argument("--tenant-id", default=None)
    p_upd.add_argument("--use-default-sample", action="store_true")
    p_upd.add_argument("--profile-json", default=None)
    p_upd.add_argument("--candidate-en", default=None)
    p_upd.add_argument("--candidate-ne", default=None)
    p_upd.add_argument("--deputy-en", default=None)
    p_upd.add_argument("--deputy-ne", default=None)
    p_upd.add_argument("--office-en", default=None)
    p_upd.add_argument("--office-ne", default=None)
    p_upd.add_argument("--tagline-en", default=None)
    p_upd.add_argument("--tagline-ne", default=None)
    p_upd.add_argument("--bio-en", default=None)
    p_upd.add_argument("--bio-ne", default=None)
    p_upd.add_argument("--pillars-json", default=None)
    p_upd.add_argument("--slate-json", default=None)
    p_upd.add_argument("--campaign-name-en", default=None)
    p_upd.add_argument("--campaign-name-ne", default=None)
    p_upd.add_argument("--municipality-en", default=None)
    p_upd.add_argument("--municipality-ne", default=None)
    p_upd.add_argument("--district-en", default=None)
    p_upd.add_argument("--party-name", default=None)
    p_upd.add_argument("--election-date", default=None)
    p_upd.add_argument("--mayor-limit", type=int, default=None)
    p_upd.add_argument("--ward-limit", type=int, default=None)

    sub.add_parser(
        "run-maintenance",
        help="Run daily encrypted pg_dump backup and 30-day post-results erasure check",
    )

    args = parser.parse_args()
    if args.command == "seed-demo":
        cmd_seed_demo()
    elif args.command == "seed-initial":
        cmd_seed_initial(args)
    elif args.command == "update-content":
        cmd_update_content(args)
    elif args.command == "run-maintenance":
        cmd_run_maintenance()


if __name__ == "__main__":
    main()
