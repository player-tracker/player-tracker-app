// Contract tests for the core module: every endpoint the screens use, the error
// mapping the UI depends on, and the pure rules (attendance, evaluations, dashboard).
//
// They live inside the module so `web/modules/core` can be checked out and tested on
// its own. They never touch a network: fetch is stubbed.
// The live-database version is tests/core-live.test.mjs at the repo root.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { createApi, ApiError, EVALUATION_FIELDS } from '../api.js';
import { summarize, rate, planChanges, saveAttendance } from '../models/attendance.js';
import { buildEvaluation, averageScore, CRITERIA } from '../models/evaluations.js';
import { loadDashboard, normalizeDashboard } from '../models/dashboard.js';
import { STRINGS, translate } from '../i18n.js';

const BASE = 'http://api.test';
const TOKEN = 'test-token';

/** A fetch stub that records every call and answers with `body` / `status`. */
function stubFetch(handler = () => ({ status: 200, body: {} })) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : undefined });
    const answer = handler(url, init) || {};
    const status = answer.status ?? 200;
    const body = answer.body === undefined ? null : answer.body;
    const payload = body === null || status === 204 || status === 304 ? null : JSON.stringify(body);
    return new Response(payload, { status, headers: { 'content-type': 'application/json' } });
  };
  return { calls, fetchImpl };
}

function apiWith(handler) {
  const stub = stubFetch(handler);
  const api = createApi({ baseUrl: BASE, getToken: () => TOKEN, fetchImpl: stub.fetchImpl });
  return { api, calls: stub.calls };
}

function urlOf(call) {
  return call.url.replace(BASE, '');
}

// ---------------------------------------------------------------- request shapes

test('teams: list / create / update / delete hit the documented paths', async () => {
  const { api, calls } = apiWith((url, init) => {
    if (init.method === 'POST' || init.method === 'PATCH') return { status: init.method === 'POST' ? 201 : 200, body: { id: 't1' } };
    if (init.method === 'DELETE') return { status: 204 };
    return { body: [] };
  });

  await api.teams.list();
  await api.teams.create({ name: 'U12', age_group: 'U12', academy_id: 'should-not-be-sent', status: 'hacked' });
  await api.teams.update('t1', { name: 'U14', plan: 'pro' });
  await api.teams.remove('t1');

  assert.deepEqual(
    calls.map((c) => `${c.method} ${urlOf(c)}`),
    ['GET /api/teams?select=*&order=name.asc', 'POST /api/teams', 'PATCH /api/teams/t1', 'DELETE /api/teams/t1'],
  );
  // the client never sends academy_id or protected columns
  assert.deepEqual(calls[1].body, { name: 'U12', age_group: 'U12' });
  assert.deepEqual(calls[2].body, { name: 'U14' });
});

test('players: list by team, create, update, delete', async () => {
  const { api, calls } = apiWith(() => ({ status: 200, body: [] }));
  await api.players.byTeam('team-1');
  await api.players.create({ team_id: 'team-1', name: 'لاعب', jersey: 7, academy_id: 'x', created_at: 'y' });
  await api.players.update('p1', { name: 'لاعب 2' });
  await api.players.remove('p1');

  assert.equal(urlOf(calls[0]), '/api/players?select=*&team_id=eq.team-1&order=name.asc');
  assert.equal(calls[1].method, 'POST');
  assert.deepEqual(calls[1].body, { team_id: 'team-1', name: 'لاعب', jersey: 7 });
  assert.equal(urlOf(calls[2]), '/api/players/p1');
  assert.equal(calls[2].method, 'PATCH');
});

test('courts: list, create, update, delete', async () => {
  const { api, calls } = apiWith(() => ({ status: 200, body: [] }));
  await api.courts.list();
  await api.courts.create({ name: 'ملعب 1', academy_id: 'x' });
  await api.courts.update('c1', { name: 'ملعب 2' });
  await api.courts.remove('c1');

  assert.equal(urlOf(calls[0]), '/api/courts?select=*&order=name.asc');
  assert.deepEqual(calls[1].body, { name: 'ملعب 1' });
  assert.equal(urlOf(calls[3]), '/api/courts/c1');
});

