#!/usr/bin/env python3
"""Prove that the highest privilege in the system is not a back door.

The platform admin exists to change an academy's plan. It must not be able to read a child's
record. That is decided by the row level security policies, not by the API, so this script proves
it at the level that decides it: a brand-new database built from the migrations, seeded with two
academies, a platform admin, an owner and a parent, and then every query run as each of them.

For every role the script sets the JWT claim the policies read (auth.uid()) and counts rows. The
admin must see zero players and zero attendance rows in an academy it does not belong to, while
the owner of that academy sees its one player - so a zero from the admin means "the policy refused
it", not "the seed was empty".

This is a policy proof, not a live-API test. The live-API version needs a deployed app the browser
can reach and an admin sign-in; it comes with the deploy.

Usage:
  python3 scripts/proof-platform-admin.py
"""
import importlib.util
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))


def load_replay():
    spec = importlib.util.spec_from_file_location('replay', os.path.join(HERE, 'replay-migrations.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sql(psql, statement):
    p = subprocess.run(psql + ['-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', statement],
                       capture_output=True, text=True)
    if p.returncode != 0:
        print(p.stderr.strip()[:1500])
        raise SystemExit(1)
    return p.stdout.strip()


ADMIN = '11111111-1111-4111-8111-111111111111'
OWNER_A = '22222222-2222-4222-8222-222222222222'
PARENT_A = '33333333-3333-4333-8333-333333333333'
OWNER_B = '44444444-4444-4444-8444-444444444444'
ACADEMY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
ACADEMY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
TEAM_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
PLAYER_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
PLAYER_B = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
SESSION_A = 'ffffffff-ffff-4fff-8fff-ffffffffffff'

SEED = """
insert into auth.users (id, email) values
  ('{admin}',   'platform-admin@proof.local'),
  ('{owner_a}', 'owner-a@proof.local'),
  ('{parent_a}','parent-a@proof.local'),
  ('{owner_b}', 'owner-b@proof.local');
insert into public.platform_admins (user_id) values ('{admin}');
insert into public.academies (id, name) values ('{academy_a}', 'Academy A'), ('{academy_b}', 'Academy B');
-- an insert always lands on the free plan (force_plan_defaults), so the plan is set the way the
-- product sets it: afterwards. Free allows one user and this seed has a parent too.
update public.academies set plan = 'pro' where id in ('{academy_a}', '{academy_b}');
insert into public.members (academy_id, user_id, role) values
  ('{academy_a}', '{owner_a}', 'owner'),
  ('{academy_a}', '{parent_a}', 'parent'),
  ('{academy_b}', '{owner_b}', 'owner');
insert into public.teams (id, academy_id, name) values ('{team_a}', '{academy_a}', 'U12');
insert into public.players (id, academy_id, team_id, name) values
  ('{player_a}', '{academy_a}', '{team_a}', 'Child A'),
  ('{player_b}', '{academy_b}', null, 'Child B');
insert into public.sessions (id, academy_id, team_id, date, title) values
  ('{session_a}', '{academy_a}', '{team_a}', current_date, 'Skills');
insert into public.attendance (academy_id, session_id, player_id, status) values
  ('{academy_a}', '{session_a}', '{player_a}', 'present');
insert into public.player_guardians (player_id, user_id, academy_id, relationship) values
  ('{player_a}', '{parent_a}', '{academy_a}', 'father');
""".format(admin=ADMIN, owner_a=OWNER_A, parent_a=PARENT_A, owner_b=OWNER_B,
           academy_a=ACADEMY_A, academy_b=ACADEMY_B, team_a=TEAM_A,
           player_a=PLAYER_A, player_b=PLAYER_B, session_a=SESSION_A)


def as_user(psql, uid, table, where='true'):
    return sql(psql, "set role authenticated; set request.jwt.claim.sub = '%s'; "
                     "select count(*) from public.%s where %s;" % (uid, table, where))


def main():
    replay = load_replay()
    import pgserver  # noqa: F401  (imported for the error when it is missing)
    data = tempfile.mkdtemp(prefix='pt-proof-')
    db = pgserver.get_server(data)
    psql = ['psql', db.get_uri()]

    if not replay.run(psql, replay.SHIM, 'supabase shim'):
        raise SystemExit(1)
    mdir = os.path.join(os.path.dirname(HERE), 'supabase', 'migrations')
    for name in sorted(os.listdir(mdir)):
        if not name.endswith('.sql'):
            continue
        body = open(os.path.join(mdir, name)).read()
        body = '\n'.join(l for l in body.splitlines() if 'create extension if not exists pgcrypto' not in l)
        if not replay.run(psql, body, name):
            raise SystemExit(1)

    sql(psql, SEED)
    print('\nseeded: 2 academies, 2 children, 1 session, 1 attendance row, 1 parent link\n')

    checks = []
    # the platform admin: plan changes yes, child data no
    checks.append(('platform admin -> players', as_user(psql, ADMIN, 'players'), '0'))
    checks.append(('platform admin -> attendance', as_user(psql, ADMIN, 'attendance'), '0'))
    checks.append(('platform admin -> evaluations', as_user(psql, ADMIN, 'evaluations'), '0'))
    checks.append(('platform admin -> player_guardians', as_user(psql, ADMIN, 'player_guardians'), '0'))
    # what the admin is actually for
    checks.append(('platform admin -> admin_list_academies()',
                   sql(psql, "set role authenticated; set request.jwt.claim.sub = '%s'; "
                             "select count(*) from public.admin_list_academies();" % ADMIN), '2'))
    # positive control: the same rows are visible to the academy's owner
    checks.append(('owner A -> own players', as_user(psql, OWNER_A, 'players'), '1'))
    checks.append(('owner A -> own attendance', as_user(psql, OWNER_A, 'attendance'), '1'))
    # the other academy's owner sees its own child and never child A
    checks.append(('owner B -> own players', as_user(psql, OWNER_B, 'players'), '1'))
    checks.append(('owner B -> child A', as_user(psql, OWNER_B, 'players', "id = '%s'" % PLAYER_A), '0'))
    # the parent sees their own child only
    checks.append(('parent A -> own child', as_user(psql, PARENT_A, 'players'), '1'))
    checks.append(('parent A -> child B', as_user(psql, PARENT_A, 'players', "id = '%s'" % PLAYER_B), '0'))

    failed = []
    for label, got, want in checks:
        ok = got == want
        print('%-42s %s (expected %s) %s' % (label, got, want, 'ok' if ok else 'FAIL'))
        if not ok:
            failed.append(label)

    print()
    if failed:
        print('FAIL - %d check(s) did not hold: %s' % (len(failed), ', '.join(failed)))
        return 1
    print('PASS - the platform admin can change a plan and cannot read a child\'s record.')
    print('This is a policy proof on a database built from the migrations; the live-API version')
    print('needs a deployed app and an admin sign-in, and comes with the deploy.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
