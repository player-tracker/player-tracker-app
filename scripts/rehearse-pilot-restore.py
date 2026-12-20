#!/usr/bin/env python3
"""Disposable synthetic-only backup/restore and pilot behavior check; no network DB."""
from hashlib import sha256
from pathlib import Path
import os
import runpy
import subprocess
from tempfile import TemporaryDirectory
import pgserver

root = Path(__file__).resolve().parents[1]
bin_dir = Path(pgserver.__file__).resolve().parent / 'pginstall' / 'bin'

def checked(*args, **kwargs):
    p = subprocess.run(args, text=True, capture_output=True, **kwargs)
    if p.returncode:
        raise RuntimeError(p.stderr)
    return p.stdout

os.umask(0o077)
with TemporaryDirectory(prefix='pt-synthetic-restore-') as temporary:
    scratch = Path(temporary)
    src = pgserver.get_server(str(scratch / 'source'))
    dst = pgserver.get_server(str(scratch / 'destination'))
    env = {**os.environ, 'LC_ALL': 'C.UTF-8'}
    def sql(uri, text=None, file=None):
        return checked(str(bin_dir / 'psql'), uri, '-XqAt', '-v', 'ON_ERROR_STOP=1',
                       '-f', str(file or '-'), input=text, env=env)
    try:
        source = src.get_uri()
        target = dst.get_uri()
        shim = runpy.run_path(str(root / 'scripts/replay-migrations.py'))['SHIM']
        for uri in (source, target):
            sql(uri, text='create role anon nologin; create role authenticated nologin;')
        sql(source, text=shim + '\ngrant usage on schema auth to anon, authenticated;')
        for f in sorted((root / 'supabase/migrations').glob('*.sql')):
            sql(source, text='\n'.join(s for s in f.read_text().splitlines() if 'create extension if not exists pgcrypto' not in s))
        sql(source, file=root / 'scripts/check-pilot-live-schema.sql')
        sql(source, file=root / 'tests/sql/pilot-fixture.sql')
        sql(source, file=root / 'tests/sql/pilot-verify.sql')
        print('Source passed: guardian link/unlink, period delete/cascade, session bounds, tenant history and both age groups.')
        archive = scratch / 'synthetic.dump'
        checked(str(bin_dir / 'pg_dump'), '--format=custom', '--file', str(archive), source, env=env)
        digest = sha256(archive.read_bytes()).hexdigest()
        checked(str(bin_dir / 'pg_restore'), '--exit-on-error', '--single-transaction', '--dbname', target, str(archive), env=env)
        assert sha256(archive.read_bytes()).hexdigest() == digest
        sql(target, file=root / 'scripts/check-pilot-live-schema.sql')
        sql(target, file=root / 'tests/sql/pilot-verify.sql')
        print('Restore passed on a separate empty disposable Postgres with the same assertions. Fixture archive SHA-256:', digest)
    finally:
        src.cleanup(); dst.cleanup()
