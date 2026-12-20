# Player Tracker Basketball: SaaS build

The multi-tenant academy platform. The old offline app at https://player-tracker.github.io/ stays untouched until cutover is approved.

## Layout

| Path | What it is |
|---|---|
| `docs/SCHEMA-AND-CONTRACTS.md` | database contract: tables, roles, policies, RPCs, error codes |
| `docs/API-CONTRACTS.md` | HTTP API contract, exact fields for the UI, open questions |
| `docs/PRODUCT-AR.md`, `docs/plans.json`, `docs/API-AND-MIGRATION.md` | the development kit's spec documents |
| `docs/GUESSES.md` | the UI's assumptions, awaiting product decisions |
| `docs/ROUTES.md` | how to add API endpoints without editing server.js |
| `supabase/migrations/0001..0007` | schema, RLS, bootstrap, platform admin, column privileges, invites, trial |
| `api/server.js` | the JSON API in front of Postgres; forwards the caller's JWT so RLS decides |
| `routes/` | one file per module, auto-mounted |
| `tests/test_isolation.py` | 30 isolation, role, plan and money checks against the live database |
| `web/` | the interface: 14 screens, Arabic RTL and English, both themes |

## Run it

```bash
node api/server.js          # http://127.0.0.1:8000
python3 tests/test_isolation.py
```

Then open `web/index.html` with `window.PT_API_BASE` pointing at the API.

## Rules

1. The database enforces tenancy, roles and limits. The browser is never trusted.
2. Money is integer piasters. No floats anywhere.
3. Every new table gets `academy_id`, RLS enabled, and a policy per role.
4. A contract change updates `docs/API-CONTRACTS.md` in the same commit.
5. No claim of "working" without a test that proves it against the live database.
6. Fake data only. No real child data, no secrets in this repository.
