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
    attendance.js   per-session attendance; unrecorded is not absent; bulk with row fallback
    evaluations.js  1-5 scores, behaviour separate, discipline always null
    dashboard.js    GET /api/dashboard, with a labelled composed fallback
  screens/          one file per screen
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
| dashboard | `GET /api/dashboard`, falls back to teams + players + courts + trainings + attendance + evaluations lists |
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
- **Evaluations are 1-5**, with `coach_id` and `date` always attached.
  `behaviour` is its own column; `discipline` is always sent as `null` and never
  shown (the product does not score it).
- **A refusal is shown, never hidden.** There is no client-side role gating of
  actions: if the server says 403 / `42501`, the screen shows the refusal banner
  with the code.
- **No invented data.** If `GET /api/dashboard` is missing, the dashboard is
  composed from the list endpoints and says so in a banner.

## Current server gaps (reported, not worked around silently)

| Endpoint | Today's answer | What the screen does |
|---|---|---|
| `GET /api/dashboard` | 404 `not_found` | composes the numbers from list endpoints, shows the "not published" banner |
| `POST /api/attendance/bulk` | 405 `method_not_allowed` | saves row by row through `/api/attendance`, shows the warning |
| `/api/session_parts` | 404 `unknown resource` | parts read nested via `/api/trainings?select=*,session_parts(*)`; creating a part shows the server refusal |

`session_parts` needs `session_parts: 'session_parts'` in the `TABLES` map in
`api/server.js`; the two routes are documented in `API-CONTRACTS.md`.

## Run it

```bash
# any static server, from the repo root
python3 -m http.server 8099
# open http://127.0.0.1:8099/web/modules/core/dev/harness.html

node --test tests/core-api.test.mjs            # contract + rules, no network
PT_LIVE=1 PT_API_BASE=http://127.0.0.1:8000 \
  node --test tests/core-live.test.mjs         # against the real API + database
```

Harness query parameters (screenshots, manual checks):
`?bare=1` hides the controls, `?locale=en`, `?role=coach|parent` to see real
refusals, `?full=1` pretends the three missing endpoints exist, `?empty=1` for
empty states, `#teams` etc. to open a screen.
`dev/states.html` renders the empty, refusal, conflict, fallback and dialog states
on one page.

## Not in this module

Money, invoices and payments (billing), box scores and reports (games), the parent
portal, invites, offline queue and sync. Those belong to the other builders.
