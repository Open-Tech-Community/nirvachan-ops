# Database Schema, API Routes & CLI

## Database Tables (`backend/app/models/`)
- **Multi-tenant (`tenant.py`):** `platform_plans`, `tenants` (includes `candidate_profile` JSONB, `election_date_ad`, `results_date_ad`, `mayor_limit`, `ward_limit`), `users`, `platform_invoices`, `revoked_tokens`.
- **Campaign core (`campaign.py`):** `wards`, `toles` (`geo_center`, `geo_polygon`, SVG fallback), `polling_stations` (`counts` JSONB for 7 ballot positions), `voters` (strictly no PII/politics), `visits`, `rejected_visits`.
- **Operations (`operations.py`):** `issues`, `issue_notes`, `follow_ups`, `transactions`, `paid_ads`, `events`, `volunteers` (includes nullable `user_id` FK to `users.id`), `volunteer_shifts` (`volunteer_id`, `user_id`, `ward_code`, `tole_id`, `started_at`, `ended_at`, `duration_minutes`, `is_training`), `notices`, `polling_incidents`, `device_wipes`, `audit_logs`.

## API Endpoints (`/api/v1`)
- **Health:** `GET /health`
- **Auth (`auth.py`):** `POST /auth/login` (password + TOTP 2FA), `POST /auth/logout` (revokes JWT `jti`), `GET /auth/me`
- **Public (`public.py`, no auth):** `GET /public/bootstrap`, `GET /public/station-lookup?q=`, `POST /public/issues`
- **Campaign (`campaign.py`):** `GET /campaign/bootstrap` (includes ward-scoped `shifts`), `PATCH /campaign/config`, `PATCH /wards/{wardId}/target`
- **Dashboard (`dashboard.py`):** `GET /dashboard/summary?timeframe=7d|14d|30d|window&wardId=&rating=&includeTraining=` (returns `goalProgress`, `kpis`, `dailySeries`, `dispositionSplit`, `topVolunteers`, `recentVisits`, role-filtered `alerts`, and `readiness`)
- **Toles (`toles.py`):** `GET /toles`, `POST /toles`, `PATCH /toles/{id}/rating`, `PATCH /toles/{id}/turf`, `POST /toles/import-geojson`
- **Field & Sync (`visits.py`):** `GET /visits`, `POST /visits`, `POST /sync` (direct visits and syncs update matching `Volunteer.last_sync_at`), `GET /volunteers/shifts`, `POST /volunteers/shifts/check-in`, `POST /volunteers/shifts/check-out`
- **Voters (`voters.py`):** `GET /voters`, `POST /voters/import-csv` (accepts JSON `csvText` or `multipart/form-data` `file`), `POST /voters/{id}/slip-audit`
- **Issues & Follow-ups (`issues.py`):** `GET/POST /issues`, `PATCH /issues/{id}`, `POST /issues/{id}/notes`, `POST /issues/{id}/mention`, `GET/POST /follow-ups`, `PATCH/DELETE /follow-ups/{id}`
- **Finance (`finance.py`):** `GET /finance/ledger`, `POST /finance/transactions`, `GET/POST /finance/ads`, `GET /finance/export.csv`
- **Events & Notices (`events.py`):** `GET/POST /events`, `GET/POST /notices`
- **Polling (`polling.py`):** `GET /polling-stations`, `PATCH /polling-stations/{id}/{report|tallies|agent}`, `GET/POST /incidents`, `PATCH /incidents/{id}`
- **Reports (`reports.py`):** `GET /reports/insights` (mirrors `frontend/src/utils/reportInsights.js`), `POST /reports/pdf-audit`
- **Admin (`admin.py`):** `GET/POST /volunteers`, `POST /volunteers/{id}/toggle-status`, `POST /admin/backup`, `POST /admin/post-results-erasure`, `GET /admin/audit-logs`
- **Platform (`platform.py`, gated by `PLATFORM_CONSOLE_ENABLED=true`):** `GET /platform/bootstrap`, tenant CRUD/suspend/SMS/backup, invoice create/paid/remind/void, plan update.

## Backend CLI (`python -m app.cli`)
- `seed-demo` — Seeds Kirtipur 2084 demo dataset + demo users.
- `seed-initial` — Creates production tenant (`CMP-PROD-2084-01`), empty wards, and `campaign_manager` user with TOTP secret; accepts `--profile-json`, `--campaign-name-en/ne`, `--party-name`.
- `update-content` — Updates campaign metadata and `candidate_profile` (`--use-default-sample`, `--profile-json`, or field flags) on an existing tenant.
- `run-maintenance` — Runs encrypted `pg_dump` backup + 14-day pruning + 30-day post-results erasure check.
