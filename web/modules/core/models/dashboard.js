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
  upcoming_sessions: [{ id: 'uuid', date: 'YYYY-MM-DD', start_at: 'HH:MM:SS', title: 'string' }],
  attendance_pct: 'number|null',
  evaluation_avg: 'number|null',
  invoices: 'number|null',
  overdue_invoices: 'number|null',
  role: 'owner|coach|accountant|parent|null',
};

function count(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function maybeNumber(value) {
  return value === null || value === undefined || value === '' ? null : Number(value);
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
    upcoming_sessions: (Array.isArray(data.upcoming_sessions) ? data.upcoming_sessions : []).map((session) => ({
      id: session.id,
      date: session.date,
      start_at: session.start_at || null,
      title: session.title || '',
    })),
    attendance_pct: maybeNumber(data.attendance_pct),
    evaluation_avg: maybeNumber(data.evaluation_avg),
    invoices: maybeNumber(data.invoices),
    overdue_invoices: maybeNumber(data.overdue_invoices),
    role: data.role || null,
  };
}

export async function loadDashboard(api) {
  return normalizeDashboard(await api.dashboard());
}
