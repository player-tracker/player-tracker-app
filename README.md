# Player Tracker Basketball: SaaS build

The multi-tenant academy platform, built from the development kit. The old offline app at https://player-tracker.github.io/ stays untouched until cutover is approved.

## What is here

| File | What it is |
|---|---|
| `SCHEMA-AND-CONTRACTS.md` | the contract: tables, roles, policies, RPCs, error codes. Read this before writing code. |
| `0001_init.sql` | schema, helper functions, entitlement triggers, audit, export |
| `0002_rls.sql` | row level security for every table, role scoping |
| `0003_bootstrap.sql` | academy creation in one transaction |
| `0004_platform_admin.sql` | platform admin functions |
| `0005_column_privileges.sql` | owners cannot change plan or status |
| `test_isolation.py` | 30 automated checks against the live development database |
| `make_admin_user.py` | creates the development platform-admin user |

## Development database

- Supabase project `kukavjgvyysjcukxdiit`, region eu-west-1, free tier.
- Migrations are applied in numeric order. Never edit an applied file; add the next number.
- Fake data only. No real child data, no secrets in this repository.

## Run the tests

```bash
python3 test_isolation.py
```

It creates two academies with their own owners, a coach and a parent, then proves that academy B cannot read, write, delete or export anything belonging to academy A, that the free plan limits hold, that a plan cannot be changed from the browser, and that money is integer piasters with partial payments and an overpayment guard. Exit code 0 means all checks passed.

## Rules for everyone building here

1. The database enforces tenancy, roles and limits. The browser is not trusted, ever.
2. Money is integer piasters. No floats anywhere.
3. Every new table gets `academy_id`, RLS enabled, and a policy per role.
4. A change to the contract is a change to `SCHEMA-AND-CONTRACTS.md` in the same commit.
5. No claim of "working" without a test that proves it against the live database.