test('trainings: range query carries nested parts, and create sends only session columns', async () => {
  const { api, calls } = apiWith(() => ({ status: 200, body: [] }));
  await api.trainings.inRange('2026-12-20', '2026-12-26');
  await api.trainings.forTeam('team-1');
  await api.trainings.create({
    team_id: 'team-1',
    court_id: 'court-1',
    date: '2026-12-20',
    start_at: '17:00',
    end_at: '18:30',
    title: 'تمرين',
    kind: 'training',
    academy_id: 'x',
  });

  assert.equal(
    urlOf(calls[0]),
    '/api/trainings?select=*,session_parts(*)&date=gte.2026-12-20&and=(date.lte.2026-12-26)&order=date.asc,start_at.asc',
  );
  assert.equal(urlOf(calls[1]), '/api/trainings?select=*,session_parts(*)&team_id=eq.team-1&order=date.desc,start_at.desc');
  assert.deepEqual(calls[2].body, {
    team_id: 'team-1',
    court_id: 'court-1',
    date: '2026-12-20',
    start_at: '17:00',
    end_at: '18:30',
    title: 'تمرين',
    kind: 'training',
  });
});

test('session parts use the documented session_parts resource', async () => {
  const { api, calls } = apiWith(() => ({ status: 200, body: { id: 'part-1' } }));
  await api.parts.list('s1');
  await api.parts.create({ session_id: 's1', name: 'تسخين', minutes: 10, position: 0, academy_id: 'x' });
  await api.parts.remove('part-1');

  assert.equal(urlOf(calls[0]), '/api/session_parts?select=*&session_id=eq.s1&order=position.asc');
  assert.deepEqual(calls[1].body, { session_id: 's1', name: 'تسخين', minutes: 10, position: 0 });
  assert.equal(urlOf(calls[2]), '/api/session_parts/part-1');
});

test('attendance: per-session read, row writes, and the bulk upsert call', async () => {
  const { api, calls } = apiWith((url, init) => ({ status: init.method === 'POST' ? 201 : 200, body: {} }));
  await api.attendance.bySession('s1');
  await api.attendance.create({ session_id: 's1', player_id: 'p1', status: 'late', academy_id: 'x' });
  await api.attendance.update('a1', { status: 'present' });
  await api.attendance.remove('a1');
  await api.attendance.bulk('s1', [{ player_id: 'p1', status: 'present' }]);

  assert.equal(urlOf(calls[0]), '/api/attendance?select=*&session_id=eq.s1&order=created_at.asc');
  assert.deepEqual(calls[1].body, { session_id: 's1', player_id: 'p1', status: 'late' });
  assert.equal(calls[4].method, 'POST');
  assert.equal(urlOf(calls[4]), '/api/attendance/bulk');
  assert.deepEqual(calls[4].body, { session_id: 's1', records: [{ player_id: 'p1', status: 'present' }] });
});

test('evaluations: list per player, create carries coach, date, behaviour and the eight scores', async () => {
  const { api, calls } = apiWith(() => ({ status: 201, body: { id: 'e1' } }));
  await api.evaluations.byPlayer('p1', 20);
  const body = buildEvaluation({
    playerId: 'p1',
    teamId: 't1',
    coachId: 'coach-1',
    date: '2026-12-20',
    scores: { shooting: 4, dribbling: 3, passing: 5, discipline: 5 },
    behaviour: 4,
    note: '  جيد  ',
  });
  await api.evaluations.create({ ...body, academy_id: 'x' });

  assert.equal(urlOf(calls[0]), '/api/evaluations?select=*&player_id=eq.p1&order=date.desc&limit=20');
  assert.deepEqual(calls[1].body, {
    player_id: 'p1',
    date: '2026-12-20',
    team_id: 't1',
    coach_id: 'coach-1',
    shooting: 4,
    dribbling: 3,
    passing: 5,
    discipline: 5,
    behaviour: 4,
    note: 'جيد',
  });
  for (const key of Object.keys(calls[1].body)) assert.ok(EVALUATION_FIELDS.includes(key), `${key} must be declared`);
});

test('dashboard hits GET /api/dashboard and nothing else', async () => {
  const { api, calls } = apiWith(() => ({ body: { teams: 1, active_players: 2, sessions_this_month: 0, upcoming_sessions: [], attendance_pct: null, evaluation_avg: null, invoices: 0, overdue_invoices: 0, role: 'owner' } }));
  await api.dashboard();
  assert.equal(calls.length, 1, 'the dashboard must be one call, never a fan-out over lists');
  assert.equal(calls[0].method, 'GET');
  assert.equal(urlOf(calls[0]), '/api/dashboard');
});

// ---------------------------------------------------------------- headers / auth

