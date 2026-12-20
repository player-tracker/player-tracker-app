# Games and reports module

Matches, box scores, the finalize check, the three reports, CSV and the Arabic RTL PDF.
Folder rule: everything here is inside `web/modules/games/`; the only file outside is the
mount adapter `api/routes/games.js`, which the `api/server.js` hook loads automatically.

## What is here

| Path | What it is |
|---|---|
| `core/formulas.mjs` | PTS = 2*FGM + 3PM + FTM, REB = OREB + DREB, FG% only when FGA > 0, null vs 0 |
| `core/reports.mjs` | player / team / attendance report builders, shape from `docs/API-CONTRACTS.md` §10 |
| `core/csv.mjs` | CSV with BOM, RFC 4180 quoting, empty cell for "not available" |
| `core/report-html.mjs` | the A4 RTL print document (the PDF is the browser printing this) |
| `core/i18n.mjs` | Arabic and English labels with units |
| `server/routes.mjs` | matches, match_stats, finalize, reports, audit, upcoming |
| `server/serve-dev.mjs` | dev harness: static files + the router + a dev-only passthrough |
| `ui/` | the screens: matches, match form, box score, reports, audit |
| `tests/` | formulas/CSV/HTML, live API, PDF |

## Mount

`api/server.js` loads `api/routes/*.js` and calls `register(api)`. `api/routes/games.js`
imports `server/routes.mjs` once and delegates every handler to it.

## Run

```bash
node web/modules/games/server/serve-dev.mjs --port 8099
# then http://127.0.0.1:8099/web/modules/games/index.html (login with a dev account)
```

## Test

```bash
node tests/test-formulas.mjs   # pure: formulas, reports, CSV, HTML (57 checks)
node tests/test-api-live.mjs   # live Supabase, fake academies (needs a multi-user plan for the coach/parent checks)
node tests/test-pdf.mjs        # prints the report with Chrome and inspects the PDF
```

## Data rules

- A box score line exists only for a player who played. No line = did not play: excluded from
  averages, printed as "لم يلعب", never as a row of zeros.
- A session with no attendance rows is "not recorded", not absent.
- A percentage with a zero denominator is `null` ("غير متاح"), never 0.
- `match_stats` is a Pro feature in the database (`pro_required`); matches and reports are not.
