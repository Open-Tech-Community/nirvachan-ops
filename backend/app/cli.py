from __future__ import annotations

import argparse
import json
from datetime import datetime
from zoneinfo import ZoneInfo

from app.config import get_settings
from app.database import SessionLocal
from app.models import FollowUp, Tenant, Visit, Voter
from app.services.backup import create_encrypted_backup
from app.services.compliance import execute_post_results_erasure_for_tenant
from app.services.seeding import seed_demo_data, seed_initial_production

NEPAL_TZ = ZoneInfo("Asia/Kathmandu")


def cmd_seed_demo() -> None:
    db = SessionLocal()
    try:
        seed_demo_data(db)
        print("Seeded Kirtipur 2084 demo dataset successfully.")
    finally:
        db.close()


def cmd_seed_initial(args: argparse.Namespace) -> None:
    db = SessionLocal()
    try:
        result = seed_initial_production(
            db,
            admin_email=args.email,
            admin_password=args.password,
            admin_name=args.admin_name,
            municipality_en=args.municipality_en,
            municipality_ne=args.municipality_ne,
            district_en=args.district_en,
            election_date_str=args.election_date,
            num_wards=args.wards,
        )
        print(json.dumps(result, indent=2))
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
    p_init.add_argument("--district-en", default="Kathmandu")
    p_init.add_argument("--election-date", default="2027-04-28")
    p_init.add_argument("--wards", type=int, default=6)

    sub.add_parser(
        "run-maintenance",
        help="Run daily encrypted pg_dump backup and 30-day post-results erasure check",
    )

    args = parser.parse_args()
    if args.command == "seed-demo":
        cmd_seed_demo()
    elif args.command == "seed-initial":
        cmd_seed_initial(args)
    elif args.command == "run-maintenance":
        cmd_run_maintenance()


if __name__ == "__main__":
    main()
