# NirvachanOps AI Context Index

Read only the file(s) relevant to your task instead of scanning large source files (`CampaignContext.jsx`, `demoData.js`, `seeding.py`, `translations.js`).

| File | When to Read |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Repo layout, runtime stack, conventions (`CamelSchema`, demo vs live mode), verification commands |
| [DOMAIN_AND_COMPLIANCE.md](./DOMAIN_AND_COMPLIANCE.md) | Legal guardrails (Privacy Act 2075 & 2084 Code of Conduct), RBAC roles, ward scoping, window lock |
| [API_AND_SCHEMA.md](./API_AND_SCHEMA.md) | PostgreSQL/SQLAlchemy tables, `/api/v1/*` router map, CLI commands |
| [FRONTEND_AND_DEPLOY.md](./FRONTEND_AND_DEPLOY.md) | Frontend context/offline queue, GitHub Pages `VITE_DEMO_MODE=true`, Ubuntu `setup_ubuntu.sh` |

## Hotspots to Avoid Reading Whole
- `frontend/src/data/demoData.js` (877 lines) — static Kirtipur 2084 preset.
- `frontend/src/i18n/translations.js` — EN/NE dictionary.
- `frontend/src/context/CampaignContext.jsx` — ~2400 lines; grep for the specific action name before reading.
- `backend/app/services/seeding.py` (~980 lines) — demo seed + `seed_initial_production` + `update_tenant_content`.
