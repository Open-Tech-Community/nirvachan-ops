# Domain Rules, Compliance & RBAC

Derived from Nepal's **Individual Privacy Act, 2075** and **Election Code of Conduct (2084 BS)**. Enforced both server-side (`backend/app/`) and in client helpers (`frontend/src/utils/`).

## 1. Zero Voter Political Profiling
- `voters` stores **only**: `name_en`, `name_ne`, `voter_number`, `ward_code`, `polling_station_id`.
- `parse_sanitized_voter_csv` strips disallowed columns (`phone`, `mobile`, `citizenship`, `citizenship_no`, `dob`, `date_of_birth`, `caste`, `ethnicity`, `religion`, `party`, `political_affiliation`, `support_score`, `voting_intention`) and records stripped headers in `audit_logs`.
- Public station finder (`/api/v1/public/station-lookup?q=...`) requires `len(q) >= 2`, returns max `10` neutral matches, and is rate-limited (`30 req/min/IP`).

## 2. Campaign Window & Door-to-Door Limits
- `visits.status` enum: `met | not_home | do_not_visit`.
- **No Continuous Volunteer GPS Tracking:** Field shift hours and online presence rely strictly on explicit volunteer check-in/check-out (`volunteer_shifts` via `POST /api/v1/volunteers/shifts/check-in` and `check-out`) and sync timestamps (`volunteers.last_sync_at`) — never background GPS tracking.
- `is_timestamp_allowed_in_window(ts, election_date_ad)` enforces:
  - Within `17` days before `election_date_ad` (`days_before <= 17`).
  - Outside the `48-hour` silence period (`days_before > 2`).
  - Hours strictly `07:00`–`19:00` (`Asia/Kathmandu`).
- **48-Hour Silence Period Pace & Readiness:** `dashboard_metrics.py` / `dashboardMetrics.js` compute `daysToSilence` (`max(0, daysToPolling - 2)`), required daily canvassing pace vs 7-day active average (`on_track | behind | silence | pre_window | completed`), pre-silence booth agent / *Muchulka* / sync health checklist items, and strictly role-filtered compliance alerts (`alerts` in `GET /api/v1/dashboard/summary` never leak finance alerts to ward/volunteer/sysadmin roles or cross-ward data to ward-scoped roles).
- Real visits (`isTraining=false`) failing the check are stored in `rejected_visits` and never increment `toles` counters.
- Practice visits (`isTraining=true`) bypass the window check and never increment `toles` counters.
- Offline sync (`POST /api/v1/sync`) is idempotent via `clientOfflineId` and applies the same window validation per queued visit.
- `toles.team_size` must satisfy `1 <= team_size <= 25` (`422` otherwise).
- `POST /api/v1/events` blocks scheduling outside the 17-day window or inside the 48h silence period (`422`).
- `POST /api/v1/notices` targets active volunteers only — never voters.

## 3. Consent, Erasure & Device Wipes
- `follow_ups` requires `consentGiven=true` and non-empty `consentTextNe` (`422` otherwise; DB `CheckConstraint`).
- Deleting a follow-up (`DELETE /api/v1/follow-ups/{id}`) or deactivating a volunteer (`POST /api/v1/volunteers/{id}/toggle-status`) queues a `device_wipes` row for next sync.
- 30-day post-results erasure (`POST /api/v1/admin/post-results-erasure` & `cli.py run-maintenance`):
  - **Deletes:** `voters`, `visits`, `rejected_visits`, `follow_ups`, `volunteer_shifts`.
  - **Resets:** `toles.met`, `not_home`, `do_not_visit` to `0`.
  - **Retains:** `transactions`, `paid_ads`, anonymized `issues`, `audit_logs`.
  - **Queues:** bulk `post_results_30d_erasure` device wipe.

## 4. Finance & Spend Ceilings
- Income with `method='cash'` and `amount > 25000` returns `cashViolationAlert: true`.
- Spend per `candidatePost` (`Mayor`, `Deputy Mayor`, `Ward Chair`) sums `transactions (expense) + paid_ads` against `mayor_limit` / `ward_limit` and flags `>= 80%`.

## 5. RBAC & Ward Scoping (`dependencies.py`)
| Role (`role_id`) | Allowed Tabs | Restrictions |
| --- | --- | --- |
| `campaign_manager` | All 10 `/app/*` tabs | Full tenant access; 2FA when `two_factor_enforced` |
| `candidate` | `overview, map, issues, finance, events, polling, reports` | Read-only summaries |
| `ward_coordinator` | `overview, map, field, voters, issues, events, reports` | Server-scoped to `assigned_ward_id` (ignores client `wardId`) |
| `volunteer` | `field, voters, issues` | Server-scoped to `assigned_ward_id` |
| `finance_officer` | `finance, reports` | 2FA when `two_factor_enforced` |
| `polling_desk` | `polling, reports` | Polling stations & incidents |
| `system_admin` | `overview, admin` | **`403 Forbidden` on `/voters`**; `voters: []` in bootstrap |
| `platform_admin` | `/platform/*` (`customers, billing, plans, audit`) | Disabled (`403`) unless `PLATFORM_CONSOLE_ENABLED=true` |
