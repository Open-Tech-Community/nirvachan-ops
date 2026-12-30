from __future__ import annotations

from datetime import date
from typing import Dict, Union

from sqlalchemy import delete, update
from sqlalchemy.orm import Session

from app.models import (
    AuditLog,
    DeviceWipe,
    FollowUp,
    RejectedVisit,
    Tole,
    Visit,
    VolunteerShift,
    Voter,
)


def is_timestamp_allowed_in_window(
    timestamp_str: str,
    election_date_str: Union[str, date],
) -> Dict[str, Union[bool, str]]:
    """Validate door-to-door visits and events against Nepal's Campaign Window.

    Campaign window: 17 days before polling up to 48 hours before polling (exclusive of last 48h).
    Allowed door-to-door hours: 07:00 to 19:00 Nepal Time (Asia/Kathmandu).
    """
    if not timestamp_str or not election_date_str:
        return {"ok": False, "reason": "Missing timestamp"}

    elec_str = (
        election_date_str.isoformat()
        if isinstance(election_date_str, date)
        else str(election_date_str)[:10]
    )
    date_part = str(timestamp_str)[:10]
    time_part = str(timestamp_str)[11:16] if len(str(timestamp_str)) >= 16 else "12:00"

    try:
        d_visit = date.fromisoformat(date_part)
        d_poll = date.fromisoformat(elec_str)
        hh_str, mm_str = time_part.split(":")
        mins = int(hh_str) * 60 + int(mm_str)
    except (ValueError, TypeError):
        return {"ok": False, "reason": "Invalid timestamp format"}

    days_before = (d_poll - d_visit).days
    if days_before > 17:
        return {
            "ok": False,
            "reason": f"Before 17-day campaign window ({days_before} days before polling)",
        }
    if days_before <= 2:
        return {
            "ok": False,
            "reason": "Inside 48-hour silence period or after polling",
        }
    if mins < 7 * 60 or mins > 19 * 60:
        return {
            "ok": False,
            "reason": f"Outside 7:00 AM – 7:00 PM door-to-door hours ({time_part})",
        }
    return {"ok": True, "reason": "Valid campaign window"}


def execute_post_results_erasure_for_tenant(
    db: Session,
    tenant_id: str,
    actor_label: str,
    time_label: str,
) -> DeviceWipe:
    """Execute 30-day post-results erasure of personal voter, visit, shift, and follow-up records.

    Deletes: voters, visits, rejected_visits, follow_ups, volunteer_shifts.
    Resets: toles.met, toles.not_home, toles.do_not_visit to 0.
    Retains: transactions, paid_ads, anonymized issues, audit_logs.
    Queues a bulk device_wipes record for offline field devices.
    """
    db.execute(delete(Voter).where(Voter.tenant_id == tenant_id))
    db.execute(delete(Visit).where(Visit.tenant_id == tenant_id))
    db.execute(delete(RejectedVisit).where(RejectedVisit.tenant_id == tenant_id))
    db.execute(delete(FollowUp).where(FollowUp.tenant_id == tenant_id))
    db.execute(delete(VolunteerShift).where(VolunteerShift.tenant_id == tenant_id))
    db.execute(
        update(Tole)
        .where(Tole.tenant_id == tenant_id)
        .values(met=0, not_home=0, do_not_visit=0)
    )

    wipe_short = f"WIPE-ALL-{int(datetime_ms_suffix())}"
    wipe = DeviceWipe(
        id=f"{tenant_id}:{wipe_short}",
        short_id=wipe_short,
        tenant_id=tenant_id,
        kind="post_results_30d_erasure",
        target="All Voter, Visit & Follow-up Records",
        queued_at=time_label,
        acknowledged_by_devices=[],
    )
    db.add(wipe)

    existing_count = db.query(AuditLog).filter(AuditLog.tenant_id == tenant_id).count()
    aud_short = f"AUD-{existing_count + 1:03d}"
    db.add(
        AuditLog(
            id=f"{tenant_id}:{aud_short}-{wipe_short[-4:]}",
            short_id=aud_short,
            tenant_id=tenant_id,
            user_label=actor_label,
            action="POST_RESULTS_30D_ERASURE",
            record=(
                "Erased all voter roll, household visit, and follow-up records "
                "per Privacy Act & 30-day retention policy"
            ),
            time_label=time_label,
        )
    )
    return wipe


def datetime_ms_suffix() -> str:
    import time

    return str(int(time.time() * 1000))[-6:]
