# Pilot release gate

Keep automatic deployment off. For a release depending on a migration:

1. Review each migration and run `python scripts/rehearse-pilot-restore.py` against synthetic data. Do not use real records or enable live payments in a rehearsal.
2. For a substantial live change, verify an authorized backup and an isolated restore first. Never restore over the live database to test it. Obtain permission for any live data copy and its destination.
3. Match the intended Supabase project and approved migration state. Apply only the approved migrations in a transaction with a bounded lock timeout. Refresh the PostgREST schema cache if required.
4. Against the **target** PostgreSQL connection, run `psql -X -w -f scripts/check-pilot-live-schema.sql` with credentials supplied outside Git. It checks catalog objects and privileges only, in a read-only transaction. Extend the gate whenever a new release needs additional schema. If the gate exits nonzero, do not deploy.
5. Verify the exact deploy commit, then run the authenticated synthetic save/reload, measurement history and height-comparison checks on the deployed URL. Check an Arabic report PDF visually if report output changed.
