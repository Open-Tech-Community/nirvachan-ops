# System Architecture & Conventions

## Repository Layout
- `frontend/` — React 19, Vite 8, Tailwind CSS v4, MapLibre GL JS, jsPDF, Vitest (`18` tests).
  - `src/api/client.js` — `apiClient`, `apiRequest`, `TOKEN_STORAGE_KEY`, `OFFLINE_QUEUE_STORAGE_KEY`, `IS_DEMO_MODE`.
  - `src/context/CampaignContext.jsx` — Dual-mode provider (`VITE_DEMO_MODE=true` offline `localStorage` demo vs live API).
  - `src/components/` — Screens for private desk (`/app/*`), public portal (`/public`), login (`/login`), and locked platform panel (`/platform/*`).
  - `src/utils/` — `bsDate.js` (2083/2084 BS), `importers.js`, `dashboardMetrics.js`, `reportInsights.js`, `reportPdf.js`.
- `backend/` — FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL 16 (`psycopg`), PyJWT, Argon2id, PyOTP, pytest (`18` tests), ruff.
  - `app/main.py` — FastAPI app factory, CORS, structured `{detail, code}` `HTTPException` handler.
  - `app/config.py` — Pydantic `Settings` loaded from `.env`.
  - `app/database.py` — Engine, `SessionLocal`, `JSONBType` (PostgreSQL `JSONB` / SQLite `JSON` in tests).
  - `app/security.py` — Argon2 password hashing, JWT tokens (`jti`), Fernet-encrypted TOTP secrets.
  - `app/dependencies.py` — `get_db`, `get_current_user`, `require_roles`, `require_platform_enabled`, `enforce_ward_read_scope`, `enforce_ward_write_scope`, `get_campaign_clock`.
  - `app/models/` — `tenant.py`, `campaign.py`, `operations.py`.
  - `app/schemas/` — `CamelSchema` (`alias_generator=to_camel`, `populate_by_name=True`) so Python `snake_case` serializes to frontend `camelCase`.
  - `app/services/` — `compliance.py`, `importers.py`, `dashboard_metrics.py`, `insights.py`, `backup.py`, `serializers.py`, `seeding.py`.
  - `app/routers/` — Modular `/api/v1/*` routers (including `dashboard.py` for `/api/v1/dashboard/summary`).
  - `app/cli.py` — `seed-demo`, `seed-initial`, `update-content`, `run-maintenance`.
- `deploy/` — Ubuntu 22.04/24.04 LTS bare-metal deployment (**no Docker, no Celery**):
  - Nginx serves `frontend/dist/` and proxies `/api/` (or `api.*` subdomain) to Uvicorn (`127.0.0.1:8000`).
  - `systemd` runs `nirvachanops-api.service` and daily `nirvachanops-jobs.timer` (`02:30 Asia/Kathmandu`).
- `.github/workflows/` — `ci.yml` (frontend + backend checks) and `deploy-pages.yml` (`VITE_DEMO_MODE=true` static build).

## Key Conventions
- **Python compatibility:** Target Python `3.10+` (`3.11`/`3.12` in production/venv).
- **JSON casing:** Frontend expects `camelCase` (`wardId`, `toleId`, `nameEn`, `nameNe`, `householdsEst`, `pollingStationId`, `voterNumber`, `candidatePost`, `hasReceipt`, `isTraining`). Always inherit from `CamelSchema` in `backend/app/schemas/base.py`.
- **Error format:** Return HTTP `4xx` with `{"detail": "<message>", "code": "<MACHINE_CODE>"}` via `HTTPException(detail={"detail": ..., "code": ...})`.
- **IDs in multi-tenant tables:** Composite primary keys `<tenant_id>:<short_id>` in DB, serialized with `short_id` as JSON `id` so frontend short IDs (`W3`, `T301`, `PS4`, `ISS-01`) stay clean.
- **Timezone:** Window checks use `Asia/Kathmandu` (`ZoneInfo("Asia/Kathmandu")`); simulated `X-Campaign-Clock` header works only when `ALLOW_CLOCK_SIMULATION=true`.

## Verification Commands
- Frontend: `cd frontend && npm test && npm run build`
- Backend: `cd backend && .venv/bin/pytest -v && .venv/bin/ruff check .`
- Deploy script: `bash -n deploy/setup_ubuntu.sh`