test('auth header and content-type are set only when needed', async () => {
  const stub = stubFetch(() => ({ body: [] }));
  const api = createApi({ baseUrl: BASE, getToken: () => TOKEN, fetchImpl: stub.fetchImpl });
  await api.teams.list();
  await api.teams.create({ name: 'x' });

  assert.equal(stub.calls[0].headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(stub.calls[0].headers['content-type'], undefined);
  assert.equal(stub.calls[1].headers['content-type'], 'application/json');

  const anonStub = stubFetch(() => ({ body: [] }));
  const anon = createApi({ baseUrl: BASE, getToken: () => null, fetchImpl: anonStub.fetchImpl });
  await anon.teams.list();
  assert.equal(anonStub.calls[0].headers.authorization, undefined);
});

// ---------------------------------------------------------------- errors

test('documented error codes survive the trip to the UI', async () => {
  const { api } = apiWith(() => ({ status: 400, body: { error: 'plan_limit_teams', message: 'plan_limit_teams' } }));
  await assert.rejects(api.teams.create({ name: 'x' }), (err) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 400);
    assert.equal(err.code, 'plan_limit_teams');
    assert.equal(err.isRefusal, false);
    return true;
  });

  const conflict = apiWith(() => ({ status: 400, body: { error: 'session_conflict', message: 'session_conflict' } }));
  await assert.rejects(conflict.api.trainings.create({ team_id: 't' }), (err) => err.code === 'session_conflict');

  const rls = apiWith(() => ({ status: 403, body: { error: 'forbidden', message: 'not allowed for this user' } }));
  await assert.rejects(rls.api.teams.create({ name: 'x' }), (err) => {
    assert.equal(err.isRefusal, true, '403 must be surfaced as a refusal');
    return true;
  });

  const duplicate = apiWith(() => ({ status: 409, body: { error: 'conflict', message: 'duplicate key' } }));
  await assert.rejects(duplicate.api.attendance.create({}), (err) => err.status === 409 && err.code === 'conflict');
});

test('401 calls onUnauthorized, 204 returns null, non-JSON errors still throw', async () => {
  let called = 0;
  const stub = stubFetch(() => ({ status: 401, body: { error: 'unauthorized' } }));
  const api = createApi({ baseUrl: BASE, getToken: () => TOKEN, fetchImpl: stub.fetchImpl, onUnauthorized: () => (called += 1) });
  await assert.rejects(api.me(), (err) => err.isUnauthorized);
  assert.equal(called, 1);

  const empty = apiWith(() => ({ status: 204 }));
  assert.equal(await empty.api.teams.remove('t1'), null);

  const html = stubFetch(() => ({ status: 502, body: { message: '<html>bad gateway</html>' } }));
  const broken = createApi({ baseUrl: BASE, getToken: () => TOKEN, fetchImpl: html.fetchImpl });
  await assert.rejects(broken.teams.list(), (err) => err.status === 502);
});

