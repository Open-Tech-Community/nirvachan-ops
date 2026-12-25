# NirvachanOps — Nepal Local Election Campaign Dashboard (2084 BS)

A privacy-first, open-source campaign operations desk and public candidate portal built for local-level elections in Nepal using React, Vite, and Tailwind CSS.

**Live Demo (GitHub Pages):** [https://open-tech-community.github.io/nirvachan-ops/](https://open-tech-community.github.io/nirvachan-ops/)

## Why This Exists & Current Status

This project is released openly as a small contribution toward closing the **quality-software gap** and improving **ease of access to reliable civic technology for everyone**—because fair, well-organized tools belong in the hands of every local campaign, not just well-funded teams. That is what practical democracy looks like.

> **Work in Progress (Frontend Demo Only):** This is **not the complete version** yet. What is live today is the **frontend prototype** with demo data persisted in browser `localStorage`. **The backend system is currently on the way** (server-side API, isolated multi-tenant database with PostGIS, real authentication & 2FA, encrypted backups, and offline sync endpoints). Before any live election deployment in Nepal, a Nepali lawyer should also review voter-roll imports, visit workflows, consent text, and data retention against the **Individual Privacy Act, 2075** and the **2084 Election Code of Conduct**.

---

## Screenshots

### Staff Sign-In (Private Operations Portal)
![Campaign Staff Sign In](./screenshots/01-staff-sign-in.png)

### Public Candidate Website
![Public Candidate Website](./screenshots/02-public-candidate-site.png)

### Today's Briefing & Field Operations
![Today's Briefing Dashboard](./screenshots/03-todays-briefing-dashboard.png)

### Campaign Finance & Paid Online Ads Ledger
![Finance and Ads Ledger](./screenshots/04-finance-and-ads-ledger.png)

---

## Core Principles & Guardrails

- **No Voter Political Profiling:** Households store visit status only (`Met`, `Not Home`, `Do Not Visit`). No voting intention, support scores, party affiliation, caste, religion, citizenship number, or date of birth are recorded.
- **Role-Based & Ward-Scoped Views:** Supports Campaign Manager, Candidate, Ward Coordinator (own ward), Volunteer (own turf & ward), Finance Officer, Polling Desk, and System Admin (no voter records by default).
- **Ground Issue Solving:** Ward coordinators and field teams triage neighborhood issues through **Reported → Field Verified → Escalated to Agency → Resolved** with municipal/utility assignment and timestamped verification notes.
- **Campaign Window Lock & Practice Mode:** Simulates the 17-day campaign window, 7 AM–7 PM door-to-door cutoff, 48-hour silence period, and offline sync validation—while allowing dry runs anytime in `[TEST]` Practice Mode.
- **Bilingual & Dual-Calendar:** Supports English and Nepali Unicode (`नेपाली`) with Bikram Sambat (`2083/2084 BS`) + Gregorian (`AD`) dates and `NPR` formatting.

---

## Portals & Routes

| Path | Portal | Access |
| --- | --- | --- |
| `/` / `/login` | Private Campaign Sign In | Public entry for staff login & 1-click demo accounts |
| `/public` | Public Candidate Website | Open to voters (manifesto, neutral polling-station finder, live ground issues, events, ad/spend disclosures, issue form) |
| `/app/overview` | Today's Briefing | Authenticated staff (days to polling, coverage, spend, priority toles, 2022/2084 targets) |
| `/app/map` | Ward & Walk Sheets | Interactive MapLibre GL JS + OpenStreetMap vector map (`OpenFreeMap`), ground issue & event overlays, offline GeoJSON & schematic SVG fallback, printable walk sheet table, ratings, ≤25 turf team assignments |
| `/app/field` | Field Log & Sync | Household visit capture, offline queue simulation, hourly chart, sync rejections |
| `/app/voters` | Voter Station Finder | Instant Nepali/English search by Name, Voter Number, and Polling Station only + printable neutral voter slip (*मतदाता पर्ची*) |
| `/app/issues` | Ground Issues Desk | Master-detail case resolution workflow + Nepali consent-gated resident callbacks |
| `/app/finance` | Finance & Ads | Income/expense ledger, 80% ceiling alerts, >NPR 25,000 cash alerts, paid online ads, CSV export |
| `/app/events` | Events & Notices | Campaign-window-locked event scheduler & volunteer-only notices |
| `/app/polling` | Polling Day Desk | Station turnout, booth agent check-in & *Muchulka* status, editable 7-position ballot tallies, and outside-station incident tracking |
| `/app/reports` | Reports & Insights | Multi-filter campaign analytics (ward, date range, tole rating, issue stage, candidate post), automated operational insights, and downloadable Unicode-safe PDFs |
| `/app/admin` | Campaign Setup & Team | Self-service local-level setup, GeoJSON boundary & privacy-stripped voter CSV imports, volunteer onboarding/remote sign-out, 30-day erasure, audit log |
| `/platform/` | Platform Operator Panel | **Locked** (`PLATFORM_CONSOLE_ENABLED = false` in `src/context/CampaignContext.jsx`) for operator-only enablement later |

### Demo Credentials

On the sign-in page, click **Enter as Demo Campaign Admin** or sign in with:

- **Demo Campaign Admin:** `admin@kirtipur2084.org.np` / `demo-admin-2084` (2FA code: `208401`)
- **Ward 3 Coordinator:** `binita.w3@kirtipur2084.org.np` / `ward3-coord-2084`
- **Field Volunteer:** `asha.vol@kirtipur2084.org.np` / `volunteer-2084`
- **Finance Officer:** `finance@kirtipur2084.org.np` / `finance-2084` (2FA code: `208401`)
- **Polling Desk:** `desk@kirtipur2084.org.np` / `polling-2084`

---

## Tech Stack

- **React 19** + **Vite 8**
- **Tailwind CSS v4** (`@tailwindcss/vite`)
- **MapLibre GL JS** + **OpenStreetMap** vector tiles ([OpenFreeMap](https://openfreemap.org/) `positron` & `liberty` styles) with GeoJSON ward/tole layers and offline local-GeoJSON / schematic SVG fallback
- **jsPDF** for downloadable English & Nepali Unicode campaign PDF reports
- **Lucide React** icons
- **Typography:** `IBM Plex Sans`, `Newsreader`, `IBM Plex Mono`, and `Noto Sans Devanagari`

---

## Local Development

### Prerequisites

- **Node.js** `20+` (tested on `v22.22.1`) and **npm**

### Setup & Run

```bash
npm install
npm run dev
```

Run the unit test suite (campaign-window compliance, Bikram Sambat helpers, GeoJSON & privacy-stripped CSV importers):

```bash
npm test
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

### Production & GitHub Pages Build

```bash
# Standard production build
npm run build

# GitHub Pages build (with /nirvachan-ops/ base path)
GITHUB_PAGES=true npm run build
```

### Hosting on GitHub Pages

This repository includes [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) to build and deploy `dist/` automatically on push to `main` or `master`:

1. Push this repository to GitHub (`Open-Tech-Community/nirvachan-ops`).
2. In GitHub, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. The workflow deploys the live site to **https://open-tech-community.github.io/nirvachan-ops/**.

---

## Project Structure

```text
├── index.html
├── package.json
├── vite.config.js
├── screenshots/                        # Demo screenshots referenced in README
└── src/
    ├── App.jsx                         # Portal router & global toast
    ├── main.jsx
    ├── index.css                       # Tailwind v4 & design tokens
    ├── context/CampaignContext.jsx     # State, localStorage persistence, BASE_URL routing & rules
    ├── data/demoData.js                # Demo Kirtipur wards, GeoJSON toles, stations, voters, finance & accounts
    ├── i18n/translations.js            # English & Nepali UI dictionary
    ├── utils/
    │   ├── bsDate.js                 # Bikram Sambat (2083/2084) & NPR formatters
    │   ├── importers.js              # Sanitized voter CSV & GeoJSON tole parsers
    │   ├── reportInsights.js         # Filtered campaign insight & KPI aggregator
    │   ├── reportPdf.js              # Multi-page Unicode PDF generator (jsPDF)
    │   └── __tests__/                # Vitest unit tests for compliance, importers & reports
    └── components/
        ├── Layout.jsx                  # Authenticated sidebar shell & role/clock simulators
        ├── LoginScreen.jsx             # Private login & 1-click demo access
        ├── PublicCandidateSite.jsx     # Voter-facing candidate website
        ├── OverviewScreen.jsx
        ├── WardMapScreen.jsx           # OSM vector map, schematic SVG & printable walk sheets
        ├── MapLibreWardMap.jsx         # MapLibre GL JS + OpenStreetMap/OpenFreeMap renderer
        ├── FieldActivityScreen.jsx
        ├── VoterLookupScreen.jsx
        ├── IssuesFollowUpsScreen.jsx
        ├── FinanceScreen.jsx
        ├── EventsNoticesScreen.jsx
        ├── PollingDeskScreen.jsx
        ├── ReportsScreen.jsx           # Filtered insights, ward/finance breakdowns & PDF download
        ├── AdminSetupScreen.jsx
        ├── PlatformAdminScreen.jsx     # Platform customers & billing console (locked by default)
        └── PlatformLockedScreen.jsx    # Operator-only lock screen for /platform/
```

---

## Roadmap (What's Next)

- [x] **Frontend Operations Demo:** Private staff workspace, ground-issue resolution desk, walk sheets, voter station finder, finance/ads compliance, and public candidate website
- [ ] **Backend System (In Progress):** REST/API service, PostgreSQL + PostGIS tenant isolation, server-enforced 2FA, audit trails, encrypted backups, and offline sync queue
- [ ] **SMS & Field PWA:** Local SMS gateway integration for 2FA/team notices and installable offline mobile caching
- [ ] **Legal & Load Gate:** Legal review of Nepali consent & voter-roll fields plus pre-window load testing

---

## Contributing & License

Contributions are welcome—please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) first. Released under the [MIT License](./LICENSE).
