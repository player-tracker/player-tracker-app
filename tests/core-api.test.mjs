// Contract tests for the core module: every endpoint the screens use, the error
// mapping the UI depends on, and the pure rules (attendance, evaluations, dashboard).
//
// These tests never touch a network: fetch is stubbed, so they run anywhere.
// The live-database version is tests/core-live.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { createApi, ApiError, EVALUATION_FIELDS } from '../web/modules/core/api.js';
import { summarize, planChanges, saveAttendance } from '../web/modules/core/models/attendance.js';
import { buildEvaluation, averageScore, CRITERIA } from '../web/modules/core/models/evaluations.js';
import { loadDashboard, composeDashboard } from '../web/modules/core/models/dashboard.js';
import { STRINGS, translate } from '../web/modules/core/i18n.js';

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
    return new Response(payload, {
      status,
      headers: { 'content-type': 'application/json' },
    });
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

test('attendance: per-session read, row writes, and the bulk call', async () => {
  const { api, calls } = apiWith((url, init) => ({ status: init.method === 'POST' ? 201 : 200, body: {} }));
  await api.attendance.bySession('s1');
  await api.attendance.create({ session_id: 's1', player_id: 'p1', status: 'late', academy_id: 'x' });
  await api.attendance.update('a1', { status: 'present' });
  await api.attendance.remove('a1');
  await api.attendance.bulk('s1', [{ player_id: 'p1', status: 'present' }]);

  assert.equal(urlOf(calls[0]), '/api/attendance?select=*&session_id=eq.s1&order=created_at.asc');
  assert.deepEqual(calls[1].body, { session_id: 's1', player_id: 'p1', status: 'late' });
  assert.deepEqual(calls[3 + 1].body, { session_id: 's1', records: [{ player_id: 'p1', status: 'present' }] });
  assert.equal(calls[4].method, 'POST');
  assert.equal(urlOf(calls[4]), '/api/attendance/bulk');
});

test('evaluations: list per player, create carries coach, date, behaviour and empty discipline', async () => {
  const { api, calls } = apiWith(() => ({ status: 201, body: { id: 'e1' } }));
  await api.evaluations.byPlayer('p1', 20);
  const body = buildEvaluation({
    playerId: 'p1',
    teamId: 't1',
    coachId: 'coach-1',
    date: '2026-12-20',
    scores: { shooting: 4, dribbling: 3, passing: 5 },
    behaviour: 4,
    note: '  جيد  ',
  });
  await api.evaluations.create({ ...body, academy_id: 'x' });

  assert.equal(urlOf(calls[0]), '/api/evaluations?select=*&player_id=eq.p1&order=date.desc&limit=20');
  assert.deepEqual(calls[1].body, {
    player_id: 'p1',
    date: '2026-12-20',
    discipline: null,
    team_id: 't1',
    coach_id: 'coach-1',
    shooting: 4,
    dribbling: 3,
    passing: 5,
    behaviour: 4,
    note: 'جيد',
  });
  // every field the client may send is declared in EVALUATION_FIELDS
  for (const key of Object.keys(calls[1].body)) assert.ok(EVALUATION_FIELDS.includes(key), `${key} must be declared`);
});

test('dashboard hits GET /api/dashboard', async () => {
  const { api, calls } = apiWith(() => ({ body: { counts: { teams: 0 } } }));
  await api.dashboard();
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
  assert.equal(sum.late, 0);
  assert.equal(sum.excused, 0);
});

test('an empty session has every player unrecorded and nobody absent', () => {
  const sum = summarize(ROSTER, []);
  assert.deepEqual(
    { recorded: sum.recorded, unrecorded: sum.unrecorded, absent: sum.absent, present: sum.present },
    { recorded: 0, unrecorded: 3, absent: 0, present: 0 },
  );
});

test('planChanges creates, updates and clears rows without touching unchanged ones', () => {
  const records = [
    { id: 'a1', player_id: 'p1', status: 'present' },
    { id: 'a2', player_id: 'p2', status: 'absent' },
  ];
  const draft = { p1: 'present', p2: 'late', p3: 'present' };
  const changes = planChanges({ roster: ROSTER, records, draft });
  assert.deepEqual(changes.create, [{ player_id: 'p3', status: 'present' }]);
  assert.deepEqual(changes.update, [{ id: 'a2', player_id: 'p2', status: 'late' }]);
  assert.deepEqual(changes.remove, []);
});