test('a network failure becomes a typed ApiError, not an unhandled rejection', async () => {
  const api = createApi({
    baseUrl: BASE,
    getToken: () => TOKEN,
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  await assert.rejects(api.teams.list(), (err) => err instanceof ApiError && err.code === 'network_error' && err.status === 0);
});

// ---------------------------------------------------------------- attendance rules

const ROSTER = [
  { id: 'p1', name: 'أحمد' },
  { id: 'p2', name: 'يوسف' },
  { id: 'p3', name: 'كريم' },
];

test('a player with no attendance record is not absent', () => {
  const records = [
    { id: 'a1', player_id: 'p1', status: 'present' },
    { id: 'a2', player_id: 'p2', status: 'absent' },
  ];
  const sum = summarize(ROSTER, records);
  assert.equal(sum.total, 3);
  assert.equal(sum.recorded, 2);
  assert.equal(sum.unrecorded, 1);
  assert.equal(sum.present, 1);
  assert.equal(sum.absent, 1, 'only the recorded absence counts');
});

test('an empty session has every player unrecorded, nobody absent, and no rate', () => {
  const sum = summarize(ROSTER, []);
  assert.deepEqual(
    { recorded: sum.recorded, unrecorded: sum.unrecorded, absent: sum.absent, present: sum.present, pct: sum.pct },
    { recorded: 0, unrecorded: 3, absent: 0, present: 0, pct: null },
  );
});

test('the attendance rate is (present + late) / completed records', () => {
  assert.equal(rate({ present: 3, late: 1, absent: 1, excused: 0 }), 80);
  assert.equal(rate({ present: 2, late: 0, absent: 2, excused: 0 }), 50);
  assert.equal(rate({ present: 0, late: 1, absent: 0, excused: 0 }), 100);
  assert.equal(rate({ present: 0, late: 0, absent: 0, excused: 0 }), null);
  // unrecorded players never enter the denominator
  const sum = summarize(ROSTER, [{ id: 'a1', player_id: 'p1', status: 'present' }]);
  assert.equal(sum.pct, 100);
  assert.equal(sum.unrecorded, 2);
});

test('planChanges creates, updates and clears rows without touching unchanged ones', () => {
  const records = [
    { id: 'a1', player_id: 'p1', status: 'present' },
    { id: 'a2', player_id: 'p2', status: 'absent' },
  ];
  const changes = planChanges({ roster: ROSTER, records, draft: { p1: 'present', p2: 'late', p3: 'present' } });
  assert.deepEqual(changes.create, [{ player_id: 'p3', status: 'present' }]);
  assert.deepEqual(changes.update, [{ id: 'a2', player_id: 'p2', status: 'late' }]);
  assert.deepEqual(changes.remove, []);
});

test('clearing a status removes the row (unrecorded is a real state)', () => {
  const records = [{ id: 'a1', player_id: 'p1', status: 'present' }];
  const changes = planChanges({ roster: ROSTER, records, draft: {} });
  assert.deepEqual(changes.remove, [{ id: 'a1', player_id: 'p1', status: 'present' }]);
});

test('saveAttendance sends one bulk upsert for the changes and deletes cleared rows', async () => {
  const { api, calls } = apiWith((url, init) => {
    if (url.endsWith('/api/attendance/bulk')) return { status: 200, body: { saved: 2, records: [] } };
    return { status: init.method === 'DELETE' ? 204 : 200, body: {} };
  });
  const result = await saveAttendance(api, {
    sessionId: 's1',
    roster: ROSTER,
    records: [
      { id: 'a1', player_id: 'p1', status: 'absent' },
      { id: 'a3', player_id: 'p3', status: 'present' },
    ],
    draft: { p1: 'present', p2: 'late' },
  });
  assert.deepEqual(result, { saved: 2, cleared: 1 });
  assert.deepEqual(
    calls.map((c) => `${c.method} ${urlOf(c)}`),
    ['POST /api/attendance/bulk', 'DELETE /api/attendance/a3'],
  );
  assert.deepEqual(calls[0].body, {
    session_id: 's1',
    records: [
      { player_id: 'p1', status: 'present' },
      { player_id: 'p2', status: 'late' },
    ],
  });
});

test('a bulk refusal is thrown, never swallowed and never retried row by row', async () => {
  const { api, calls } = apiWith(() => ({ status: 403, body: { error: 'forbidden', message: 'not allowed' } }));
  await assert.rejects(
    saveAttendance(api, { sessionId: 's1', roster: ROSTER, records: [], draft: { p1: 'present' } }),
    (err) => err.isRefusal,
  );
  assert.equal(calls.length, 1);
});

test('nothing to save makes no request at all', async () => {
  const { api, calls } = apiWith(() => ({ status: 200, body: { saved: 0 } }));
  const result = await saveAttendance(api, {
    sessionId: 's1',
    roster: ROSTER,
    records: [{ id: 'a1', player_id: 'p1', status: 'present' }],
    draft: { p1: 'present' },
  });
  assert.deepEqual(result, { saved: 0, cleared: 0 });
  assert.equal(calls.length, 0);
});

// ---------------------------------------------------------------- evaluation rules

test('scores are 1-5 on the eight criteria, behaviour stays separate', () => {
  const body = buildEvaluation({
    playerId: 'p1',
    teamId: 't1',
    coachId: 'c1',
    date: '2026-12-20',
    scores: { shooting: 5, dribbling: 1, discipline: 4 },
    behaviour: 3,
  });
  assert.equal(body.shooting, 5);
  assert.equal(body.dribbling, 1);
  assert.equal(body.discipline, 4, 'commitment is scored like the spec says');
  assert.equal(body.behaviour, 3);
  assert.equal(body.passing, undefined, 'unscored criteria are not sent as zero');

  assert.throws(() => buildEvaluation({ playerId: 'p1', date: '2026-12-20', scores: { shooting: 0 } }), /invalid score/);
  assert.throws(() => buildEvaluation({ playerId: 'p1', date: '2026-12-20', scores: { shooting: 6 } }), /invalid score/);
  assert.throws(() => buildEvaluation({ playerId: 'p1', date: '2026-12-20', scores: { discipline: 9 } }), /invalid score/);
  assert.throws(() => buildEvaluation({ playerId: 'p1', date: '2026-12-20', scores: {}, behaviour: 9 }), /invalid score/);
  assert.throws(() => buildEvaluation({ date: '2026-12-20' }), /player_id/);
});

test('the average is equal over the eight criteria and ignores behaviour', () => {
  assert.equal(CRITERIA.length, 8);
  assert.ok(CRITERIA.includes('discipline'));
  assert.equal(averageScore({ shooting: 4, dribbling: 3, behaviour: 1 }), 3.5);
  assert.equal(averageScore({ shooting: 4, discipline: 2 }), 3);
  assert.equal(averageScore({ shooting: 4 }), 4);
  assert.equal(averageScore({ behaviour: 5 }), null);
  assert.equal(averageScore({}), null);
});

// ---------------------------------------------------------------- dashboard shape

const DASH = {
  teams: 3,
  active_players: 11,
  sessions_this_month: 12,
  upcoming_sessions: [{ id: 's1', date: '2026-12-21', start_at: '18:00:00', title: 'Skills', team: 'U12', kind: 'training' }],
  pending_attendance: [],
  attendance_pct: 87.5,
  attendance_records: 48,
  evaluation_avg: 3.42,
  evaluated_players_this_month: 21,
  pending_approvals: 2,
  upcoming_matches: { count: 1, rows: [{ id: 'g1', team: 'U12', opponent: 'فريق س', date: '2026-12-24', status: 'scheduled', court: null }] },
  attendance_trend: [{ week: '2026-12-14', pct: 84.2 }, { week: '2026-12-07', pct: null }],
  money: { billed_piasters: 350000, collected_piasters: 210000, outstanding_piasters: 140000 },
  invoices: 40,
  overdue_invoices: 6,
  subscription: { plan: 'pro', price_piasters: 39900, launch_price_piasters: 27900, renews_on: '2027-01-03' },
  role: 'owner',
};

test('the dashboard is passed through, and null measurements stay null', async () => {
  const api = { dashboard: async () => ({ ...DASH }) };
  const data = await loadDashboard(api);
  assert.deepEqual(data, DASH);

  const empty = await loadDashboard({
    dashboard: async () => ({ ...DASH, attendance_pct: null, evaluation_avg: null, overdue_invoices: null, invoices: null, money: null, upcoming_sessions: [] }),
  });
  assert.equal(empty.attendance_pct, null, 'no denominator must not become 0');
  assert.equal(empty.evaluation_avg, null);
  assert.equal(empty.overdue_invoices, null, 'a coach must not see money');
  assert.equal(empty.money, null, 'money is null for a coach, not zeros');
  assert.deepEqual(empty.upcoming_sessions, []);
  assert.deepEqual(empty.attendance_trend.map((w) => w.pct), [84.2, null], 'a week with no records stays null');

  const bare = await loadDashboard({ dashboard: async () => ({ ...DASH, attendance_records: undefined }) });
  assert.equal(bare.attendance_records, 0, 'an old server that does not send the count sends nothing, not NaN');
});

test('a dashboard answer that is not the documented shape is rejected, and refusals propagate', async () => {
  await assert.rejects(loadDashboard({ dashboard: async () => ({ ok: true }) }), (err) => err.code === 'invalid_response');
  await assert.rejects(
    loadDashboard({
      dashboard: async () => {
        throw new ApiError(403, 'forbidden', 'not allowed');
      },
    }),
    (err) => err.isRefusal,
  );
});

test('normalizeDashboard never invents a session field', () => {
  const data = normalizeDashboard({ ...DASH, upcoming_sessions: [{ id: 's1' }] });
  assert.deepEqual(data.upcoming_sessions, [{ id: 's1', date: undefined, start_at: null, title: '', team: '', kind: 'training' }]);
});

// ---------------------------------------------------------------- i18n

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (entry.endsWith('.js')) out.push(full);
  }
  return out;
}

test('every literal translation key used by the screens exists in Arabic and English', () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = walk(root);
  const keys = new Set();
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) keys.add(match[1]);
    for (const match of source.matchAll(/translate\([^,]+,\s*'([a-zA-Z0-9_.]+)'/g)) keys.add(match[1]);
  }
  assert.ok(keys.size > 40, `expected many keys, found ${keys.size}`);
  assert.deepEqual([...keys].filter((key) => !(key in STRINGS.ar)), [], 'Arabic keys missing');
  assert.deepEqual([...keys].filter((key) => !(key in STRINGS.en)), [], 'English keys missing');
});

test('both locales carry the same keys, and translation interpolates', () => {
  assert.deepEqual(Object.keys(STRINGS.ar).sort(), Object.keys(STRINGS.en).sort());
  assert.equal(translate('en', 'nav.attendance'), 'Attendance');
  assert.equal(translate('ar', 'nav.attendance'), 'الحضور');
  assert.equal(translate('ar', 'missing.key'), 'missing.key');
  assert.equal(translate('ar', 'evaluations.discipline'), 'الالتزام');
});
