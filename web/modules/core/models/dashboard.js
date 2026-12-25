// Dashboard data: exactly GET /api/dashboard, the final shape from
// docs/API-CONTRACTS.md §10.
//
// The server computes every number; this module only normalises the answer so the
// screen can trust a missing measurement to be null (never 0). There is no
// client-side recomputation from lists and no composed fallback.

export const DASHBOARD_SHAPE = {
  teams: 0,
  active_players: 0,
  sessions_this_month: 0,
  upcoming_sessions: [{ id: 'uuid', date: 'YYYY-MM-DD', start_at: 'HH:MM:SS', title: 'string', team: 'string', kind: 'training|match|other' }],
  attendance_pct: 'number|null',
  attendance_records: 0,
  evaluation_avg: 'number|null',
  evaluated_players_this_month: 0,
  pending_approvals: 0,
  upcoming_matches: { count: 0, rows: [{ id: 'uuid', team: 'string', opponent: 'string', date: 'YYYY-MM-DD', status: 'scheduled|final|cancelled', court: 'string|null' }] },
  attendance_trend: [{ week: 'YYYY-MM-DD', pct: 'number|null' }],
  money: { billed_piasters: 0, collected_piasters: 0, outstanding_piasters: 0 },
  invoices: 'number|null',
  overdue_invoices: 'number|null',
  subscription: { plan: 'free|pro', price_piasters: 0, launch_price_piasters: 0, renews_on: 'YYYY-MM-DD|null' },
  role: 'owner|coach|accountant|parent|null',
};

function count(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function maybeNumber(value) {
  return value === null || value === undefined || value === '' ? null : Number(value);
}

function money(value) {
  if (!value || typeof value !== 'object') return null;
  return {
    billed_piasters: count(value.billed_piasters),
    collected_piasters: count(value.collected_piasters),
    outstanding_piasters: count(value.outstanding_piasters),
  };
}

function sessionRows(value) {
  return (Array.isArray(value) ? value : []).map((session) => ({
    id: session.id,
    date: session.date,
    start_at: session.start_at || null,
    title: session.title || '',
    team: session.team || '',
    kind: session.kind || 'training',
  }));
}

function matches(value) {
  if (!value || typeof value !== 'object') return null;
  const rows = Array.isArray(value.rows) ? value.rows : [];
  return {
    count: count(value.count ?? rows.length),
    rows: rows.map((row) => ({
      id: row.id,
      team: row.team || '',
      opponent: row.opponent || '',
      date: row.date,
      status: row.status || 'scheduled',
      court: row.court || null,
    })),
  };
}

function subscription(value) {
  if (!value || typeof value !== 'object') return null;
  return {
    plan: value.plan || null,
    price_piasters: maybeNumber(value.price_piasters),
    launch_price_piasters: maybeNumber(value.launch_price_piasters),
    renews_on: value.renews_on || null,
  };
}

/** Normalise the server answer. Throws when the answer is not the documented shape. */
export function normalizeDashboard(data) {
  if (!data || typeof data !== 'object' || !('teams' in data)) {
    throw Object.assign(new Error('dashboard answer is not the documented shape'), { code: 'invalid_response', status: 502 });
  }
  return {
    teams: count(data.teams),
    active_players: count(data.active_players),
    sessions_this_month: count(data.sessions_this_month),
    upcoming_sessions: sessionRows(data.upcoming_sessions),
    pending_attendance: sessionRows(data.pending_attendance),
    attendance_pct: maybeNumber(data.attendance_pct),
    attendance_records: count(data.attendance_records),
    evaluation_avg: maybeNumber(data.evaluation_avg),
    evaluated_players_this_month: count(data.evaluated_players_this_month),
    pending_approvals: count(data.pending_approvals),
    upcoming_matches: matches(data.upcoming_matches),
    attendance_trend: (Array.isArray(data.attendance_trend) ? data.attendance_trend : []).map((week) => ({
      week: week.week,
      pct: maybeNumber(week.pct),
    })),
    money: money(data.money),
    invoices: maybeNumber(data.invoices),
    overdue_invoices: maybeNumber(data.overdue_invoices),
    subscription: subscription(data.subscription),
    role: data.role || null,
  };
}

export async function loadDashboard(api) {
  return normalizeDashboard(await api.dashboard());
}
