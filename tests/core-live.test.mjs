// Live integration test for the core module: runs the real API in front of the real
// Postgres database with a throwaway academy of fake data.
//
//   PT_LIVE=1 PT_API_BASE=http://127.0.0.1:8000 node --test tests/core-live.test.mjs
//
// It skips itself when PT_LIVE is not set, so it never runs by accident in CI.
// Endpoints that this server build does not publish yet are marked `todo` with the
// reason, so the gap is visible in the output instead of hidden.

import test from 'node:test';
import assert from 'node:assert/strict';

import { createApi, ApiError } from '../web/modules/core/api.js';
import { buildEvaluation } from '../web/modules/core/models/evaluations.js';
import { summarize, saveAttendance } from '../web/modules/core/models/attendance.js';
import { loadDashboard } from '../web/modules/core/models/dashboard.js';
import { todayIso } from '../web/modules/core/ui.js';

const LIVE = process.env.PT_LIVE === '1';
const BASE = (process.env.PT_API_BASE || 'http://127.0.0.1:8000').replace(/\/$/, '');
const PASSWORD = 'CoreLiveTest!2026';

function unique(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function register() {
  const email = `${unique('core')}@pt-test.local`;
  const res = await fetch(`${BASE}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ academy: `Core live ${new Date().toISOString()}`, email, password: PASSWORD }),
  });
  const body = await res.json().catch(() => null);
  assert.equal(res.status, 201, `register failed: ${res.status} ${JSON.stringify(body)}`);
  return { email, token: body.token, academyId: body.academy_id };
}

test('core module against the live API', { skip: LIVE ? false : 'set PT_LIVE=1 to run against a live API' }, async (t) => {
  const { email, token, academyId } = await register();
  const api = createApi({ baseUrl: BASE, getToken: () => token });
  const state = { teamId: null, courtId: null, playerIds: [], sessionId: null, attendanceId: null, evaluationId: null };
  const today = todayIso();

  await t.test('GET /api/me returns the owner membership', async () => {
    const me = await api.me();
    assert.equal(me.email, email);
    assert.equal(me.role, 'owner');
    assert.equal(me.plan, 'free');
    assert.equal(me.academy.id, academyId);
    assert.ok(me.user_id);
  });

  await t.test('teams: empty, create, read, plan limit', async () => {
    assert.deepEqual(await api.teams.list(), []);
    const team = await api.teams.create({ name: 'فريق الاختبار', age_group: 'U12' });
    assert.ok(team.id);
    state.teamId = team.id;
    const list = await api.teams.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'فريق الاختبار');
    assert.equal(list[0].academy_id, academyId, 'the server sets the academy from the membership');

    await assert.rejects(api.teams.create({ name: 'فريق تاني' }), (err) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.code, 'plan_limit_teams');
      assert.equal(err.status, 400);
      return true;
    });
  });

  await t.test('teams: update', async () => {
    const updated = await api.teams.update(state.teamId, { name: 'فريق الاختبار المعدل' });
    assert.equal(updated.name, 'فريق الاختبار المعدل');
  });

  await t.test('courts: create and list', async () => {
    const court = await api.courts.create({ name: 'ملعب الاختبار' });
    state.courtId = court.id;
    const courts = await api.courts.list();
    assert.equal(courts.length, 1);
  });

  await t.test('players: create two, filter by team', async () => {
    const first = await api.players.create({ team_id: state.teamId, name: 'لاعب أول', birth_date: '2014-05-01', position: 'PG', jersey: 7, guardian_phone: '01000000000' });
    const second = await api.players.create({ team_id: state.teamId, name: 'لاعب تاني', position: 'C', jersey: 11 });
    state.playerIds = [first.id, second.id];
    const roster = await api.players.byTeam(state.teamId);
    assert.equal(roster.length, 2);
    assert.equal(roster[0].academy_id, academyId);
  });

  await t.test('trainings: create, list with nested parts, conflict refused', async () => {
    const session = await api.trainings.create({
      team_id: state.teamId,
      court_id: state.courtId,
      date: today,
      start_at: '17:00',
      end_at: '18:30',
      title: 'تمرين الاختبار',
      kind: 'training',
    });
    state.sessionId = session.id;
    assert.equal(session.date, today);

    const sessions = await api.trainings.inRange(today, today);
    assert.equal(sessions.length, 1);
    assert.ok(Array.isArray(sessions[0].session_parts), 'parts come back nested');

    await assert.rejects(
      api.trainings.create({ team_id: state.teamId, court_id: state.courtId, date: today, start_at: '18:00', end_at: '19:00', kind: 'training' }),
      (err) => {
        assert.equal(err.code, 'session_conflict');
        assert.equal(err.status, 400);
        return true;
      },
    );
  });

  await t.test('session parts: create, read back nested', { todo: 'session_parts is missing from the TABLES map in api/server.js (foundation agent)' }, async () => {
    const part = await api.parts.create({ session_id: state.sessionId, name: 'تسخين', minutes: 10, position: 0 });
    assert.ok(part.id);
    const sessions = await api.trainings.inRange(today, today);
    assert.equal(sessions[0].session_parts.length, 1);
  });

  await t.test('attendance: per-session rows, update, unrecorded is not absent', async () => {
    assert.deepEqual(await api.attendance.bySession(state.sessionId), []);
    const row = await api.attendance.create({ session_id: state.sessionId, player_id: state.playerIds[0], status: 'late' });
    state.attendanceId = row.id;

    const rows = await api.attendance.bySession(state.sessionId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'late');

    const roster = await api.players.byTeam(state.teamId);
    const summary = summarize(roster, rows);
    assert.equal(summary.recorded, 1);
    assert.equal(summary.unrecorded, 1);
    assert.equal(summary.absent, 0, 'the player with no record is not absent');

    const updated = await api.attendance.update(state.attendanceId, { status: 'present' });
    assert.equal(updated.status, 'present');

    await assert.rejects(
      api.attendance.create({ session_id: state.sessionId, player_id: state.playerIds[0], status: 'absent' }),
      (err) => err.status === 409,
    );
  });

  await t.test('attendance bulk: client falls back and saves every row', async () => {
    const roster = await api.players.byTeam(state.teamId);
    const records = await api.attendance.bySession(state.sessionId);
    const result = await saveAttendance(api, {
      sessionId: state.sessionId,
      roster,
      records,
      draft: { [state.playerIds[0]]: 'present', [state.playerIds[1]]: 'excused' },
    });
    assert.ok(result.mode === 'bulk' || result.mode === 'rows');
    const after = await api.attendance.bySession(state.sessionId);
    assert.equal(after.length, 2);
    const byPlayer = new Map(after.map((row) => [row.player_id, row.status]));
    assert.equal(byPlayer.get(state.playerIds[1]), 'excused');
  });

  await t.test('POST /api/attendance/bulk answers as a published endpoint', { todo: 'route missing in api/server.js (foundation agent)' }, async () => {
    await api.attendance.bulk(state.sessionId, [{ player_id: state.playerIds[0], status: 'present' }]);
  });

  await t.test('evaluations: 1-5, behaviour separate, discipline empty, coach and date attached', async () => {
    const me = await api.me();
    const body = buildEvaluation({
      playerId: state.playerIds[0],
      teamId: state.teamId,
      coachId: me.user_id,
      date: today,
      scores: { shooting: 4, dribbling: 3, passing: 5, defense: 2, rebounding: 3, fitness: 4, decision_making: 3 },
      behaviour: 5,
      note: 'اختبار',
    });
    const created = await api.evaluations.create(body);
    state.evaluationId = created.id;
    assert.equal(created.discipline, null);
    assert.equal(created.behaviour, 5);
    assert.equal(created.date, today);
    assert.equal(created.coach_id, me.user_id);

    const history = await api.evaluations.byPlayer(state.playerIds[0], 10);
    assert.equal(history.length, 1);
    assert.equal(history[0].shooting, 4);

    await assert.rejects(
      api.evaluations.create({ player_id: state.playerIds[0], date: today, shooting: 9 }),
      (err) => err.status === 400,
    );
  });

  await t.test('GET /api/dashboard answers with counts', { todo: 'route missing in api/server.js (foundation agent)' }, async () => {
    const result = await loadDashboard(api, { today });
    assert.equal(result.source, 'endpoint');
  });

  await t.test('dashboard falls back honestly on this build', async () => {
    const result = await loadDashboard(api, { today });
    assert.equal(result.source, 'composed');
    assert.equal(result.data.counts.teams, 1);
    assert.equal(result.data.sessions_today.length, 1);
    assert.equal(result.data.attendance_today.recorded, 2);
    assert.equal(result.data.attendance_today.excused, 1);
  });

  await t.test('deleting the team cascades attendance away', async () => {
    await api.teams.remove(state.teamId);
    assert.deepEqual(await api.teams.list(), []);
    assert.deepEqual(await api.attendance.bySession(state.sessionId), []);
    assert.deepEqual(await api.players.byTeam(state.teamId), []);
  });
});
