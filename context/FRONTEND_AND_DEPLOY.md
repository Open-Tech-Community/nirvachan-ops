# Frontend Integration & Deployment Context

## Frontend Modes (`frontend/src/context/CampaignContext.jsx`)
- **Demo Mode (`VITE_DEMO_MODE=true`):**
  - Used for GitHub Pages (`deploy-pages.yml`) and standalone local UI testing.
  - Hydrates from `demoData.js` + `localStorage` (`nirvachan_ops_demo_v4`).
  - Exposes 1-click Demo Login buttons, simulated role switcher, and `CLOCK_SCENARIOS` simulator.
  - Uses `frontend/src/utils/dashboardMetrics.js` (`buildDashboardSummary`) to compute identical `goalProgress`, `kpis`, `dailySeries`, `dispositionSplit`, `topVolunteers`, `recentVisits`, `alerts`, and `readiness` offline.
- **Live API Mode (`VITE_DEMO_MODE=false`, default for real servers):**
  - Uses `apiClient` (`src/api/client.js`) with JWT stored in `nirvachan_ops_token`.
  - Initializes domain lists empty (`[]`), fetches `/public/bootstrap` when unauthenticated (for `/public` and `/login` campaign title), and `/auth/me` + `/campaign/bootstrap` when signed in.
  - Fetches `/api/v1/dashboard/summary` when signed in (with `dashboardMetrics.js` as optimistic fallback) and refreshes on timeframe/filter/visit/sync/shift updates.
  - `activeClock` computes real Nepal Time (`Asia/Kathmandu`) dynamically; demo role/clock/reset controls are hidden.
  - `offlineQueue` remains persisted in `localStorage` (`nirvachan_ops_offline_queue`) and flushes to `POST /api/v1/sync`.

## GitHub Pages Notes
- Built with `GITHUB_PAGES=true VITE_DEMO_MODE=true` from `frontend/` (`base: '/nirvachan-ops/'`), copying `dist/index.html` to `dist/404.html`.
- Deep-link refreshes (e.g. `/nirvachan-ops/app/reports`) return HTTP `404` status from GitHub's CDN while serving `404.html` so the React SPA still boots; Nginx (`try_files`) returns `200 OK` in production.

## Ubuntu Server Deployment (`deploy/`)
- Script: `sudo bash deploy/setup_ubuntu.sh` (Ubuntu 22.04/24.04 LTS, Nginx + Uvicorn `systemd` + PostgreSQL 16 + UFW + Certbot + daily `systemd` maintenance timer).
- **First-time install** (when `/opt/nirvachanops/backend/.env` does not exist):
  - Does **not** ask "content-only vs first-time"; prompts for topology (Option A two subdomains or Option B single domain `/api`), domains, SSL, DB creds, keys, initial admin, and **Content Choice** (default sample vs interactive custom vs JSON file).
  - Tells the installer they can finish system setup first and re-run the script later for content-only updates.
- **Re-run** (when `/opt/nirvachanops/backend/.env` exists):
  - Prompts `[1] Content only (Recommended)` (runs `python -m app.cli update-content` without touching packages/DB/Nginx/SSL) or `[2] Full system & database re-install`.
  - When pulling code updates onto an existing live server, run `.venv/bin/alembic upgrade head` inside `/opt/nirvachanops/backend` (e.g. for `7a1f3c2d8e91_add_volunteer_user_id_and_shifts`) before restarting `nirvachanops-api.service`.
