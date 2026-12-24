# Contributing to NirvachanOps

Thank you for contributing! Please review the project's scope and privacy guardrails before opening a pull request.

## Non-Negotiable Privacy & Scope Rules

Contributions **must not** introduce any out-of-scope features from [Nepal local election campaign dashboard requirements.md](./Nepal%20local%20election%20campaign%20dashboard%20requirements.md):

1. **No voter political profiling:** Do not add fields for voting intention, support scores, party affiliation, caste, religion, citizenship number, or date of birth on voters or households.
2. **No polling-day voter tracking or transport:** Do not track whether an individual voter has cast a ballot or coordinate voter transport.
3. **No automated/bulk voter outreach:** Team notices are strictly for onboarded active volunteers, never voters.
4. **No voter inducements:** Do not track cash or gifts distributed to voters.

## Development Workflow

1. Fork the repository and create a feature branch:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. Install dependencies and start the dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Verify the production bundle builds cleanly before opening a PR:
   ```bash
   npm run build
   ```
4. Keep changes focused, preserve existing comments/docstrings, and test both English and Nepali (`नेपाली`) views where UI text changes.
