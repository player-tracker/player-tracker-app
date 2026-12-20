// Live integration test for the core module: runs the real API in front of the real
// Postgres database with a throwaway academy of fake data.
//
//   PT_LIVE=1 PT_API_BASE=http://127.0.0.1:8000 node --test tests/core-live.test.mjs
//
// It skips itself when PT_LIVE is not set, so it never runs by accident in CI.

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
  const state = { teamId: null, courtId: null, playerIds: [], sessionId: null, attendanceIds: [], evaluationId: null };
  const today = todayIso();

  await t.test('GET /api/me returns the owner membership', async () => {
    const me = await api.me();
    assert.equal(me.email, email);
    assert.equal(me.role, 'owner');
    assert.equal(me.academy.id, academyId);
    assert.ok(me.user_id);
  });

  await t.test('GET /api/dashboard answers the final shape with nulls, not zeros', async () => {
    const data = await loadDashboard(api);
    assert.equal(data.teams, 0);
    assert.equal(data.active_players, 0);
    assert.equal(data.sessions_this_month, 0);
    assert.deepEqual(data.upcoming_sessions, []);
    assert.equal(data.attendance_pct, null, 'no denominator means null');
    assert.equal(data.evaluation_avg, null);
    assert.equal(data.overdue_invoices, 0);
    assert.equal(data.role, 'owner');
  });

  await t.test('teams: empty, create, read, plan limit', async () => {
    assert.deepEqual(await api.teams.list(), []);
    const team = await api.teams.create({ name: 'فريق الاختبار', age_group: 'U12' });
    assert.ok(team.id);
    state.teamId = team.id;
    const list = await api.teams.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].academy_id, academyId, 'the server sets the academy from the membership');

    await assert.rejects(api.teams.create({ name: 'فريق تاني' }), (err) => {
      assert.ok(err instanceof ApiError);
      assert.equal(err.code, 'plan_limit_teams');
      assert.equal(err.status, 400);
      return true;
    });
  });

  await t.test('courts: Pro-only, so a free academy is refused and the refusal is typed', async () => {
    await assert.rejects(api.courts.create({ name: 'ملعب الاختبار' }), (err) => {
      // The database raises pro_required, but api/server.js does not map that code yet,
      // so it arrives as a 400 `error` whose message names the trigger. Reported.
      assert.equal(err.status, 400);
      assert.match(err.message, /pro_required/);
      return true;
    });
    assert.deepEqual(await api.courts.list(), []);
  });

  await t.test('players: create two, filter by team', async () => {
    const first = await api.players.create({ team_id: state.teamId, name: 'لاعب أول', birth_date: '2014-05-01', position: 'PG', jersey: 7 });
    const second = await api.players.create({ team_id: state.teamId, name: 'لاعب تاني', position: 'C', jersey: 11 });
    state.playerIds = [first.id, second.id];
    const roster = await api.players.byTeam(state.teamId);
    assert.equal(roster.length, 2);
    assert.equal(roster[0].academy_id, academyId);
  });

  await t.test('trainings: create, list with nested parts, conflict refused', async () => {
    const me = await api.me();
    const session = await api.trainings.create({
      team_id: state.teamId,
      coach_id: me.user_id,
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

    // the same coach, same date, overlapping: refused by the database
    await assert.rejects(
      api.trainings.create({ team_id: state.teamId, coach_id: me.user_id, date: today, start_at: '18:00', end_at: '19:00', kind: 'training' }),
      (err) => {
        assert.equal(err.code, 'session_conflict');
        return true;
      },
    );
  });

  await t.test('session parts: create, read back nested, delete', async () => {
    const part = await api.parts.create({ session_id: state.sessionId, name: 'تسخين', minutes: 10, position: 0 });
    assert.ok(part.id);
    let sessions = await api.trainings.inRange(today, today);
    assert.equal(sessions[0].session_parts.length, 1);
    assert.equal(sessions[0].session_parts[0].name, 'تسخين');
    await api.parts.remove(part.id);
    sessions = await api.trainings.inRange(today, today);
    assert.equal(sessions[0].session_parts.length, 0);
  });

  await t.test('attendance: per-session rows, unrecorded is not absent', async () => {
    assert.deepEqual(await api.attendance.bySession(state.sessionId), []);
    const row = await api.attendance.create({ session_id: state.sessionId, player_id: state.playerIds[0], status: 'late' });
    state.attendanceIds.push(row.id);

    const rows = await api.attendance.bySession(state.sessionId);
    const roster = await api.players.byTeam(state.teamId);
    const summary = summarize(roster, rows);
    assert.equal(summary.recorded, 1);
    assert.equal(summary.unrecorded, 1);
    assert.equal(summary.absent, 0, 'the player with no record is not absent');
    assert.equal(summary.pct, 100, 'late counts in the rate numerator');
  });

  await t.test('POST /api/attendance/bulk upserts and a re-sent batch keeps the same rows', async () => {
    const first = await api.attendance.bulk(state.sessionId, [
      { player_id: state.playerIds[0], status: 'present' },
      { player_id: state.playerIds[1], status: 'late' },
    ]);
    assert.equal(first.saved, 2);
    const firstIds = first.records.map((row) => row.id).sort();

    const second = await api.attendance.bulk(state.sessionId, [
      { player_id: state.playerIds[0], status: 'absent' },
      { player_id: state.playerIds[1], status: 'late' },
    ]);
    assert.equal(second.saved, 2);
    assert.deepEqual(second.records.map((row) => row.id).sort(), firstIds, 'upsert, not duplicate rows');

    const rows = await api.attendance.bySession(state.sessionId);
    assert.equal(rows.length, 2);
    const statuses = new Map(rows.map((row) => [row.player_id, row.status]));
    assert.equal(statuses.get(state.playerIds[0]), 'absent');
    assert.equal(statuses.get(state.playerIds[1]), 'late');
  });

  await t.test('saveAttendance writes through the bulk endpoint and clears a removed status', async () => {
    const roster = await api.players.byTeam(state.teamId);
    const records = await api.attendance.bySession(state.sessionId);
    const result = await saveAttendance(api, {
      sessionId: state.sessionId,
      roster,
      records,
      draft: { [state.playerIds[0]]: 'present' }, // player 2 cleared -> row deleted
    });
    assert.equal(result.saved, 1);
    assert.equal(result.cleared, 1);
    const after = await api.attendance.bySession(state.sessionId);
    assert.equal(after.length, 1);
    assert.equal(after[0].status, 'present');
  });

  await t.test('evaluations: eight 1-5 criteria, behaviour separate, coach and date attached', async () => {
    const me = await api.me();
    const body = buildEvaluation({
      playerId: state.playerIds[0],
      teamId: state.teamId,
      coachId: me.user_id,
      date: today,
      scores: { shooting: 4, dribbling: 3, passing: 5, defense: 2, rebounding: 3, fitness: 4, decision_making: 3, discipline: 5 },
      behaviour: 5,
      note: 'اختبار',
    });
    const created = await api.evaluations.create(body);
    state.evaluationId = created.id;
    assert.equal(created.discipline, 5, 'commitment is scored');
    assert.equal(created.behaviour, 5);
    assert.equal(created.date, today);
    assert.equal(created.coach_id, me.user_id);

    const history = await api.evaluations.byPlayer(state.playerIds[0], 10);
    assert.equal(history.length, 1);
    assert.equal(history[0].shooting, 4);

    await assert.rejects(api.evaluations.create({ player_id: state.playerIds[0], date: today, shooting: 9 }), (err) => err.status === 400);
  });

  await t.test('dashboard reflects the session, the attendance and the evaluations', async () => {
    const data = await loadDashboard(api);
    assert.equal(data.teams, 1);
    assert.equal(data.active_players, 2);
    assert.equal(data.sessions_this_month, 1);
    assert.equal(data.upcoming_sessions.length, 1);
    assert.equal(data.upcoming_sessions[0].id, state.sessionId);
    assert.equal(data.attendance_pct, 100, 'one present record out of one completed');
    assert.ok(typeof data.evaluation_avg === 'number' && data.evaluation_avg > 0);
    assert.equal(data.overdue_invoices, 0);
  });

  await t.test('history blocks a hard delete: deactivation is the real path, and the order is attendance, players, team', async () => {
    // the composite foreign keys keep history: a team with players, and a player with attendance
    await assert.rejects(api.teams.remove(state.teamId), (err) => err.status === 409);
    await assert.rejects(api.players.remove(state.playerIds[0]), (err) => err.status === 409);

    // what the screen offers instead: deactivate, history stays
    const inactive = await api.players.update(state.playerIds[0], { active: false });
    assert.equal(inactive.active, false);
    await api.players.update(state.playerIds[0], { active: true });

    // and the honest delete order: history first (evaluations, attendance, the session),
    // then the players, then the team. Every step is refused by a foreign key otherwise.
    if (state.evaluationId) await api.evaluations.remove(state.evaluationId);
    for (const row of await api.attendance.bySession(state.sessionId)) await api.attendance.remove(row.id);
    await api.trainings.remove(state.sessionId);
    for (const id of state.playerIds) await api.players.remove(id);
    await api.teams.remove(state.teamId);
    assert.deepEqual(await api.teams.list(), []);
    assert.deepEqual(await api.attendance.bySession(state.sessionId), []);
  });
});
