# API contracts (v1)

The documented JSON API in front of the Postgres database. `api/server.js` implements it; it forwards the caller's JWT to the database and never decides permissions itself. Row level security answers every request.

Base URL locally: `http://127.0.0.1:8000`. All bodies and responses are JSON, UTF-8. Auth is `Authorization: Bearer <token>` from `/api/login` or `/api/register`.

## Conventions

- IDs are UUID strings. Dates are `YYYY-MM-DD`. Money is integer piasters (350.00 EGP = `35000`).
- The client never sends `academy_id`; the server takes it from the caller's membership.
- Lists return a JSON array. Single objects return the object. DELETE returns 204.
- Errors: HTTP status plus `{ "error": "<code>", "message": "<text>" }`.
  - `400` with `plan_limit_teams`, `plan_limit_players`, `plan_limit_users`, `payment_exceeds_invoice`, `session_conflict`, `invoice_academy_mismatch`
  - `401 unauthorized`, `403 forbidden`, `404 not_found`, `409 conflict`

## Auth and academy

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/register` | `{academy, email, password}` (password 12+ chars) | `201 {token, academy_id, email}` |
| POST | `/api/login` | `{email, password}` | `200 {token, refresh_token, expires_in}` |
| POST | `/api/logout` | – | `204` |
| GET | `/api/me` | – | `{user_id, email, role, display_name, academy{...}, plan}` |
| GET | `/api/plans` | – | array of plan rows with prices in piasters |
| GET | `/api/health` | – | `{ok:true}` |

## Resources

Same shape for every resource: `GET /api/<resource>` (optional PostgREST-style query: `select`, `order`, `limit`, and column filters), `POST /api/<resource>`, `GET|PATCH|DELETE /api/<resource>/:id`.

| API resource | Table | Stage | Notes |
|---|---|---|---|
| `teams` | teams | P2 | `{name, age_group}` |
| `players` | players | P2 | `{team_id, name, birth_date, position, jersey, guardian_name, guardian_phone, active}` |
| `courts` | courts | P2 | `{name}` |
| `trainings` | sessions | P2 | `{team_id, court_id, coach_id, date, start_at, end_at, title, kind}`; parts go through `/api/trainings/:id` then `session_parts` |
| `attendance` | attendance | P2 | `{session_id, player_id, status}`; statuses present/absent/late/excused |
| `evaluations` | evaluations | P2 | `{player_id, team_id, coach_id, date, shooting..discipline, behaviour, note}` |
| `matches` | games | P3 | `{team_id, date, opponent, our_score, their_score, status}` |
| `match_stats` | game_stats | P3 | box score line per player |
| `invoices` | invoices | P4 | `{player_id, month:"YYYY-MM", amount_piasters}` |
| `payments` | payments | P4 | `{invoice_id, date, amount_piasters, method, reference}` |
| `users` | members | P2/P5 | membership list; invites below |
| `audit` | audit_log | P3 | read-only, owner only |

## Still to be added (owner of the endpoint in brackets)

| Path | Stage | Owner |
|---|---|---|
| `GET /api/dashboard` | P2 | Builder 1 |
| `POST /api/attendance/bulk` | P2 | Builder 1 |
| `POST /api/invite`, `POST /api/invite/accept` | P2 | Foundation |
| `POST /api/matches/:id/finalize` | P3 | Builder 2 |
| `GET /api/reports/player/:id`, `/api/reports/team/:id`, `/api/reports/attendance` | P3 | Builder 2 |
| `POST /api/sync/batch` | P5 | Foundation |
| `GET /api/admin/backup`, `POST /api/admin/restore` | P5 | Foundation |

## Billing (P4)

Money is integer piasters everywhere. The database owns every money rule; the API
never computes a balance and never takes an amount from the browser.

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/invoice_balances` | – (filters: `id`, `player_id`, `month`, `academy_id`; plus `select`, `order`, `limit`, `offset`) | array of `{id, academy_id, player_id, month, amount_piasters, paid_piasters, balance_piasters}`, all integers |
| POST | `/api/billing/checkout` | `{invoice_id}` | `201 {checkout_id, invoice_id, amount_piasters, currency:"EGP", provider, status, redirect_url, expires_at, live:false, reused:false}`; `200` with `reused:true` when an open intent for the same amount already exists |
| POST | `/api/billing/webhook?provider=paymob&hmac=<signature>` | the provider's own callback body | `200 {received, provider, status, event, duplicate}` where status is `applied`/`duplicate`/`ignored`/`unmatched`/`amount_mismatch`/`rejected` |
| GET | `/api/billing/events` | – (filters: `status`, `type`, `id`; plus `select`, `order`, `limit`) | the caller's academy's event log, owner and accountant only |
| GET | `/api/billing/checkouts` | – | the caller's academy's checkout intents |

The checkout endpoint is a stub: it records an intent for the invoice's live
balance and returns it. It calls no payment provider, holds no keys, and refuses
to run outside test mode (`501 live_payments_disabled`). It answers
`400 invoice_settled` when the balance is zero and `503 billing_not_configured`
when the billing tables are not installed.

The webhook is provider-neutral: events are stored in `billing_events`, keyed by
`unique (provider, provider_event_id)`, and the payment is created in the same
database call. A repeated delivery, including two simultaneous ones, returns
`duplicate` and records no second payment. The signature is checked inside the
database against a secret that never leaves it (`billing_set_secret`, platform
admin only), so the endpoint needs no service key. A wrong or missing signature
is `401 invalid_signature` and writes nothing. Paymob is the first adapter, test
flow only: its documented Transaction Processed field order is in
`api/billing/adapters/paymob.js` and `0006_billing_and_parent_portal.sql`.

## Parent portal (P5)

Read only. Every request is answered by row level security with the caller's own
JWT; the API adds no permission logic of its own. A request for another family's
child gets `404`, the same answer as a child that does not exist.

| Method | Path | Returns |
|---|---|---|
| GET | `/api/parent/children` | array of `{id, name, birth_date, position, jersey, active, team{id,name,age_group}}` for the caller's own children |
| GET | `/api/parent/children/:id` | `{child, summary{present,absent,late,excused,sessions}, attendance[], evaluations[], trainings[], matches[]}`; `404` when the child is not the caller's |
| GET | `/api/parent/invoices` | `{invoices[], totals{invoiced_piasters, paid_piasters, balance_piasters}}` for the caller's own children |
| GET | `/api/parent/payments` | array of that family's payments, with `month` and `player_id` |

Anything else under `/api/parent` is `404`; any method other than `GET` is
`405`. There is no route that takes an academy id.

## Rules for builders

1. Do not change the response shape of an existing endpoint. Add fields, never rename.
2. New endpoints are added here first, in the same commit as the code.
3. Never put a secret in this repository. The API uses the publishable key plus the user's JWT only.
4. Every endpoint you add needs a test in `tests/` that fails without it.
