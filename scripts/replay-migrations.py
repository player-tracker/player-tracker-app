#!/usr/bin/env python3
"""Replay every migration into a brand-new empty Postgres and report what breaks.

This proves the repository can rebuild the live database from scratch: no object
may be missing, no migration may depend on something that only exists because
someone clicked in a dashboard once.

A plain Postgres needs three Supabase pieces before the migrations can run, so
the script creates them first (this is the shim, not part of the product):

  - roles anon and authenticated
  - schema auth with auth.uid() and auth.users(id, email)
  - the pgcrypto extension

Usage:
  python3 scripts/replay-migrations.py            # uses an embedded pgserver instance
  DATABASE_URL=postgres://... python3 scripts/replay-migrations.py --url "$DATABASE_URL"
"""
import argparse
import glob
import os
import subprocess
import sys

SHIM = """
-- pgcrypto is present on Supabase. A bare Postgres may not ship contrib, so the shim
-- provides stand-ins ONLY for the replay; production still uses the real extension.
do $$ begin
  begin
    create extension if not exists pgcrypto;
  exception when others then
    create or replace function digest(data text, algo text) returns bytea language sql immutable as $f$ select md5(data)::bytea $f$;
    create or replace function digest(data bytea, algo text) returns bytea language sql immutable as $f$ select decode(md5(data), 'hex') $f$;
    create or replace function gen_random_bytes(n int) returns bytea language sql volatile as $f$
      select decode(md5(random()::text || clock_timestamp()::text || n::text), 'hex') $f$;
  end;
end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  created_at timestamptz default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon');
$$;
"""


def run(psql_cmd, sql, label):
    p = subprocess.run(psql_cmd + ['-v', 'ON_ERROR_STOP=1', '-q', '-f', '-'],
                       input=sql, capture_output=True, text=True)
    if p.returncode != 0:
        print('FAIL %s' % label)
        lines = [l for l in p.stderr.strip().splitlines() if 'NOTICE' not in l]
        print('\n'.join(lines)[:1500])
        return False
    print('ok   %s' % label)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=None, help='a postgres connection string; omit to use an embedded server')
    ap.add_argument('--migrations', default=None, help='directory of *.sql migrations (default: supabase/migrations)')
    args = ap.parse_args()

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    mdir = args.migrations or os.path.join(root, 'supabase', 'migrations')
    files = sorted(glob.glob(os.path.join(mdir, '*.sql')))
    if not files:
        print('no migrations found in %s' % mdir)
        return 2

    cleanup = None
    if args.url:
        psql = ['psql', args.url]
    else:
        import pgserver
        import tempfile
        data = tempfile.mkdtemp(prefix='pt-pg-')
        cleanup = data
        db = pgserver.get_server(data)
        psql = ['psql', db.get_uri()]

    ok = run(psql, SHIM, 'supabase shim (roles, auth schema, pgcrypto)')
    for f in files:
        if not ok:
            break
        body = open(f).read()
        # the shim already provides the crypto functions; a bare server may have no contrib
        body = '\n'.join(l for l in body.splitlines() if 'create extension if not exists pgcrypto' not in l)
        ok = run(psql, body, os.path.basename(f))

    if ok:
        check = ("select (select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE')"
                 " || ' tables, ' || (select count(*) from pg_policies where schemaname='public')"
                 " || ' policies, ' || (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace"
                 " where n.nspname='public') || ' functions in public';")
        p = subprocess.run(psql + ['-t', '-A', '-c', check], capture_output=True, text=True)
        print('\nPASS - every migration replayed into an empty database:')
        print(p.stdout.strip() or p.stderr.strip()[:300])

    if cleanup:
        import shutil
        shutil.rmtree(cleanup, ignore_errors=True)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
