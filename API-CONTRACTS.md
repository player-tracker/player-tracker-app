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
| `POST /api/billing/checkout`, `POST /api/billing/webhook` (Paymob adapter, test flow only) | P4 | Builder 3 |
| `GET /api/parent/children`, `/api/parent/children/:id`, `/api/parent/invoices`, `/api/parent/payments` | P5 | Builder 3 |
| `POST /api/sync/batch` | P5 | Foundation |
| `GET /api/admin/backup`, `POST /api/admin/restore` | P5 | Foundation |

## P2 shapes owned by the core module (Builder 1)

Documented here before the code that calls them, per rule 2. The client in
`web/modules/core` is written against exactly these shapes.

### `GET /api/dashboard`

One call for the home screen. The academy comes from the caller's membership, never
from the request.

```json
{
  "date": "2026-12-20",
  "counts": { "teams": 3, "players_active": 11, "players_total": 12, "courts": 2 },
  "sessions_today": [
    {
      "id": "uuid",
      "team_id": "uuid",
      "team_name": "فريق البراعم",
      "court_id": "uuid",
      "court_name": "ملعب الصالة",
      "start_at": "17:00:00",
      "end_at": "18:30:00",
      "title": "تدريب مهارات",
      "kind": "training",
      "attendance": { "total": 4, "recorded": 2, "unrecorded": 2, "present": 2, "absent": 0, "late": 0, "excused": 0 }
    }
  ],
  "attendance_today": { "total": 4, "recorded": 2, "unrecorded": 2, "present": 2, "absent": 0, "late": 0, "excused": 0 },
  "recent_evaluations": [
    { "id": "uuid", "player_id": "uuid", "player_name": "أحمد سامي", "date": "2026-12-15", "behaviour": 4, "average": 2.7 }
  ]
}
```

Rules: `total` is the active roster of the session's team; `recorded` counts
attendance rows only; `unrecorded = total - recorded` and is **not** part of
`absent`. `average` is the mean of the scored criteria (not behaviour). `plan` may
be added as `{code, max_teams, max_active_players, max_users}`.

### `POST /api/attendance/bulk`

Upsert one session's attendance in a single call.

```json
{ "session_id": "uuid", "records": [ { "player_id": "uuid", "status": "present", "note": "" } ] }
```

- `status` is one of `present`, `absent`, `late`, `excused`.
- Upsert on the existing `unique (session_id, player_id)`: an existing row is
  updated, a missing one inserted. A player left out of `records` keeps whatever
  they had (a missing row means "not recorded", never "absent").
- `200 { "saved": 2 }`. `400 invalid_request` for an unknown status or a record
  outside the caller's academy; `403 forbidden` when RLS refuses; `404 not_found`
  when the session is not visible to the caller.

### `session_parts`

`session_parts` is a normal generic resource next to the others:
`GET /api/session_parts` (filter `session_id=eq.<uuid>`, `order=position.asc`),
`POST /api/session_parts` `{session_id, name, minutes, position}`,
`PATCH|DELETE /api/session_parts/:id`.
It is already readable nested: `GET /api/trainings?select=*,session_parts(*)`.
Server work needed: add `session_parts: 'session_parts'` to the `TABLES` map.

## Rules for builders

1. Do not change the response shape of an existing endpoint. Add fields, never rename.
2. New endpoints are added here first, in the same commit as the code.
3. Never put a secret in this repository. The API uses the publishable key plus the user's JWT only.
4. Every endpoint you add needs a test in `tests/` that fails without it.