test('clearing a status removes the row (unrecorded is a real state)', () => {
  const records = [{ id: 'a1', player_id: 'p1', status: 'present' }];
  const changes = planChanges({ roster: ROSTER, records, draft: {} });
  assert.deepEqual(changes.remove, [{ id: 'a1', player_id: 'p1', status: 'present' }]);
});

test('saveAttendance uses the bulk endpoint when it exists', async () => {
  const { api, calls } = apiWith(() => ({ status: 200, body: { saved: 2 } }));
  const result = await saveAttendance(api, {
    sessionId: 's1',
    roster: ROSTER,
    records: [{ id: 'a1', player_id: 'p1', status: 'absent' }],
    draft: { p1: 'present', p2: 'late' },
  });
  assert.equal(result.mode, 'bulk');
  assert.equal(calls.length, 1);
  assert.equal(urlOf(calls[0]), '/api/attendance/bulk');
  assert.deepEqual(calls[0].body, {
    session_id: 's1',
    records: [
      { player_id: 'p2', status: 'late' },
      { player_id: 'p1', status: 'present' },
    ],
  });
});

test('saveAttendance falls back to per-row writes when the bulk route is missing, and says so', async () => {
  const { api, calls } = apiWith((url, init) => {
    if (url.endsWith('/api/attendance/bulk')) return { status: 405, body: { error: 'method_not_allowed', message: 'POST' } };
    return { status: init.method === 'POST' ? 201 : 200, body: { id: 'new' } };
  });
  const result = await saveAttendance(api, {
    sessionId: 's1',
    roster: ROSTER,
    records: [{ id: 'a1', player_id: 'p1', status: 'absent' }],
    draft: { p1: 'present', p2: 'late' },
  });
  assert.equal(result.mode, 'rows');
  assert.equal(result.created, 1);
  assert.equal(result.updated, 1);
  assert.equal(calls.length, 3, 'one bulk attempt + two row writes');
  assert.equal(urlOf(calls[1]), '/api/attendance');
  assert.equal(urlOf(calls[2]), '/api/attendance/a1');
});

test('a refusal during a fallback write is never swallowed', async () => {
  const { api } = apiWith((url) => {
    if (url.endsWith('/api/attendance/bulk')) return { status: 405, body: { error: 'method_not_allowed' } };
    return { status: 403, body: { error: 'forbidden', message: 'not allowed' } };
  });
  await assert.rejects(
    saveAttendance(api, { sessionId: 's1', roster: ROSTER, records: [], draft: { p1: 'present' } }),
    (err) => err.isRefusal,
  );
});

// ---------------------------------------------------------------- evaluation rules

test('scores are 1-5, behaviour is separate, discipline stays empty', () => {
  const body = buildEvaluation({
    playerId: 'p1',
    teamId: 't1',
    coachId: 'c1',
    date: '2026-12-20',
    scores: { shooting: 5, dribbling: 1 },
    behaviour: 3,
  });
  assert.equal(body.discipline, null);
  assert.equal(body.behaviour, 3);
  assert.equal(body.shooting, 5);
  assert.equal(body.dribbling, 1);
  assert.equal(body.passing, undefined, 'unscored criteria are not sent as zero');

  assert.throws(() => buildEvaluation({ playerId: 'p1', date: '2026-12-20', scores: { shooting: 0 } }), /invalid score/);
  assert.throws(() => buildEvaluation({ playerId: 'p1', date: '2026-12-20', scores: { shooting: 6 } }), /invalid score/);
  assert.throws(() => buildEvaluation({ playerId: 'p1', date: '2026-12-20', scores: {}, behaviour: 9 }), /invalid score/);
  assert.throws(() => buildEvaluation({ date: '2026-12-20' }), /player_id/);
});

test('the average ignores behaviour and unscored criteria', () => {
  assert.equal(averageScore({ shooting: 4, dribbling: 3, behaviour: 1 }), 3.5);
  assert.equal(averageScore({ shooting: 4 }), 4);
  assert.equal(averageScore({}), null);
  assert.equal(CRITERIA.length, 7);
});

// ---------------------------------------------------------------- dashboard fallback

