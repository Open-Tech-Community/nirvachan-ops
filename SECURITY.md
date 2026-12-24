# Security Policy

## Scope of This Repository

This repository is a **frontend-only demo prototype** (`React` + `Vite`) using synthetic demo data persisted in browser `localStorage`.

- **Do not deploy this prototype directly to production with real voter or campaign data.**
- A production deployment requires a hardened backend (e.g. PostgreSQL + PostGIS with tenant isolation), server-side authentication and two-factor verification, encrypted storage at rest/in transit, server-enforced audit logs, and legal clearance from a Nepali lawyer.

## Reporting a Vulnerability

If you discover a security or privacy issue in this codebase (such as unintended exposure of voter/resident data, XSS, or broken access-control logic):

1. **Do not** open a public GitHub issue with exploit details.
2. Report it privately via GitHub Security Advisories (**Security → Advisories → Report a vulnerability**) on this repository.
3. Include steps to reproduce and the affected component/file path.
