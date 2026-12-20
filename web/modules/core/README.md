# Core module (Builder 1)

The academy's core data screens: dashboard, teams, players, courts, trainings
(sessions and their parts), attendance, evaluations.

Plain ES modules, no build step, no dependencies. Arabic RTL is the default; the
same screens run in English with `locale: 'en'`.

```
web/modules/core/
  index.js          registry + createCoreRouter (a stand-in shell for the dev harness)
  api.js            the only place that talks to /api; throws ApiError with the server's code
  i18n.js           every string, ar + en
  ui.js             elements, empty states, refusal banner, dialogs, segmented controls
  view.js           per-screen scaffold: loading, error/refusal, RTL/LTR, re-render
  styles.css        navy + orange, mobile-first down to 360px, light and dark
  models/           pure rules, tested without a DOM
    attendance.js   per-session attendance; unrecorded is not absent; the spec's rate
    evaluations.js  eight 1-5 criteria, behaviour separate, equal average
    dashboard.js    GET /api/dashboard (final shape), nulls preserved
  screens/          one file per screen
  tests/            api.test.mjs: the module's own contract tests
  dev/              harness.html, states.html, mock-api.js (fake data only)
```

## Mounting it from the shell

```js
import { modules, createApi } from '/web/modules/core/index.js';

const api = createApi({ baseUrl: '', getToken: () => session.token });
const screen = modules.find((m) => m.id === 'attendance');
const controller = screen.mount(rootElement, {
  api,                 // required
  me,                  // the GET /api/me payload (used for coach name + user_id)
  locale: 'ar',        // 'ar' | 'en'
  params: { sessionId, teamId },  // optional deep-link params
  onNavigate,          // optional (moduleId, params) => void
});

controller.refresh();        // reload the screen
controller.setLocale('en');  // switch language without remounting
controller.destroy();        // teardown
```

`modules[].id` is one of `dashboard, teams, players, courts, trainings, attendance,
evaluations`; `titleKey` is the nav label key. The shell owns the app chrome, auth
and routing; `createCoreRouter` exists so the module can be opened on its own.

## Endpoints used

| Screen | Endpoints |
|---|---|
| dashboard | `GET /api/dashboard` only (final shape: teams, active_players, sessions_this_month, upcoming_sessions, attendance_pct, evaluation_avg, evaluated_players_this_month, pending_approvals, attendance_records, upcoming_matches, attendance_trend, money, invoices, overdue_invoices, subscription, role) |
| teams | `GET/POST/PATCH/DELETE /api/teams` |
| players | `GET/POST/PATCH/DELETE /api/players` |
| courts | `GET/POST/PATCH/DELETE /api/courts` |
| trainings | `GET/POST/PATCH/DELETE /api/trainings` (nested `session_parts(*)` on read), `POST/DELETE /api/session_parts` |
| attendance | `GET /api/trainings`, `GET /api/players`, `GET/POST/PATCH/DELETE /api/attendance`, `POST /api/attendance/bulk` |
| evaluations | `GET/POST /api/evaluations`, `GET /api/players`, `GET /api/teams` |

The client never sends `academy_id` and never writes `plan`/`status`/`created_at`
(column whitelists in `api.js`).

## Product rules this module enforces in the UI

- **Attendance is per session, never per day.** Each row belongs to one session.
- **A player with no record is not absent.** The summary counts `unrecorded`
  separately, the roster shows `—`, and clearing a status deletes the row.
- **The rate is the spec's:** (present + late) / completed records, `—` when there
  is no denominator. Counts stay next to it.
- **Evaluations are 1-5 on the eight criteria** (including الالتزام), with
  `coach_id` and `date` always attached. `behaviour` is its own column and stays
  out of the average. Weights are not defined by the product, so the average is an
  equal average and the screen says «الوزن غير محدد».
- **A refusal is shown, never hidden.** There is no client-side role gating of
  actions: if the server says 403 / `42501`, the screen shows the refusal banner
  with the code.
- **No invented data.** The dashboard is one call; a null measurement is shown as
  `—` with its reason, never as 0.
- **A confirmation outlives the refresh that follows it.** Every save re-renders
  its screen, so the order is: refresh, then confirm. An anchored toast that the
  re-render detaches moves itself to the floating host rather than vanish, because
  a confirmation nobody sees teaches the coach that save is unreliable.
- **Deletes tell the truth.** The foreign keys are restrictive, so a team with
  players or sessions, or a player with history, cannot be deleted. The
  confirmation says the order, and the server's 409 is shown.

## Server facts this module depends on

- `GET /api/dashboard`, `POST /api/attendance/bulk` (upsert) and `/api/session_parts`
  are live; there is no fallback path any more and the client has none.
- `courts` is Pro-only: on a free academy the database raises `pro_required`, which
  `api/server.js` currently reports as a generic `400 error`. The courts screen says
  the feature is Pro and shows the refusal.
- The composite foreign keys from migration 0008 are restrictive: a hard delete goes
  bottom-up (evaluations, attendance, session, players, team). Deactivating a player
  is the path once history exists.

## Run it

```bash
# any static server, from the repo root
python3 -m http.server 8099
# open http://127.0.0.1:8099/web/modules/core/dev/harness.html

cd web/modules/core && npm test                # 27 contract tests, no network
PT_LIVE=1 PT_API_BASE=http://127.0.0.1:8000 \
  node --test tests/core-live.test.mjs         # 14 live checks against the real API + database
```

The module is self-contained: `web/modules/core` can be checked out alone and its
own tests run. `tests/core-api.test.mjs` at the repo root imports the same file so
the repo-level test run covers it too.

Harness query parameters (screenshots, manual checks):
`?bare=1` hides the controls, `?locale=en`, `?role=coach|parent` to see real
refusals, `?empty=1` for empty states, `#teams` etc. to open a screen.
`dev/states.html` renders the empty, refusal, conflict, fallback and dialog states
on one page.

## Not in this module

Money, invoices and payments (billing), box scores and reports (games), the parent
portal, invites, offline queue and sync. Those belong to the other builders.