function fakeListApi(overrides = {}) {
  return {
    dashboard: async () => {
      throw new ApiError(404, 'not_found', 'unknown resource');
    },
    teams: { list: async () => [{ id: 't1', name: 'U12' }, { id: 't2', name: 'U14' }] },
    players: {
      list: async () => [
        { id: 'p1', team_id: 't1', active: true },
        { id: 'p2', team_id: 't1', active: true },
        { id: 'p3', team_id: 't1', active: false },
      ],
    },
    courts: { list: async () => [{ id: 'c1', name: 'ملعب' }] },
    trainings: {
      inRange: async () => [
        { id: 's1', team_id: 't1', court_id: 'c1', date: '2026-12-20', start_at: '17:00:00', end_at: '18:30:00', title: 'تمرين', kind: 'training' },
        { id: 's2', team_id: 't2', court_id: null, date: '2026-12-20', start_at: '19:00:00', end_at: '20:00:00', title: '', kind: 'training' },
      ],
    },
    attendance: {
      list: async () => [
        { id: 'a1', session_id: 's1', player_id: 'p1', status: 'present' },
        { id: 'a2', session_id: 's1', player_id: 'p2', status: 'absent' },
      ],
    },
    evaluations: { list: async () => [{ id: 'e1', player_id: 'p1', date: '2026-12-19', shooting: 4, behaviour: 5 }] },
    ...overrides,
  };
}

test('dashboard falls back to the list endpoints and reports composed', async () => {
  const result = await loadDashboard(fakeListApi(), { today: '2026-12-20' });
  assert.equal(result.source, 'composed');
  const data = result.data;
  assert.equal(data.counts.teams, 2);
  assert.equal(data.counts.players_active, 2);
  assert.equal(data.sessions_today.length, 2);
  assert.equal(data.attendance_today.recorded, 2);
  assert.equal(data.attendance_today.present, 1);
  assert.equal(data.attendance_today.absent, 1);
  // team t1 has 2 active players, team t2 has none: 2 recorded of 2, 0 unrecorded
  assert.equal(data.attendance_today.total, 2);
  assert.equal(data.attendance_today.unrecorded, 0);
  assert.equal(data.recent_evaluations[0].player_name, '');
  assert.equal(data.recent_evaluations[0].average, 4);
});

test('dashboard uses the endpoint when it answers, and never swallows a refusal', async () => {
  const endpoint = fakeListApi({ dashboard: async () => ({ date: '2026-12-20', counts: { teams: 5 }, sessions_today: [], attendance_today: {}, recent_evaluations: [] }) });
  const result = await loadDashboard(endpoint, { today: '2026-12-20' });
  assert.equal(result.source, 'endpoint');
  assert.equal(result.data.counts.teams, 5);

  const refused = fakeListApi({
    dashboard: async () => {
      throw new ApiError(403, 'forbidden', 'not allowed');
    },
  });
  await assert.rejects(loadDashboard(refused, { today: '2026-12-20' }), (err) => err.isRefusal);
});

test('composeDashboard counts unrecorded separately from absent', async () => {
  const api = fakeListApi({
    attendance: { list: async () => [{ id: 'a1', session_id: 's1', player_id: 'p1', status: 'absent' }] },
  });
  const data = await composeDashboard(api, { today: '2026-12-20' });
  assert.equal(data.attendance_today.recorded, 1);
  assert.equal(data.attendance_today.absent, 1);
  assert.equal(data.attendance_today.unrecorded, 1, 'the second active player is unrecorded, not absent');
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
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'modules', 'core');
  const files = walk(root);
  const keys = new Set();
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) keys.add(match[1]);
    for (const match of source.matchAll(/translate\([^,]+,\s*'([a-zA-Z0-9_.]+)'/g)) keys.add(match[1]);
  }
  assert.ok(keys.size > 40, `expected many keys, found ${keys.size}`);
  const missingAr = [...keys].filter((key) => !(key in STRINGS.ar));
  const missingEn = [...keys].filter((key) => !(key in STRINGS.en));
  assert.deepEqual(missingAr, [], 'Arabic keys missing');
  assert.deepEqual(missingEn, [], 'English keys missing');
});

test('both locales carry the same keys, and translation interpolates', () => {
  assert.deepEqual(Object.keys(STRINGS.ar).sort(), Object.keys(STRINGS.en).sort());
  assert.equal(translate('en', 'nav.attendance'), 'Attendance');
  assert.equal(translate('ar', 'nav.attendance'), 'الحضور');
  assert.equal(translate('ar', 'missing.key'), 'missing.key');
  assert.equal(translate('ar', 'status.present', { x: 1 }), 'حاضر');
});
