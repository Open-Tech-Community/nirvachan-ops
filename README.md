# NirvachanOps — Nepal Local Election Campaign Dashboard (2084 BS)

A privacy-first, open-source campaign operations desk, FastAPI + PostgreSQL backend, and public candidate portal built for local-level elections in Nepal.

**Live Demo (GitHub Pages Static Mode):** [https://open-tech-community.github.io/nirvachan-ops/](https://open-tech-community.github.io/nirvachan-ops/)

## Why This Exists & Legal Readiness

This project is released openly as a contribution toward closing the **quality-software gap** and improving **ease of access to reliable civic technology for everyone**—because fair, well-organized tools belong in the hands of every local campaign, not just well-funded teams.

> **Important Legal Review Note:** Before any live election deployment in Nepal, a Nepali lawyer should review voter-roll imports, visit workflows, Nepali consent text, and data retention periods against the **Individual Privacy Act, 2075** and the **2084 Election Code of Conduct**.

---

## Screenshots

### Staff Sign-In (Private Operations Portal)
![Campaign Staff Sign In](./frontend/screenshots/01-staff-sign-in.png)

### Public Candidate Website
![Public Candidate Website](./frontend/screenshots/02-public-candidate-site.png)

### Today's Briefing & Field Operations
![Today's Briefing Dashboard](./frontend/screenshots/03-todays-briefing-dashboard.png)

### Campaign Finance & Paid Online Ads Ledger
![Finance and Ads Ledger](./frontend/screenshots/04-finance-and-ads-ledger.png)

---

## Core Principles & Guardrails (Enforced Server-Side)

- **Zero Voter Political Profiling:** `voters` stores **only** `name_en`, `name_ne`, `voter_number`, `ward_code`, and `polling_station_id`. CSV voter-roll imports (`POST /api/v1/voters/import-csv`) strip disallowed PII/political columns (`phone`, `citizenship`, `dob`, `caste`, `religion`, `party`, etc.) and record stripped headers to `audit_logs`.
- **Door-to-Door Status Only & Campaign Window Lock:** Visits store `met | not_home | do_not_visit` only. Real visits (`isTraining = false`) and events are validated server-side against the 17-day campaign window, `07:00`–`19:00` `Asia/Kathmandu` hours, and the 48-hour silence period. Offline sync (`POST /api/v1/sync`) is idempotent via `clientOfflineId` and isolates window violations in `rejected_visits`.
- **Code of Conduct Limits:** Turf team size is capped at `1 <= teamSize <= 25`, cash income `> NPR 25,000` triggers compliance alerts, and candidate-post spend ceilings flag `>= 80%`.
- **Explicit Nepali Consent & 30-Day Post-Results Erasure:** Follow-up callbacks require `consentGiven = true` and `consentTextNe`. Deleting a follow-up or deactivating a volunteer queues a `device_wipes` record for offline devices, and `POST /api/v1/admin/post-results-erasure` (plus a daily `systemd` maintenance timer) purges voter, visit, volunteer shift, and follow-up tables 30 days after `results_date_ad` while retaining statutory finance, ad, anonymized issue, and audit records.
- **Role-Based & Ward-Scoped Access & Alert Center:** Supports Campaign Manager, Candidate, Ward Coordinator (own ward), Volunteer (own ward), Finance Officer, Polling Desk, System Admin (`403 Forbidden` on voter records), and an opt-in Platform Operator Console (`PLATFORM_CONSOLE_ENABLED=false` by default). The global header notification bell surfaces role-scoped compliance and operational alerts (`alerts`) plus a quick Code of Conduct reference modal.
- **Bilingual & Dual-Calendar:** Supports English and Nepali Unicode (`नेपाली`) with Bikram Sambat (`2083/2084 BS`) + Gregorian (`AD`) dates and `NPR` formatting.

---

## Portals & Routes

| Path | Portal | Access |
| --- | --- | --- |
| `/` / `/login` | Private Campaign Sign In | Staff login (Argon2 + JWT + TOTP 2FA) & optional demo quick-access when `VITE_DEMO_MODE=true` |
| `/public` | Public Candidate Website | Open to voters (manifesto, rate-limited station finder, live ground issues, events, ad/spend disclosures, consent-gated issue form) |
| `/app/overview` | Today's Briefing | Authenticated staff (48h silence period & pace banner, `7d`/`14d`/`30d`/`Window` KPI ledger, inline SVG daily activity & outcome charts, pre-silence/sync readiness checklist, top volunteers, recent field feed, priority toles, 2022/2084 targets) |
| `/app/map` | Ward & Walk Sheets | Interactive MapLibre GL JS + OpenStreetMap vector map, GeoJSON boundary imports, schematic SVG fallback, printable walk sheets, ≤25 turf assignments |
| `/app/field` | Field Log & Sync | Volunteer shift check-in/check-out tracker, household visit capture, persistent offline queue, sync validation (`lastSyncAt` tracking), rejected visits log |
| `/app/voters` | Voter Station Finder | Search by Name / Voter Number + printable neutral voter slip (*मतदाता पर्ची*), audit-logged |
| `/app/issues` | Ground Issues Desk | Case resolution workflow + Nepali consent-gated callbacks & device wipe propagation |
| `/app/finance` | Finance & Ads | Income/expense ledger, 80% ceiling alerts, >NPR 25,000 cash alerts, paid online ads, CSV export |
| `/app/events` | Events & Notices | Campaign-window-locked event scheduler & active-volunteer-only notices |
| `/app/polling` | Polling Day Desk | Station turnout, booth agent check-in & *Muchulka* status, 7-position ballot tallies, incident tracking |
| `/app/reports` | Reports & Insights | Multi-filter analytics, server-side insights API, and Unicode-safe PDF exports |
| `/app/admin` | Campaign Setup & Team | Municipal setup, GeoJSON & privacy-stripped CSV imports, volunteer remote sign-out, encrypted backup & 30-day erasure |
| `/platform/` | Platform Operator Panel | **Locked** (`PLATFORM_CONSOLE_ENABLED=false`) unless explicitly enabled |

---

## Tech Stack

- **Frontend (`frontend/`):** React 19, Vite 8, Tailwind CSS v4, MapLibre GL JS, jsPDF, Lucide React
- **Backend (`backend/`):** Python 3.10–3.12+, FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL 16 (`psycopg`), PyJWT, Argon2 (`argon2-cffi`), PyOTP, Uvicorn
- **Deployment (`deploy/`):** Ubuntu 22.04 / 24.04 LTS, Nginx (static frontend + reverse proxy), `systemd` (Uvicorn API service + daily maintenance timer replacing Celery/Redis), Let's Encrypt Certbot, UFW

---

## Repository Structure

```text
├── frontend/                  # React 19 + Vite 8 + Tailwind v4 SPA
│   ├── src/
│   │   ├── api/client.js      # Centralized JWT + API fetch client
│   │   ├── context/           # CampaignContext (Live API mode + VITE_DEMO_MODE=true offline demo)
│   │   ├── components/        # All private, public, and platform screens
│   │   ├── data/              # Kirtipur 2084 demo preset
│   │   ├── i18n/              # English & Nepali translations
│   │   └── utils/             # Bikram Sambat helpers, CSV/GeoJSON importers, dashboard metrics, insights & PDF export
│   ├── screenshots/
│   └── .env.example
├── backend/                   # FastAPI + PostgreSQL API
│   ├── alembic/               # Database migrations
│   ├── app/
│   │   ├── models/            # SQLAlchemy 2.0 domain models
│   │   ├── schemas/           # Pydantic v2 camelCase schemas
│   │   ├── services/          # Window compliance, importers, dashboard metrics, insights, encrypted backups
│   │   ├── routers/           # /api/v1/* endpoints
│   │   ├── cli.py             # seed-demo, seed-initial, run-maintenance
│   │   └── main.py            # FastAPI app factory
│   ├── tests/                 # pytest integration suite
│   ├── requirements.txt
│   └── .env.example
├── deploy/                    # Ubuntu production deployment templates & interactive installer
│   ├── setup_ubuntu.sh
│   ├── nginx-nirvachanops.conf.tpl
│   ├── nirvachanops-api.service.tpl
│   ├── nirvachanops-jobs.service.tpl
│   └── nirvachanops-jobs.timer.tpl
└── BACKEND_AND_DEPLOYMENT_SPEC.md
```

---

## Local Development

### 1. Backend Setup (`backend/`)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

For quick local development with SQLite and demo accounts:

```bash
export DATABASE_URL="sqlite:///./nirvachanops_dev.db"
export DEMO_AUTH_ENABLED="true"
export ALLOW_CLOCK_SIMULATION="true"

alembic upgrade head
python -m app.cli seed-demo
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Run backend tests and linter:

```bash
cd backend
pytest
ruff check .
```

### 2. Frontend Setup (`frontend/`)

```bash
cd frontend
cp .env.example .env.local
# Default .env.example points VITE_API_BASE_URL=http://localhost:8000 and VITE_DEMO_MODE=false
npm install
npm run dev
```

To run the frontend standalone in offline browser-only demo mode (used for GitHub Pages):

```bash
VITE_DEMO_MODE=true npm run dev
```

Run frontend unit tests and production build:

```bash
cd frontend
npm test
npm run build
```

### Demo Credentials (When `DEMO_AUTH_ENABLED=true` or `VITE_DEMO_MODE=true`)

- **Campaign Admin:** `admin@kirtipur2084.org.np` / `demo-admin-2084` (2FA code: `208401`)
- **Ward 3 Coordinator:** `binita.w3@kirtipur2084.org.np` / `ward3-coord-2084`
- **Field Volunteer:** `asha.vol@kirtipur2084.org.np` / `volunteer-2084`
- **Finance Officer:** `finance@kirtipur2084.org.np` / `finance-2084` (2FA code: `208401`)
- **Polling Desk:** `desk@kirtipur2084.org.np` / `polling-2084`
- **System Admin:** `sysadmin@kirtipur2084.org.np` / `sysadmin-2084`

---

## Ubuntu Server Deployment (22.04 / 24.04 LTS — No Docker, No Celery)

1. Point your DNS `A` record(s) to your Ubuntu VPS IP (`app.yourdomain.org.np` and `api.yourdomain.org.np`, or a single domain `yourdomain.org.np`).
2. Clone the repository on the server and run the interactive installer:

```bash
sudo bash deploy/setup_ubuntu.sh
```

The installer interactively prompts for hosting topology (Option A two subdomains or Option B single domain `/api`), PostgreSQL credentials, JWT/TOTP/backup keys, initial Campaign Admin credentials, production flags (`DEMO_AUTH_ENABLED=false`, `PLATFORM_CONSOLE_ENABLED=false`), Uvicorn worker count, UFW firewall, and Let's Encrypt Certbot SSL.

It installs and enables:
- **PostgreSQL** (`nirvachanops` DB in `Asia/Kathmandu` timezone)
- **Uvicorn** via `nirvachanops-api.service`
- **Daily encrypted `pg_dump` + 30-day post-results retention check** via `nirvachanops-jobs.timer`
- **Nginx** serving `frontend/dist/` and proxying API requests to `127.0.0.1:8000`

Post-install verification commands:

```bash
curl -s http://127.0.0.1:8000/api/v1/health
sudo systemctl status nirvachanops-api
sudo systemctl list-timers | grep nirvachanops
sudo certbot renew --dry-run
```

---

## Contributing & License

Contributions are welcome—please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) first. Released under the [MIT License](./LICENSE).
