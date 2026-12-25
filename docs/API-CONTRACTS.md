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

One call for the home screen. The shape is the final one in §10 ("GET /api/dashboard
(final, complete)"); this section used to hold an earlier draft and must not drift
from §10. The client in `web/modules/core` normalises exactly the §10 fields and
never recomputes a total from lists.

### `POST /api/attendance/bulk`

Upsert one session's attendance in a single call.

```json
{ "session_id": "uuid", "records": [ { "player_id": "uuid", "status": "present", "note": "" } ] }
```

- `status` is one of `present`, `absent`, `late`, `excused`.
- Upsert on the existing `unique (session_id, player_id)`: an existing row is
  updated, a missing one inserted. A player left out of `records` keeps whatever
  they had (a missing row means "not recorded", never "absent").
- `200 { "saved": 2, "records": [ ...attendance rows... ] }`. `400 invalid_request`
  for an unknown status or a record outside the caller's academy; `403 forbidden`
  when RLS refuses; `404 not_found` when the session is not visible to the caller.
- Re-sending the same batch updates the same rows and returns the same ids (verified
  live); it never creates duplicates and never answers 409.

### `session_parts`

`session_parts` is a normal generic resource next to the others:
`GET /api/session_parts` (filter `session_id=eq.<uuid>`, `order=position.asc`),
`POST /api/session_parts` `{session_id, name, minutes, position}`,
`PATCH|DELETE /api/session_parts/:id`.
It is readable nested too: `GET /api/trainings?select=*,session_parts(*)`.
The resource is live (create, read back nested and delete are covered by
`tests/core-live.test.mjs`).

### Pro-only tables and the delete order (verified live 20 Dec 2026)

- `courts`, `game_stats`, `invoices` and `payments` raise `pro_required` from a
  database trigger on a free academy. The database error text says `pro_required`,
  but `api/server.js` does not map it in `dbError`, so the client receives
  `400 { "error": "error", "message": "...pro_required..." }`. Mapping it to
  `400 pro_required` is a one-line addition to the `known` list in `dbError`.
- The composite foreign keys added in `0008_security_fixes.sql` are restrictive, so
  a hard delete only works bottom-up: evaluations and attendance, then the session,
  then the players, then the team. The core screens say this in their delete
  confirmations and show the server's 409 instead of pretending the delete worked.
  Deactivating a player (`active=false`) is the supported path once history exists.

## Rules for builders

1. Do not change the response shape of an existing endpoint. Add fields, never rename.
2. New endpoints are added here first, in the same commit as the code.
3. Never put a secret in this repository. The API uses the publishable key plus the user's JWT only.
4. Every endpoint you add needs a test in `tests/` that fails without it.

## 9. For the UI: exact fields the screens will receive

Every row is the database row, so the names below are exact. Money is always piasters. A missing measurement is `null`, never 0.

- team: `{id, academy_id, name, age_group, legacy_id, created_at}`
- player: `{id, academy_id, team_id, name, birth_date, position, jersey, guardian_name, guardian_phone, active, legacy_id, created_at}`. `position` is one of PG/SG/SF/PF/C or `غير محدد`. There is one `name` field, not nameAR/nameEN: the UI should render `name` in both languages until we agree on bilingual names (open question 1 below).
- session (API resource `trainings`): `{id, academy_id, team_id, court_id, coach_id, date, start_at, end_at, title, kind, legacy_id, created_at}`. `start_at`/`end_at` are `HH:MM:SS` strings; `date` is `YYYY-MM-DD`.
- session part (`session_parts`): `{id, academy_id, session_id, name, minutes, position}`
- attendance: `{id, academy_id, session_id, player_id, status, note, created_at}`, `status` is present/absent/late/excused
- evaluation: `{id, academy_id, player_id, team_id, coach_id, date, shooting, dribbling, passing, defense, rebounding, fitness, decision_making, discipline, behaviour, note, created_at}`, each score 1-5 or null
- match (API resource `matches`): `{id, academy_id, team_id, date, opponent, our_score, their_score, status, created_at}`
- box score line (`match_stats`): `{id, academy_id, game_id, player_id, minutes, fgm, fga, three_pm, three_pa, ftm, fta, off_reb, def_reb, assists, steals, blocks, turnovers, fouls}`. Note the names: the UI's `tpm/tpa/oreb/dreb/ast/stl/blk/to/pf` map to `three_pm/three_pa/off_reb/def_reb/assists/steals/blocks/turnovers/fouls`.
- invoice: `{id, academy_id, player_id, month, amount_piasters, created_at}`; balance row: `{id, academy_id, player_id, month, amount_piasters, paid_piasters, balance_piasters}`
- payment: `{id, academy_id, invoice_id, date, amount_piasters, method, reference, created_at}`
- dashboard: `{teams, active_players, sessions_this_month, upcoming_sessions[] (not yet ended, Cairo time), pending_attendance[] (ended this month, no attendance), attendance_pct, evaluation_avg, invoices, overdue_invoices, role}`
- errors: `{error: "<code>", message: "<text>"}` with HTTP 400/401/403/404/409. The UI should switch on `error`, not on the message text.

### Open questions the UI's assumptions raise

1. Bilingual names: the database stores one `name` per team/player. If the product needs Arabic and English names side by side, that is a schema change (two columns) and I need the decision.
2. Attendance screen: it expects one session with a player list, which matches `sessions` + `attendance`. Good, no change.
3. The UI shows branches (`branchesAR/EN`) and courts; `courts` exists, branches do not. Either we add a `branches` table or the UI drops branches.
4. Coaches screen reads `coaches` with a role and teams; in the database a coach is a `members` row plus `team_coaches` rows, so the API needs a `/api/coaches` endpoint (I will add it).

## 10. Shapes the builders are waiting on (final unless someone objects)

### GET /api/dashboard (final, complete)
```json
{
  "teams": 3,
  "active_players": 41,
  "sessions_this_month": 12,
  "upcoming_sessions": [{"id":"...","date":"2026-12-21","start_at":"18:00:00","title":"Skills","team":"U12","kind":"training"}],
  "pending_attendance": [],
  "attendance_pct": 87.5,
  "attendance_records": 48,
  "evaluation_avg": 3.42,
  "evaluated_players_this_month": 21,
  "pending_approvals": 2,
  "upcoming_matches": {"count": 2, "rows": [{"id":"...","team":"U12","opponent":"فريق س","date":"2026-12-24","status":"scheduled","court":null}]},
  "attendance_trend": [{"week":"2026-10-26","pct":84.2}, {"week":"2026-11-02","pct":null}],
  "money": {"billed_piasters": 350000, "collected_piasters": 210000, "outstanding_piasters": 140000},
  "invoices": 40,
  "overdue_invoices": 6,
  "subscription": {"plan":"pro","price_piasters":39900,"launch_price_piasters":27900,"renews_on":"2027-01-03"},
  "role": "owner"
}
```
Rules: `attendance_pct`, `evaluation_avg` and a week's `pct` are `null` when there is no denominator, never 0.
`attendance_records` is that denominator for `attendance_pct`: the number of attendance rows this month
that count (present, absent, late, excused). A screen that prints a percentage prints this next to it, so
"100%" from one saved row reads as "100% of 1". `subscription.price_piasters` is `0` for the free plan and
`launch_price_piasters` is `null`: a zero price and no price are different facts, and the client must not
print a price at all for `plan: "free"`. `money` is `null` for a coach (no money visibility) and `overdue_invoices` is `null` for a coach too. `billed_piasters` is invoices issued in the current month, `collected_piasters` is payments received in the current month, `outstanding_piasters` is the sum of every open balance. `attendance_trend` is the last 8 Monday-based weeks, oldest first. `upcoming_matches.court` is `null` until a court is attached to the fixture. Everything is computed by the server; the client must not recompute totals from lists.

`upcoming_matches.rows` contains only fixtures still ahead: `date >= today` **and** `status = 'scheduled'`.
A cancelled fixture and a match that already carries a result are both excluded, so "upcoming" and
"منتهية" can never appear on the same card.

A match has one state a coach cares about and it is not a field: it is upcoming until it is played, and
cancelled if it was called off. `status = 'final'` on `games` means "this row carries a result", not
"this match is finished as a fact" - the clock decides that. Any list of what is coming shows `قادمة` for
every row in it, because every row is upcoming by construction; the core builder should drop a
finished/final label from that card rather than relabel it.

`pending_approvals` counts players with `active = false`. The schema has no separate "pending" status yet; if the product needs pending/inactive/active as three states, that is a schema change and a decision, not a client-side label.

### invoice_balances: exact shape
```
{id, academy_id, player_id, month, amount_piasters, paid_piasters, balance_piasters}
```
`id` IS the invoice id; there is no separate `invoice_id` column. `paid_piasters` and `balance_piasters` are computed by the database from the payments ledger. The browser must read them, never recompute.

### branches
There is no `branches` table and none is planned in this phase. Branch, court and coach names are free text where they appear. Do not build a branches card; if he wants branches later it becomes its own table with its own migration.

### GET /api/parent/children (builder 3)
```json
[{"id": "...", "name": "أحمد", "team": "U12", "position": "PG", "jersey": 7,
  "attendance_pct": 91.7, "evaluation_avg": 3.8,
  "invoices": [{"id": "...", "month": "2026-12", "amount_piasters": 35000, "paid_piasters": 20000, "balance_piasters": 15000}]}]
```
Only the caller's own children (RLS: `player_guardians`). No ranking, no comparison with other children.

### GET /api/parent/invoices (builder 3)
```json
[{"id": "...", "player_id": "...", "player_name": "أحمد", "month": "2026-12",
  "amount_piasters": 35000, "paid_piasters": 20000, "balance_piasters": 15000}]
```

### The parent portal: one envelope for every /api/parent/* route

The four routes used to answer in three different shapes (a bare list, an object, an object with a
`totals` key), and a read-only portal that dies on a shape surprise is worse than no portal: a
parent sees a broken screen and calls the coach. Every `/api/parent/*` route now answers with an
object whose lists are named keys. No bare arrays.

```
GET /api/parent/children          -> { children: [ {id, name, birth_date, position, jersey, active, team} ], count }
GET /api/parent/children/:id      -> { child, summary, attendance, evaluations, trainings, matches }
GET /api/parent/invoices          -> { invoices: [...], totals: { invoiced_piasters, paid_piasters, balance_piasters } }
GET /api/parent/payments          -> { payments: [...], count }
```

Rules: a list is always a named key, never the body itself. A child that is not this guardian's is
`404 not_found`, the same answer as a child that does not exist. Any method other than GET is
`405 method_not_allowed`. The client reads `data.children || []` and `data.payments || []`, so a
missing key is an empty list, never a crash.

### GET /api/reports/player/:id and /api/reports/team/:id (builder 2)
```json
{"subject": {"id": "...", "name": "..."},
 "period": {"from": "2026-09-01", "to": "2026-12-20"},
 "attendance": {"present": 18, "late": 3, "absent": 2, "excused": 1, "not_recorded": 0, "pct": 87.5},
 "evaluations": [{"date": "2026-12-01", "shooting": 4, "dribbling": 3, "passing": 4, "defense": 3,
                  "rebounding": null, "fitness": 4, "decision_making": null, "discipline": null,
                  "behaviour": 5, "note": ""}],
 "games": [{"date": "2026-12-05", "opponent": "فريق س", "our_score": 65, "their_score": 60,
            "stats": {"minutes": 22, "fgm": 5, "fga": 9, "three_pm": 2, "three_pa": 4, "ftm": 3, "fta": 4,
                      "off_reb": 2, "def_reb": 5, "assists": 4, "steals": 1, "blocks": 0, "turnovers": 2, "fouls": 3}}],
 "derived": {"fg_pct": 55.6, "three_pct": 50.0, "ft_pct": 75.0, "pts": 15, "reb": 7}}
```
`fg_pct`, `three_pct`, `ft_pct` are `null` when the denominator is zero. A missing measurement is `null`, never 0.

### Sessions of kind `match` (rule for builders 1 and 2)
The `games` table owns the fixture and the result. A `sessions` row with `kind='match'` is a scheduling block only: it may hold the team, date, court and time, and it must never carry a score. The games builder reads fixtures from `games`; the core builder may show the block in the calendar. No result is ever written to `sessions`.

### Coach attendance
`coach_attendance` is an API resource: `{id, academy_id, coach_id, date, status}` with the same status values as player attendance. Owner writes; the coach reads their own.

## 11. Games and reports (builder 2) — implemented

Mounted through `api/routes/games.js` (the hook in `api/server.js`); the logic is
`web/modules/games/server/routes.mjs`. The browser module is `web/modules/games/`.

### `POST /api/matches/:id/finalize`
No body. Checks the team total against the sum of the box score lines
`PTS = 2*FGM + 3PM + FTM`.
- `200 {match, box_total, already_final, pts_check:"ok"}` when they match (idempotent: a second call returns `already_final: true`).
- `400 score_mismatch` with `details {our_score, box_total, difference, lines}` when they do not; the match stays as it was.
- `409 match_cancelled` for a cancelled match, `404 not_found` when the match is not visible to the caller.

### `matches` and `match_stats`
Same generic resource behaviour as the rest, served by the module so that:
- `status` accepts `scheduled`, `finished`, `cancelled`; `finished` is stored as the database value `final` (the check constraint in 0001 uses `final`). Any other value is `400 invalid_status`.
- `match_stats` is validated before the insert: `400 invalid_stat_line` with `details [{field, code}]` for `fgm_gt_fga`, `three_pm_gt_fgm`, `three_pm_gt_three_pa`, `three_pa_gt_fga`, `ftm_gt_fta`, `negative_or_not_a_number`.
- `DELETE` answers `403 forbidden` when a policy refuses it instead of the silent 204 PostgREST gives; `404` when the row is not visible at all.

### `GET /api/matches/upcoming?limit=5&team_id=`
Scheduled matches from today on, soonest first, in the match row shape plus the team name:
`[{id, team_id, team_name, date, opponent, our_score, their_score, status}]`. This is the
shape the dashboard can use for upcoming fixtures.

### `GET /api/reports/player/:id`, `GET /api/reports/team/:id`
Shapes exactly as section 10 (`subject`, `period`, `attendance{present,late,absent,excused,not_recorded,pct}`,
`evaluations[]`, `games[]`, `derived{fg_pct,three_pct,ft_pct,pts,reb}`), with these **added** fields (nothing renamed):
- `report` (`player` | `team`), `generated_at`, `academy {name}`
- `evaluation_summary {count, latest, averages{9 criteria}, criteria_without_scores[]}` — `evaluations` stays the raw rows
- `totals` (summed counts and percentages; `null` when the player has no line at all), `averages` (per game, `null` when nothing played)
- team only: `matches {played,wins,losses,draws,points_for,points_against}`, `players[]` (per-player aggregates, `null` where the player never played), `attendance.sessions`
- `missing {…}` counts what is absent rather than zero: `games_without_line`, `players_without_lines`, `matches_without_box_score`, `sessions_without_attendance`
- `?from=YYYY-MM-DD&to=YYYY-MM-DD` filters games, attendance and evaluations by date.

A player game row carries `stats{14 fields}` and the same numbers flattened next to it, plus
`pts`, `reb`, `fg_pct`, `three_pct`, `ft_pct`. `fg_pct` is `null` when `FGA = 0`; a zero is `0`.

### `GET /api/reports/attendance?team_id=&from=&to=`
`{report:"attendance", subject, period, sessions[], players[], totals{present,late,absent,excused,recorded,pct,sessions,not_recorded}, missing{sessions_without_records,players_without_rows}}`.
Attendance rate is `(present + late) / recorded rows`; a session with no rows is `not_recorded`, never absent.

### `GET /api/audit?entity=&entity_id=&before=&limit=`
Owner only: `403 forbidden` for every other role. `{rows[], limit}`, newest first, limit 50 (max 200).

## 11. Errors the API actually returns (complete list)

Every code below is implemented. `api/server.js` holds the one status per code in `ERROR_STATUS`, and
`tests/error-contract.test.mjs` fails if this table, that map and the `fail()` calls disagree, so a
documented code cannot reach a client as a generic `error`.

| HTTP | error code | when |
|---|---|---|
| 400 | `plan_limit_teams` / `plan_limit_players` / `plan_limit_users` | free plan limits reached |
| 400 | `pro_required` | a free academy touched a Pro entity: courts, game_stats, invoices, payments, billing |
| 400 | `payment_exceeds_invoice` | the payment would push the invoice past its total |
| 400 | `invoice_academy_mismatch` | the payment's academy is not the invoice's |
| 400 | `period_total_mismatch` | a billing period's total does not match its parts |
| 400 | `session_conflict` | court, coach or team already booked in that time slot |
| 400 | `player_not_on_game_team` | a box score line for a player outside the game's team |
| 400 | `trial_already_used`, `not_on_free_plan` | the one-time trial has already been used |
| 400 | `invite_not_found`, `invite_expired`, `invite_already_used`, `invite_email_mismatch`, `invite_already_pending` | invite flow |
| 400 | `invalid_request`, `invalid_role`, `weak_password`, `weak_secret`, `invalid_name`, `invalid_theme` | a malformed body, an unknown role, a password under the minimum, an academy name outside 2-80 characters, or a theme that is not light or dark |
| 400 | `unknown_plan`, `unknown_provider`, `invoice_settled`, `email_confirmation_required` | unknown plan code, unknown payment provider, an invoice that is already settled, a sign-up that needs its email confirmed |
| 401 | `unauthorized`, `invalid_credentials`, `invalid_signature` | no token, wrong password, bad webhook signature |
| 403 | `forbidden`, `not_authorized` | the caller has no right to that row or action |
| 404 | `not_found`, `academy_not_found`, `invoice_not_found`, `player_not_found`, `guardian_not_found` | nothing to read, update or delete that the caller can see; a parent link to an email that has no account |
| 405 | `method_not_allowed` | the route exists but not for that method |
| 409 | `email_taken`, `conflict` | duplicate email on register, or a write that conflicts with existing state |
| 413 | `payload_too_large` | the request body is over 1 MB (see "Request size" below) |
| 400 | `height_out_of_range`, `weight_out_of_range`, `measurement_height_out_of_range`, `measurement_weight_out_of_range` | a height outside 50-250 cm or a weight outside 10-250 kg |
| 400 | `measurement_not_in_future` | a measurement dated in the future |
| 422 | `parts_exceed_session` | a session's parts add up to more than the session lasts |
| 503 | `demo_unavailable` | the one-tap demo account is not configured on this deployment (`PT_DEMO_EMAIL` / `PT_DEMO_PASSWORD`) |
| 502 | `demo_failed` | the configured demo account itself could not sign in - a server-side problem, not the visitor's |
| 429 | `rate_limited` | too many failed sign-ins or sign-ups from that address; `Retry-After` and `details.retry_after_seconds` say how long. An account is slowed, never refused |
| 500 | `server_error` | an unexpected failure; the message carries the detail |
| 501 | `live_payments_disabled` | a live payment was attempted while the money path is still fake |
| 503 | `billing_not_configured` | no payment provider is configured for this deployment |

A DELETE that RLS hides returns 404, never 204: the API asks for the deleted rows back and reports 404 when nothing came back.

### Height and weight: a series, not two columns

A coach measures a child twice a season to see growth, so the record is a series and the player row
carries the current value.

- `players.height_cm` and `players.weight_kg` (numeric, nullable) are the current values. **Null means
  not measured** - never 0, never a placeholder.
- `public.player_measurements` holds the series: `{id, academy_id, player_id, measured_at, height_cm,
  weight_kg, created_at}`. Tenant-scoped with the same rules as everything else: owner, coach and
  accountant read; owner and coach write; owner deletes. A parent reads their own child's measurements.
- **One write from the form.** A trigger on `players` writes a measurement row in the same transaction
  whenever `height_cm` or `weight_kg` changes, and writes nothing when the value did not change. No
  client has to remember to do it, and no client can skip it.
- Ranges: height 50-250 cm, weight 10-250 kg. Outside them the write is refused with
  `400 height_out_of_range` / `400 weight_out_of_range` (the measurement table uses
  `measurement_height_out_of_range` / `measurement_weight_out_of_range`). A measurement dated in the
  future is `400 measurement_not_in_future`.
- `GET /api/player_measurements?player_id=eq.<id>&order=measured_at.desc` returns the series for the
  "last change" line the player screen shows.

### Sign-in throttling

`POST /api/login` and `POST /api/register` are limited on **two keys per attempt**, and only failures
count:

- **Address** (`ip:...`, first hop of `X-Forwarded-For` when a proxy sets it): **refused**. 10 failures
  in 15 minutes locks that address for 15 minutes (`429 rate_limited` + `Retry-After`); 30 in 24 hours
  locks it for an hour. A real coach is not making forty attempts from one address.
- **Account** (`id:` + the email lowercased and trimmed): **slowed, never refused**. From the tenth
  failure in the window every attempt waits 1s, growing by 0.5s per further failure up to 4s - and a
  correct password still works. A stranger who knows a coach's email must not be able to lock that coach
  out of their own app; the person guessing gets slower, the person who owns the account gets in.

A successful sign-in clears that account's counter. The answer never depends on whether the account
exists: same status, same body, same treatment, so a `429` is a fact about the attempt, not the person.

Counters live in `public.auth_throttle` (`0014_auth_throttle.sql`), written only through the definer
functions `auth_check` and `auth_record`, so a deploy or a second instance does not reset them. Until
0014 is applied the same rules run in the API process's memory: that protects one instance but resets
when it restarts, and it is a speed bump, not a wall.

### Session parts add up

`session_parts.minutes` has a ceiling: the sum of a session's parts may not exceed the session's
duration. Less than the full duration is normal - a plan does not have to fill its session - but more
is refused.

- `422 parts_exceed_session`, with `details: {session_minutes, requested_minutes}` so the client can
  say how much is left instead of only that it failed.
- It holds from both sides: adding or lengthening a part, and shrinking a session below the parts it
  already has. Both are triggers in `0013_session_parts_total.sql`, so a write that never goes through
  this API is refused too.
- A session with no start or end time has no duration to compare against and is left alone.

### Response headers every client can rely on

| header | API responses | static files |
|---|---|---|
| `Content-Security-Policy` | yes (see below) | yes |
| `X-Content-Type-Options: nosniff` | yes | yes |
| `Cache-Control` | `no-store` | `no-cache` |

`no-store` on API responses is deliberate: they carry children's names, guardian phone numbers and
payment records, and neither a shared cache nor a browser may keep a copy. `no-cache` on the app's own
files means revalidate, not "store forever". **Caching is per-endpoint and deliberate, never a default:**
a future endpoint that may be cached says so here, with its reason.

### Content-Security-Policy

Every response carries one, and it is true for this app: `default-src 'self'`, `script-src 'self'`,
`style-src 'self' 'unsafe-inline'` (module screens set style attributes), `img-src 'self' data:`,
`font-src 'self' data:`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`,
`form-action 'self'`, `frame-ancestors 'none'`. The app and the API share one origin, which is why
`connect-src 'self'` is enough; a deployment that splits them has to add the API origin here.

### Request size

The largest request body the API accepts is **1 MB** (`PT_MAX_BODY_BYTES`, default 1048576). A bigger
body is refused with `413 payload_too_large` before it is parsed, with the connection closed after the
answer so the client sees the status instead of a reset socket. A body under the limit is read
normally: 600 KB is accepted, 1.2 MB is refused. Nothing documented here
comes close: the biggest call is a bulk attendance batch or one game's box score.

### Parent links: `GET /api/player_guardians`, `POST /api/player_guardians/link`, `POST /api/player_guardians/unlink`

A parent link is what makes the parent portal reachable: without it a parent can sign in and see
nothing. `player_guardians` keys on the parent's `auth.users.id`, which an owner cannot see, so the
owner links by the email the parent signed up with.

`POST /api/player_guardians/link` — owner only.
```json
{ "player_id": "uuid", "email": "parent@example.com", "relationship": "father" }
```
`201 {"player_id","user_id","academy_id","relationship","email"}`.
Refusals: `404 player_not_found` (the player is not in the caller's academy), `403 not_authorized`
(the caller is not the owner), `404 guardian_not_found` (no account with that email — the parent
signs up first, then is linked). Re-linking the same pair updates the relationship, never
duplicates it: the table's primary key is `(player_id, user_id)`.

`GET /api/player_guardians` — owner only. `[{player_id, player_name, user_id, email, relationship}]`
from `public.academy_guardians()`; this is the only way the screen can show which parent is linked,
because `auth.users` is not readable through the API.

`POST /api/player_guardians/unlink` — owner only. `{player_id, user_id}` →
`200 {"unlinked": true}`, `404 not_found` when there was no such link.

A parent reads their own links through the ordinary `GET /api/player_guardians?user_id=eq.<me>`
path (the policy `pg_select` allows `user_id = auth.uid()`), and nothing else.

### Deletes: deactivate is the normal action, delete is for records with no history

This is a product decision, not an oversight, and it must not be "fixed".

- **Deactivate** (`active = false` on players) is what the screens offer and what a coach uses day to day. It is reversible and it keeps the history.
- **Delete** exists only for a record with no history: a team with no sessions, a player with no attendance, a court never used.
- The composite foreign keys in `0008_security_fixes.sql` are **restrictive on purpose**. A team with sessions, or a player with attendance or evaluations, cannot be hard-deleted at all. That is the guarantee that a mis-tap never destroys a child's record.
- Hard delete, when it is allowed, is bottom-up: children first, parent last. Nothing cascades a team or a player out from under its history.
- An API `DELETE` on a record with history returns `409 conflict`; the UI turns that into "deactivate instead" rather than an error.

## 12. Reaching Pro without an admin (tests and real academies)

`POST /api/trial` with the owner's token, empty body. It calls the database function `start_trial()`, which moves a free academy to Pro for 14 days, once, no card. The same function is reachable directly as `POST /rest/v1/rpc/start_trial` with the publishable key and the user's bearer token, which is the path the billing agent uses. There is no GET trial resource.

A platform admin exists for plan changes outside the trial: credentials live in the vault under `Player Tracker dev platform admin` and are never written to the repo, a bundle or a chat message. `admin_set_plan(academy_id, plan, status)` requires that admin.

### Quarters, overtime and starters (migration 0009)

`game_periods` is a normal resource served by the games module:
`GET /api/game_periods?game_id=eq.<uuid>&order=period.asc`, `POST /api/game_periods`
`{game_id, period, label, our_score, their_score}`, `PATCH|DELETE /api/game_periods/:id`.
`period` is 1-4 for the quarters and 5-8 for overtime; `label` defaults to `Q1..Q4` / `OT1..OT4`.
A row is `{id, academy_id, game_id, period, label, our_score, their_score, created_at}`.

- `400 period_total_mismatch` with `details {our_total, their_total, our_score, their_score}`
  when a write would make the periods stop adding up to a match that is already `final`,
  and on `POST /api/matches/:id/finalize` when the recorded periods do not add up.
  Quarters are optional: a match with no periods finalizes on the box score total alone.
- Migration 0012 checks recorded periods at transaction end, including single-period deletes,
  period edits, changes to a final score, and finalization. Removing every period is allowed because
  periods are optional; deleting a match cascades to any periods normally.

`is_starter` is a boolean on every box score line (`match_stats`), default false. The module
writes it with the line, and both reports carry it: the player report has `starts` and
`games[].stats.is_starter`, the team report has `players[].starts` and, per match,
`games[].periods[]` plus `periods_match_score` (true/false, null when no periods are recorded).

## 12. Report exports: `format=pdf` and `format=csv`

Every report endpoint accepts `?format=json|csv|pdf` (default `json`).

- `GET /api/reports/player/:id?format=pdf|csv`
- `GET /api/reports/team/:id?format=pdf|csv`
- `GET /api/reports/attendance?format=pdf|csv`

The same query filters (`from`, `to`, `team_id`, `match_kind`) apply to all three formats,
and every format is rendered from the same server-built report object, so the numbers in
the PDF and CSV are the numbers the JSON carries. Nothing is recalculated in the export path.

### PDF
- `Content-Type: application/pdf`
- `Content-Disposition: attachment; filename="player-report-<id>.pdf"; filename*=UTF-8''<percent-encoded Arabic name>.pdf`
  (ASCII fallback first, UTF-8 `filename*` second; a name with Arabic characters stays readable).
- A4, Arabic-first, right-to-left, embedded Noto Sans Arabic + Latin font so text is shaped and never boxes.
- Player PDFs show any saved height and weight. When a comparison is available, the PDF carries the server-computed minimum and difference as a planning estimate, not federation qualification.
- Server-side rendering uses `pdfkit` (pinned in `package.json`; it brings `fontkit` for Arabic
  shaping). If the module cannot be loaded the endpoint answers `501 {"error":"pdf_unavailable"}`
  instead of failing, so a broken install says what is wrong.

### CSV
- `Content-Type: text/csv; charset=utf-8`
- UTF-8 **with BOM**, comma delimiter, CRLF line endings, every field quoted, human-readable Arabic header row.
- `Content-Disposition` as above with `.csv`.
