// In-memory fake API for the dev harness and for the UI tests.
// It mirrors createApi()'s surface and the real server's answers, including the
// refusals: plan limit, session conflict, and the endpoints that are not published
// on the current server build (GET /api/dashboard, POST /api/attendance/bulk,
// /api/session_parts). Fake data only.

import { ApiError } from '../api.js';

const uuid = (() => {
  let n = 0;
  return (prefix) => {
    n += 1;
    const tail = String(n).padStart(12, '0');
    return `${prefix}-0000-4000-8000-${tail}`;
  };
})();

function daysFromToday(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function seed() {
  const teams = [
    { id: uuid('team'), academy_id: 'acad', name: 'فريق البراعم', age_group: 'U10', legacy_id: null, created_at: new Date().toISOString() },
    { id: uuid('team'), academy_id: 'acad', name: 'فريق الناشئين', age_group: 'U14', legacy_id: null, created_at: new Date().toISOString() },
    { id: uuid('team'), academy_id: 'acad', name: 'فريق الشباب', age_group: 'U18', legacy_id: null, created_at: new Date().toISOString() },
  ];
  const courts = [
    { id: uuid('court'), academy_id: 'acad', name: 'ملعب الصالة', created_at: new Date().toISOString() },
    { id: uuid('court'), academy_id: 'acad', name: 'الملعب المكشوف', created_at: new Date().toISOString() },
  ];
  const names = ['أحمد سامي', 'يوسف عادل', 'كريم مصطفى', 'عمر خالد', 'زياد طارق', 'مروان حسن', 'علي إبراهيم', 'سيف الدين', 'حسام الدين', 'طه محمد', 'أدهم وليد', 'مالك شريف'];
  const positions = ['PG', 'SG', 'SF', 'PF', 'C', 'غير محدد'];
  const players = names.map((name, index) => ({
    id: uuid('player'),
    academy_id: 'acad',
    team_id: teams[index % teams.length].id,
    name,
    birth_date: `${2014 - (index % 4)}-0${(index % 9) + 1}-1${index % 9}`,
    position: positions[index % positions.length],
    jersey: index + 4,
    guardian_name: `ولي أمر ${name.split(' ')[0]}`,
    guardian_phone: `0100000${String(1000 + index)}`,
    active: index !== 11,
    created_at: new Date().toISOString(),
  }));

  const sessions = [];
  const parts = [];
  const attendance = [];
  let partPos = 0;
  for (let dayOffset = -7; dayOffset <= 7; dayOffset += 1) {
    if (dayOffset % 3 !== 0 && dayOffset !== 0) continue;
    const team = teams[Math.abs(dayOffset) % teams.length];
    const session = {
      id: uuid('session'),
      academy_id: 'acad',
      team_id: team.id,
      court_id: courts[Math.abs(dayOffset) % courts.length].id,
      coach_id: null,
      date: daysFromToday(dayOffset),
      start_at: dayOffset % 2 === 0 ? '17:00:00' : '18:30:00',
      end_at: dayOffset % 2 === 0 ? '18:30:00' : '20:00:00',
      title: dayOffset === 0 ? 'تدريب مهارات' : 'تدريب أسبوعي',
      kind: 'training',
      created_at: new Date().toISOString(),
    };
    sessions.push(session);
    for (const [index, part] of [
      { name: 'تسخين', minutes: 15 },
      { name: 'تصويب', minutes: 25 },
      { name: 'لعب 3×3', minutes: 20 },
    ].entries()) {
      parts.push({ id: uuid('part'), academy_id: 'acad', session_id: session.id, name: part.name, minutes: part.minutes, position: partPos++ + index * 0 });
    }
    const roster = players.filter((p) => p.team_id === team.id && p.active !== false);
    roster.forEach((player, index) => {
      if (dayOffset === 0 && index >= 2) return; // today: some players are deliberately unrecorded
      if (dayOffset > 0) return; // future sessions have no records at all
      const statuses = ['present', 'present', 'late', 'absent', 'excused'];
      attendance.push({
        id: uuid('att'),
        academy_id: 'acad',
        session_id: session.id,
        player_id: player.id,
        status: statuses[index % statuses.length],
        note: '',
        created_at: new Date().toISOString(),
      });
    });
  }

  const evaluations = [];
  for (const player of players.slice(0, 6)) {
    for (let i = 0; i < 2; i += 1) {
      evaluations.push({
        id: uuid('eval'),
        academy_id: 'acad',
        player_id: player.id,
        team_id: player.team_id,
        coach_id: 'user-1',
        date: daysFromToday(-(i + 1) * 5),
        shooting: 3 + (i % 3),
        dribbling: 2 + (i % 4),
        passing: 3,
        defense: 2 + (i % 2),
        rebounding: 3,
        fitness: 4,
        decision_making: 2 + (i % 3),
        discipline: null,
        behaviour: 4 + (i % 2),
        note: i === 0 ? 'تحسن واضح في التصويب' : '',
        created_at: new Date().toISOString(),
      });
    }
  }

  const games = [
    { id: uuid('game'), academy_id: 'acad', team_id: teams[0].id, date: daysFromToday(3), opponent: 'فريق النصر', our_score: 0, their_score: 0, status: 'scheduled', created_at: new Date().toISOString() },
    { id: uuid('game'), academy_id: 'acad', team_id: teams[1].id, date: daysFromToday(6), opponent: 'أكاديمية المستقبل', our_score: 0, their_score: 0, status: 'scheduled', created_at: new Date().toISOString() },
  ];

  return { teams, courts, players, sessions, parts, attendance, evaluations, games };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

const delay = (ms = 90) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Mirrors the current server build: /api/dashboard, /api/attendance/bulk (upsert)
 * and /api/session_parts all answer.
 * @param {object} options
 * @param {'owner'|'coach'|'parent'} [options.role] role used to produce real refusals
 */
export function createMockApi({ role = 'owner', data = seed() } = {}) {
  const db = clone(data);
  const refuse = () => {
    if (role === 'owner') return;
    throw new ApiError(403, 'forbidden', 'not allowed for this user');
  };

  function conflict(session) {
    return db.sessions.some(
      (other) =>
        other.id !== session.id &&
        other.date === session.date &&
        ((other.court_id && other.court_id === session.court_id) || (other.coach_id && other.coach_id === session.coach_id)) &&
        other.start_at < session.end_at &&
        session.start_at < other.end_at,
    );
  }

  function withParts(session) {
    return { ...session, session_parts: db.parts.filter((part) => part.session_id === session.id).sort((a, b) => a.position - b.position) };
  }

  return {
    role,
    teams: {
      async list() {
        await delay();
        return clone(db.teams);
      },
      async create(input) {
        await delay();
        refuse();
        if (db.teams.length >= 3) throw new ApiError(400, 'plan_limit_teams', 'plan_limit_teams');
        const team = { id: uuid('team'), academy_id: 'acad', legacy_id: null, created_at: new Date().toISOString(), ...input };
        db.teams.push(team);
        return clone(team);
      },
      async update(id, patch) {
        await delay();
        refuse();
        const team = db.teams.find((t) => t.id === id);
        if (!team) throw new ApiError(404, 'not_found', 'not found');
        Object.assign(team, patch);
        return clone(team);
      },
      async remove(id) {
        await delay();
        refuse();
        db.teams = db.teams.filter((t) => t.id !== id);
        db.players = db.players.filter((p) => p.team_id !== id);
        return null;
      },
    },
    players: {
      async list() {
        await delay();
        return clone(db.players);
      },
      async byTeam(teamId) {
        await delay();
        return clone(db.players.filter((p) => p.team_id === teamId));
      },
      async create(input) {
        await delay();
        refuse();
        const player = { id: uuid('player'), academy_id: 'acad', created_at: new Date().toISOString(), ...input };
        db.players.push(player);
        return clone(player);
      },
      async update(id, patch) {
        await delay();
        refuse();
        const player = db.players.find((p) => p.id === id);
        if (!player) throw new ApiError(404, 'not_found', 'not found');
        Object.assign(player, patch);
        return clone(player);
      },
      async remove(id) {
        await delay();
        refuse();
        db.players = db.players.filter((p) => p.id !== id);
        return null;
      },
    },
    courts: {
      async list() {
        await delay();
        return clone(db.courts);
      },
      async create(input) {
        await delay();
        refuse();
        const court = { id: uuid('court'), academy_id: 'acad', created_at: new Date().toISOString(), ...input };
        db.courts.push(court);
        return clone(court);
      },
      async update(id, patch) {
        await delay();
        refuse();
        const court = db.courts.find((c) => c.id === id);
        if (!court) throw new ApiError(404, 'not_found', 'not found');
        Object.assign(court, patch);
        return clone(court);
      },
      async remove(id) {
        await delay();
        refuse();
        db.courts = db.courts.filter((c) => c.id !== id);
        return null;
      },
    },
    trainings: {
      async list() {
        await delay();
        return clone(db.sessions.map(withParts));
      },
      async inRange(from, to) {
        await delay();
        return clone(db.sessions.filter((s) => s.date >= from && s.date <= to).map(withParts));
      },
      async forTeam(teamId) {
        await delay();
        return clone(
          db.sessions
            .filter((s) => s.team_id === teamId)
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
            .map(withParts),
        );
      },
      async create(input) {
        await delay();
        refuse();
        if (conflict(input)) throw new ApiError(400, 'session_conflict', 'session_conflict');
        const session = { id: uuid('session'), academy_id: 'acad', created_at: new Date().toISOString(), ...input };
        db.sessions.push(session);
        return clone(session);
      },
      async update(id, patch) {
        await delay();
        refuse();
        const session = db.sessions.find((s) => s.id === id);
        if (!session) throw new ApiError(404, 'not_found', 'not found');
        if (conflict({ ...session, ...patch })) throw new ApiError(400, 'session_conflict', 'session_conflict');
        Object.assign(session, patch);
        return clone(session);
      },
      async remove(id) {
        await delay();
        refuse();
        db.sessions = db.sessions.filter((s) => s.id !== id);
        db.parts = db.parts.filter((p) => p.session_id !== id);
        db.attendance = db.attendance.filter((a) => a.session_id !== id);
        return null;
      },
    },
    parts: {
      async list(sessionId) {
        await delay();
        return clone(db.parts.filter((p) => p.session_id === sessionId));
      },
      async create(input) {
        await delay();
        refuse();
        const part = { id: uuid('part'), academy_id: 'acad', ...input };
        db.parts.push(part);
        return clone(part);
      },
      async remove(id) {
        await delay();
        refuse();
        db.parts = db.parts.filter((p) => p.id !== id);
        return null;
      },
    },
    attendance: {
      async list() {
        await delay();
        return clone(db.attendance);
      },
      async bySession(sessionId) {
        await delay();
        return clone(db.attendance.filter((a) => a.session_id === sessionId));
      },
      async create(input) {
        await delay();
        refuse();
        if (db.attendance.some((a) => a.session_id === input.session_id && a.player_id === input.player_id)) {
          throw new ApiError(409, 'conflict', 'duplicate key value violates unique constraint');
        }
        const row = { id: uuid('att'), academy_id: 'acad', note: '', created_at: new Date().toISOString(), ...input };
        db.attendance.push(row);
        return clone(row);
      },
      async update(id, patch) {
        await delay();
        refuse();
        const row = db.attendance.find((a) => a.id === id);
        if (!row) throw new ApiError(404, 'not_found', 'not found');
        Object.assign(row, patch);
        return clone(row);
      },
      async remove(id) {
        await delay();
        refuse();
        db.attendance = db.attendance.filter((a) => a.id !== id);
        return null;
      },
      async bulk(sessionId, records) {
        await delay();
        refuse();
        const saved = [];
        for (const record of records) {
          const existing = db.attendance.find((a) => a.session_id === sessionId && a.player_id === record.player_id);
          if (existing) {
            existing.status = record.status;
            saved.push({ ...existing });
          } else {
            const row = { id: uuid('att'), academy_id: 'acad', session_id: sessionId, note: '', created_at: new Date().toISOString(), ...record };
            db.attendance.push(row);
            saved.push({ ...row });
          }
        }
        return { saved: saved.length, records: saved };
      },
    },
    evaluations: {
      async list() {
        await delay();
        return clone(db.evaluations);
      },
      async byPlayer(playerId) {
        await delay();
        return clone(db.evaluations.filter((e) => e.player_id === playerId).sort((a, b) => (a.date < b.date ? 1 : -1)));
      },
      async byTeam(teamId) {
        await delay();
        return clone(db.evaluations.filter((e) => e.team_id === teamId));
      },
      async create(input) {
        await delay();
        refuse();
        const row = { id: uuid('eval'), academy_id: 'acad', created_at: new Date().toISOString(), ...input };
        db.evaluations.push(row);
        return clone(row);
      },
      async update(id, patch) {
        await delay();
        refuse();
        const row = db.evaluations.find((e) => e.id === id);
        if (!row) throw new ApiError(404, 'not_found', 'not found');
        Object.assign(row, patch);
        return clone(row);
      },
      async remove(id) {
        await delay();
        refuse();
        db.evaluations = db.evaluations.filter((e) => e.id !== id);
        return null;
      },
    },
    async dashboard() {
      await delay();
      const today = daysFromToday(0);
      const month = today.slice(0, 7);
      const criteria = ['shooting', 'dribbling', 'passing', 'defense', 'rebounding', 'fitness', 'decision_making', 'discipline'];
      const scored = db.evaluations.flatMap((row) => criteria.map((k) => row[k]).filter((v) => v != null));
      const statuses = db.attendance.map((row) => row.status);
      const completed = statuses.filter((s) => ['present', 'absent', 'late', 'excused'].includes(s)).length;
      const presentOrLate = statuses.filter((s) => s === 'present' || s === 'late').length;
      const pct = completed ? Math.round((1000 * presentOrLate) / completed) / 10 : null;
      const teamName = (id) => db.teams.find((t) => t.id === id)?.name || '';
      const courtName = (id) => db.courts.find((c) => c.id === id)?.name || null;
      const canSeeMoney = role === 'owner' || role === 'accountant';
      const upcomingGames = db.games
        .filter((g) => g.date >= today && g.status === 'scheduled')
        .sort((a, b) => a.date.localeCompare(b.date));
      return {
        teams: db.teams.length,
        active_players: db.players.filter((p) => p.active !== false).length,
        sessions_this_month: db.sessions.filter((s) => s.date >= `${month}-01`).length,
        upcoming_sessions: db.sessions
          .filter((s) => s.date >= today)
          .sort((a, b) => (a.date + a.start_at).localeCompare(b.date + b.start_at))
          .slice(0, 10)
          .map((s) => ({ id: s.id, date: s.date, start_at: s.start_at, title: s.title, team: teamName(s.team_id), kind: s.kind })),
        attendance_pct: pct,
        attendance_records: completed,
        evaluation_avg: scored.length ? Math.round((100 * scored.reduce((a, b) => a + b, 0)) / scored.length) / 100 : null,
        evaluated_players_this_month: new Set(db.evaluations.filter((e) => e.date >= `${month}-01`).map((e) => e.player_id)).size,
        pending_approvals: db.players.filter((p) => p.active === false).length,
        upcoming_matches: {
          count: upcomingGames.length,
          rows: upcomingGames.map((g) => ({
            id: g.id,
            team: teamName(g.team_id),
            opponent: g.opponent,
            date: g.date,
            status: g.status,
            court: g.court_id ? courtName(g.court_id) : null,
          })),
        },
        attendance_trend: [7, 6, 5, 4, 3, 2, 1, 0].map((back) => ({
          week: daysFromToday(-7 * back - 2),
          pct: back > 2 ? (back % 2 ? null : Math.max(0, Math.min(100, (pct ?? 70) - back * 3))) : pct,
        })),
        money: canSeeMoney ? { billed_piasters: 0, collected_piasters: 0, outstanding_piasters: 0 } : null,
        invoices: canSeeMoney ? 0 : null,
        overdue_invoices: canSeeMoney ? 0 : null,
        subscription: { plan: 'pro', price_piasters: 39900, launch_price_piasters: 27900, renews_on: daysFromToday(14) },
        role,
      };
    },
    __db: db,
  };
}
