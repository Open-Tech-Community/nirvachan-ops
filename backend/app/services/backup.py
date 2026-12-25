from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, Optional

from cryptography.fernet import Fernet
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import Tenant


def create_encrypted_backup(
    db: Session,
    settings: Settings,
    tenant_id: Optional[str] = None,
) -> Dict[str, str]:
    """Create a local encrypted database snapshot and prune expired backups."""
    backup_dir = Path(settings.BACKUP_DIR)
    backup_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    label = tenant_id or "all"
    raw_path = backup_dir / f"nirvachanops_{label}_{ts}.sql"

    db_url = settings.DATABASE_URL
    if db_url.startswith("postgresql"):
        clean_url = db_url.replace("postgresql+psycopg://", "postgresql://")
        subprocess.run(
            ["pg_dump", clean_url, "-f", str(raw_path)],
            check=True,
            capture_output=True,
            text=True,
        )
    elif db_url.startswith("sqlite:///"):
        src_path = Path(db_url.replace("sqlite:///", ""))
        if src_path.exists():
            shutil.copy2(src_path, raw_path)
        else:
            raw_path.write_text("-- empty sqlite snapshot\n", encoding="utf-8")
    else:
        raw_path.write_text(f"-- snapshot metadata {ts}\n", encoding="utf-8")

    # Encrypt snapshot with gpg symmetric if passphrase + gpg available, else Fernet
    passphrase = settings.BACKUP_ENCRYPTION_PASSPHRASE or settings.JWT_SECRET_KEY
    enc_path = backup_dir / f"{raw_path.name}.enc"

    if shutil.which("gpg") and settings.BACKUP_ENCRYPTION_PASSPHRASE:
        enc_path = backup_dir / f"{raw_path.name}.gpg"
        subprocess.run(
            [
                "gpg",
                "--batch",
                "--yes",
                "--passphrase",
                passphrase,
                "--symmetric",
                "--cipher-algo",
                "AES256",
                "-o",
                str(enc_path),
                str(raw_path),
            ],
            check=True,
            capture_output=True,
            text=True,
        )
    else:
        import base64

        digest = hashlib.sha256(passphrase.encode("utf-8")).digest()
        fernet = Fernet(base64.urlsafe_b64encode(digest))
        enc_path.write_bytes(fernet.encrypt(raw_path.read_bytes()))

    if raw_path.exists():
        raw_path.unlink()
    os.chmod(enc_path, 0o600)

    # Prune old backups beyond BACKUP_RETENTION_DAYS
    cutoff = datetime.now(timezone.utc) - timedelta(days=settings.BACKUP_RETENTION_DAYS)
    for item in backup_dir.iterdir():
        if item.is_file() and item != enc_path:
            mtime = datetime.fromtimestamp(item.stat().st_mtime, tz=timezone.utc)
            if mtime < cutoff:
                item.unlink(missing_ok=True)

    now_utc = datetime.now(timezone.utc)
    if tenant_id:
        tenant = db.get(Tenant, tenant_id)
        if tenant:
            tenant.last_backup_at = now_utc
    else:
        for tenant in db.query(Tenant).all():
            tenant.last_backup_at = now_utc
    db.commit()

    checksum = hashlib.sha256(enc_path.read_bytes()).hexdigest()[:16]
    return {"file": str(enc_path), "checksum": checksum, "timestamp": now_utc.isoformat()}
