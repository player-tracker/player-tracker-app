# Pilot release gate

Keep automatic deployment off. For a release depending on a migration:

1. Review each migration and run `python scripts/rehearse-pilot-restore.py` against synthetic data. Do not use real records or enable live payments in a rehearsal.
2. For a substantial live change, verify an authorized backup and an isolated restore first. Never restore over the live database to test it. Obtain permission for any live data copy and its destination.
3. Match the intended Supabase project and approved migration state. Apply only the approved migrations in a transaction with a bounded lock timeout. Refresh the PostgREST schema cache if required.
4. Against the **target** PostgreSQL connection, run `psql -X -w -f scripts/check-pilot-live-schema.sql` with credentials supplied outside Git. It checks catalog objects and privileges only, in a read-only transaction. Extend the gate whenever a new release needs additional schema. If the gate exits nonzero, do not deploy.
5. Verify the exact deploy commit, then run the authenticated synthetic save/reload, measurement history and height-comparison checks on the deployed URL. Check an Arabic report PDF visually if report output changed.

## What this release adds to the gate

- **Browser files must parse.** Preflight copies `web/app/shell.js`, `web/app/offline.js`, `web/sw.js`
  and the module index to `.mjs` files and runs `node --check` on them. A syntax error in a file that
  only a browser loads is a blank screen in production and no unit test sees it.
- **PWA and offline writes.** After a deploy that touches them, check on the deployed URL: the service
  worker registers (scope `/`) and `pt-shell-v1` has entries; the sign-in screen renders; a queued
  write survives a failed request; and a payment posted twice with the same client id answers 201 then
  409 with exactly one row. Offline queue rules are covered by `tests/offline.test.mjs`.
- **Data is never cached.** The worker answers `/api` requests from the network only and returns 503
  when there is none. If a change starts caching an API answer, that is a defect, not a speed-up.
