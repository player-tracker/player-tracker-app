// The direct data path.
//
// The API service in front of the database is a thin proxy: it forwards the caller's JWT to Supabase
// and lets row level security answer. Nothing in it decides permissions. That means the browser can
// ask the same database the same questions, and it should: the free API instance sleeps after
// fifteen minutes, and a coach opening the app must never wait for it to wake.
//
// So the endpoints the app cannot live without are answered here, from Supabase, with the same JSON
// shapes the service returns. Everything else - billing, PDF export, invites, the schedule engine's
// verbs - still goes to the service, which is the only place those can run.
//
// The key below is the project's publishable key. It is not a secret: it names the project, and row
// level security is what decides what a signed-in person may read or write.

export const SUPA_URL = 'https://kukavjgvyysjcukxdiit.supabase.co';
const SUPA_KEY = 'sb_publishable_cRF9ZsrnCVN75rpfWcImaQ_oQP3KyfA';

// resource name in the public API -> table name in the database (mirrors api/server.js)
const TABLES = {
  teams: 'teams',
  players: 'players',
  courts: 'courts',
  trainings: 'sessions',
  attendance: 'attendance',
  session_parts: 'session_parts',
  evaluations: 'evaluations',
  matches: 'games',
  match_stats: 'game_stats',
  invoices: 'invoices',
  payments: 'payments',
  coach_attendance: 'coach_attendance',
  player_guardians: 'player_guardians',
  users: 'members',
  audit: 'audit_log',
  expenses: 'expenses',
  salary_payments: 'salary_payments',
  branches: 'branches',
  mova_schedules: 'mova_schedules',
  holidays: 'mova_holidays',
};

// Reads are cached for a few seconds and any write clears the cache. A coach moving between the
// dashboard and a screen and back should not pay for the same six queries twice; a coach who just
// saved something must see it immediately, which is why every write empties this.
const READ_TTL_MS = 20000;
const readCache = new Map();

function cacheGet(key) {
  const hit = readCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > READ_TTL_MS) {
    readCache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  if (readCache.size > 120) readCache.clear();
  readCache.set(key, { at: Date.now(), value });
}

function cacheClear() {
  readCache.clear();
}

function json(data, status = 200) {
  if (status === 204) return new Response(null, { status: 204 });
  return new Response(JSON.stringify(data === undefined ? null : data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function headersWith(token) {
  const h = { apikey: SUPA_KEY, 'content-type': 'application/json' };
  if (token) h.authorization = 'Bearer ' + token;
  return h;
}

/**
 * Answer one /api/... request from Supabase, or return null to let it go to the service.
 * @param {string} input request URL
 * @param {object} init fetch init
 * @param {{token: () => string|null}} ctx
 */
export async function directFetch(input, init, ctx) {
  const raw = typeof input === 'string' ? input : (input && input.url) || '';
  let url;
  try {
    url = new URL(raw, location.origin);
  } catch (err) {
    return null;
  }
  if (!url.pathname.startsWith('/api/')) return null;

  const rest = url.pathname.slice(5); // after '/api/'
  const method = String((init && init.method) || 'GET').toUpperCase();
  const token = ctx.token();
  const H = headersWith(token);
  const call = async (path, options = {}) => {
    const res = await fetch(SUPA_URL + path, {
      method: options.method || 'GET',
      headers: { ...H, ...(options.headers || {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    let data = null;
    if (res.status !== 204) {
      const text = await res.text();
      try {
        data = text ? JSON.parse(text) : null;
      } catch (err) {
        data = text;
      }
    }
    return { status: res.status, data };
  };

  // ---- sign in ------------------------------------------------------------------------------
  // GoTrue's password grant, the same call the service made. The token it returns is the same JWT
  // every later request carries.
  if (rest === 'login' && method === 'POST') {
    let body = {};
    try {
      body = JSON.parse((init && init.body) || '{}');
    } catch (err) {
      return json({ error: 'invalid_request', message: 'body must be JSON' }, 400);
    }
    const r = await call('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: body.email, password: body.password },
    });
    if (r.status >= 400) return json({ error: 'invalid_credentials', message: 'wrong email or password' }, 401);
    return json({ token: r.data.access_token, refresh_token: r.data.refresh_token, expires_in: r.data.expires_in });
  }

  if (rest === 'logout' && method === 'POST') {
    if (token) await call('/auth/v1/logout', { method: 'POST' });
    return json(null, 204);
  }

  // ---- who is signed in ---------------------------------------------------------------------
  if (rest === 'me' && method === 'GET') {
    if (!token) return json({ error: 'unauthorized', message: 'sign in required' }, 401);
    // Row level security already limits members to the caller, so the membership can be read at the
    // same time as the user: two round trips instead of three, and the phone sees the app sooner.
    const [who, members] = await Promise.all([
      call('/auth/v1/user'),
      call('/rest/v1/members?select=academy_id,role,display_name,theme&limit=1'),
    ]);
    if (who.status >= 400) return json({ error: 'unauthorized', message: 'sign in required' }, 401);
    const rows = Array.isArray(members.data) ? members.data : [];
    if (!rows.length) return json({ user_id: who.data.id, email: who.data.email, role: null, academy: null });
    const m = rows[0];
    cachedAcademy = m.academy_id; // the dashboard and every write below reuse it instead of asking again
    const ac = await call('/rest/v1/academies?select=id,name,plan,status,data_region,created_at&id=eq.' + m.academy_id);
    const academy = Array.isArray(ac.data) ? ac.data[0] || null : null;
    return json({
      user_id: who.data.id,
      email: who.data.email,
      role: m.role,
      display_name: m.display_name,
      theme: m.theme || 'light',
      academy,
      plan: academy ? academy.plan : null,
    });
  }

  if (!token) return null; // everything below needs a session

  if (rest === 'plans' && method === 'GET') {
    const r = await call('/rest/v1/plans?select=*');
    return r.status >= 400 ? json({ error: 'db_error' }, r.status) : json(r.data);
  }

  // ---- the home screen ----------------------------------------------------------------------
  if (rest === 'dashboard' && method === 'GET') {
    const key = 'dashboard:' + (token || '');
    const hit = cacheGet(key);
    if (hit) return json(hit);
    const aid = await academyId(call);
    if (!aid) return json({ error: 'forbidden', message: 'no academy membership' }, 403);
    const out = await dashboard(call, aid);
    cacheSet(key, out);
    return json(out);
  }

  // ---- attendance, saved in one write -------------------------------------------------------
  if (rest === 'attendance/bulk' && method === 'POST') {
    const aid = await academyId(call);
    if (!aid) return json({ error: 'forbidden', message: 'no academy membership' }, 403);
    let body = {};
    try {
      body = JSON.parse((init && init.body) || '{}');
    } catch (err) {
      return json({ error: 'invalid_request' }, 400);
    }
    if (!body.session_id || !Array.isArray(body.records)) return json({ error: 'invalid_request', message: 'session_id and records[] are required' }, 400);
    const rows = body.records.map((r) => ({ academy_id: aid, session_id: body.session_id, player_id: r.player_id, status: r.status, note: r.note || '' }));
    const r = await call('/rest/v1/attendance?on_conflict=session_id,player_id', {
      method: 'POST',
      body: rows,
      headers: { Prefer: 'return=representation,resolution=merge-duplicates' },
    });
    if (r.status >= 400) return json({ error: 'db_error', message: 'could not save attendance' }, r.status);
    return json({ saved: Array.isArray(r.data) ? r.data.length : 0, records: r.data });
  }

  // ---- the academy's own name and the person's theme ---------------------------------------
  if (rest === 'theme' && method === 'PATCH') {
    let body = {};
    try {
      body = JSON.parse((init && init.body) || '{}');
    } catch (err) {
      return json({ error: 'invalid_request' }, 400);
    }
    const who = await call('/auth/v1/user');
    if (who.status >= 400) return json({ error: 'unauthorized' }, 401);
    const r = await call('/rest/v1/members?user_id=eq.' + who.data.id, { method: 'PATCH', body: { theme: body.theme }, headers: { Prefer: 'return=representation' } });
    if (r.status >= 400) return json({ error: 'db_error' }, r.status);
    return json({ theme: body.theme });
  }

  if (rest === 'academy' && method === 'PATCH') {
    let body = {};
    try {
      body = JSON.parse((init && init.body) || '{}');
    } catch (err) {
      return json({ error: 'invalid_request' }, 400);
    }
    const aid = await academyId(call);
    if (!aid) return json({ error: 'forbidden' }, 403);
    const r = await call('/rest/v1/academies?id=eq.' + aid, { method: 'PATCH', body: { name: body.name }, headers: { Prefer: 'return=representation' } });
    if (r.status >= 400) return json({ error: 'db_error' }, r.status);
    return json(Array.isArray(r.data) ? r.data[0] : null);
  }

  if (rest === 'players/height-status' && method === 'GET') {
    const r = await call('/rest/v1/rpc/player_height_status', { method: 'POST', body: {} });
    if (r.status >= 400) return json({ error: 'db_error' }, r.status);
    return json(r.data);
  }

  if (rest === 'player_measurements' && method === 'GET') {
    const key = 'measurements:' + (url.search || '') + ':' + (token || '');
    const hit = cacheGet(key);
    if (hit) return json(hit);
    const r = await call('/rest/v1/player_measurements' + (url.search || '?select=*'));
    if (r.status >= 400) return json({ error: 'db_error' }, r.status);
    cacheSet(key, r.data);
    return json(r.data);
  }

  // ---- every plain table --------------------------------------------------------------------
  if (method !== 'GET') cacheClear();

  // Only a UUID is a row id: other subpaths (/api/players/height-status) belong to the service.
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const parts = rest.split('/');
  const resource = parts[0];
  const id = parts.length > 1 && UUID.test(parts[1]) ? parts[1] : null;
  if (parts.length > 1 && !id) return null;
  const table = TABLES[resource];
  if (!table) return null;
  const qs = url.search || '?select=*';

  if (method === 'GET' && !id) {
    const key = 'list:' + table + qs + ':' + (token || '');
    const hit = cacheGet(key);
    if (hit) return json(hit);
    const r = await call('/rest/v1/' + table + qs);
    if (r.status >= 400) return json({ error: 'db_error' }, r.status);
    cacheSet(key, r.data);
    return json(r.data);
  }
  if (method === 'GET' && id) {
    const r = await call('/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id) + '&select=*');
    if (r.status >= 400) return json({ error: 'db_error' }, r.status);
    return Array.isArray(r.data) && r.data.length ? json(r.data[0]) : json({ error: 'not_found' }, 404);
  }
  if (method === 'POST' && !id) {
    let body = null;
    try {
      body = JSON.parse((init && init.body) || 'null');
    } catch (err) {
      return json({ error: 'invalid_request' }, 400);
    }
    if (!body) return json({ error: 'invalid_request', message: 'body must be JSON' }, 400);
    // the caller's academy comes from their membership, never from the request body
    if (!body.academy_id) {
      const aid = await academyId(call);
      if (!aid) return json({ error: 'forbidden', message: 'no academy membership' }, 403);
      body.academy_id = aid;
    }
    const r = await call('/rest/v1/' + table, { method: 'POST', body, headers: { Prefer: 'return=representation' } });
    if (r.status >= 400) return json({ error: 'db_error', message: 'could not save' }, r.status);
    return json(Array.isArray(r.data) ? r.data[0] : r.data, 201);
  }
  if ((method === 'PATCH' || method === 'PUT') && id) {
    let body = null;
    try {
      body = JSON.parse((init && init.body) || 'null');
    } catch (err) {
      return json({ error: 'invalid_request' }, 400);
    }
    const r = await call('/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body, headers: { Prefer: 'return=representation' } });
    if (r.status >= 400) return json({ error: 'db_error' }, r.status);
    return Array.isArray(r.data) && r.data.length ? json(r.data[0]) : json({ error: 'not_found' }, 404);
  }
  if (method === 'DELETE' && id) {
    const r = await call('/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=representation' } });
    if (r.status >= 400) return json({ error: 'db_error' }, r.status);
    return Array.isArray(r.data) && r.data.length ? json(null, 204) : json({ error: 'not_found' }, 404);
  }
  return null;
}

let cachedAcademy = null;

async function academyId(call) {
  if (cachedAcademy) return cachedAcademy;
  const r = await call('/rest/v1/members?select=academy_id,role&limit=1');
  if (r.status >= 400 || !Array.isArray(r.data) || !r.data.length) return null;
  cachedAcademy = r.data[0].academy_id;
  return cachedAcademy;
}

// The home screen's numbers, computed from the same rows the service read. Kept deliberately equal
// to api/server.js: a dashboard that disagrees with the screens it summarises is worse than none.
async function dashboard(call, aid) {
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const cairo = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'medium' }).format(now);
  const [today, nowTime] = cairo.split(' ');
  const ended = (s) => s.date < today || (s.date === today && (s.end_at || s.start_at) != null && (s.end_at || s.start_at) <= nowTime);
  const bySessionTime = (a, b) => `${a.date} ${a.start_at || ''}`.localeCompare(`${b.date} ${b.start_at || ''}`);
  const q = async (path) => {
    const r = await call(path);
    return r.status < 400 && Array.isArray(r.data) ? r.data : [];
  };

  const [academy, plans, teams, players, sessions, att, evals, invoices, payments, balances, games, recentSessions, me] = await Promise.all([
    q(`/rest/v1/academies?select=id,plan,status,data_region,trial_ends_at&id=eq.${aid}`),
    q('/rest/v1/plans?select=code,price_piasters,launch_price_piasters'),
    q(`/rest/v1/teams?select=id,name&academy_id=eq.${aid}`),
    q(`/rest/v1/players?select=id,team_id,active&academy_id=eq.${aid}`),
    q(`/rest/v1/sessions?select=id,date,start_at,end_at,title,team_id,kind&academy_id=eq.${aid}&date=gte.${month}-01`),
    q(`/rest/v1/attendance?select=session_id,status&academy_id=eq.${aid}`),
    q(`/rest/v1/evaluations?select=player_id,date,shooting,dribbling,passing,defense,rebounding,fitness,decision_making,discipline&academy_id=eq.${aid}&date=gte.${month}-01`),
    q(`/rest/v1/invoices?select=id,amount_piasters,month&academy_id=eq.${aid}`),
    q(`/rest/v1/payments?select=amount_piasters,date&academy_id=eq.${aid}`),
    q(`/rest/v1/invoice_balances?select=balance_piasters&academy_id=eq.${aid}`),
    q(`/rest/v1/games?select=id,team_id,date,opponent,status&academy_id=eq.${aid}&date=gte.${today}&status=eq.scheduled&order=date.asc&limit=5`),
    q(`/rest/v1/sessions?select=id,date&academy_id=eq.${aid}&date=gte.${new Date(Date.now() - 56 * 864e5).toISOString().slice(0, 10)}`),
    q('/rest/v1/members?select=role&limit=1'),
  ]);

  const a = academy[0] || {};
  const plan = plans.find((p) => p.code === a.plan) || {};
  const teamName = Object.fromEntries(teams.map((t) => [t.id, t.name]));

  const sessionDate = Object.fromEntries(recentSessions.map((s) => [s.id, s.date]));
  const weekPct = new Map();
  for (const r of att) {
    const d = sessionDate[r.session_id];
    if (!d) continue;
    const day = new Date(d + 'T00:00:00Z');
    const dow = (day.getUTCDay() + 6) % 7;
    const key = new Date(day.getTime() - dow * 864e5).toISOString().slice(0, 10);
    const w = weekPct.get(key) || { p: 0, t: 0 };
    if (r.status === 'present' || r.status === 'late') w.p += 1;
    if (['present', 'absent', 'late', 'excused'].includes(r.status)) w.t += 1;
    weekPct.set(key, w);
  }
  const thisMonday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  thisMonday.setUTCDate(thisMonday.getUTCDate() - ((thisMonday.getUTCDay() + 6) % 7));
  const trend = [];
  for (let i = 7; i >= 0; i -= 1) {
    const week = new Date(thisMonday.getTime() - i * 7 * 864e5).toISOString().slice(0, 10);
    const w = weekPct.get(week);
    trend.push({ week, pct: w && w.t ? Math.round((1000 * w.p) / w.t) / 10 : null });
  }

  const billed = invoices.filter((i) => i.month === month).reduce((s, i) => s + Number(i.amount_piasters || 0), 0);
  const collected = payments.filter((p) => (p.date || '').slice(0, 7) === month).reduce((s, p) => s + Number(p.amount_piasters || 0), 0);
  const outstanding = balances.reduce((s, b) => s + Number(b.balance_piasters || 0), 0);

  const monthSessionIds = new Set(sessions.filter((s) => String(s.date).slice(0, 7) === month).map((s) => s.id));
  const monthAtt = att.filter((r) => monthSessionIds.has(r.session_id));
  const present = monthAtt.filter((r) => r.status === 'present' || r.status === 'late').length;
  const total = monthAtt.filter((r) => ['present', 'absent', 'late', 'excused'].includes(r.status)).length;

  const scoreKeys = ['shooting', 'dribbling', 'passing', 'defense', 'rebounding', 'fitness', 'decision_making', 'discipline'];
  const scores = [];
  for (const e of evals) for (const k of scoreKeys) if (e[k] != null) scores.push(e[k]);
  const evalAvg = scores.length ? Math.round((100 * scores.reduce((x, y) => x + y, 0)) / scores.length) / 100 : null;

  const role = me.length ? me[0].role : null;
  const moneyVisible = role === 'owner' || role === 'accountant';
  const activePlayers = players.filter((p) => p.active);

  const sessionRow = (s) => ({ id: s.id, date: s.date, start_at: s.start_at, title: s.title, team: teamName[s.team_id] || null, kind: s.kind });
  const recorded = new Set(att.map((r) => r.session_id));

  return {
    teams: teams.length,
    active_players: activePlayers.length,
    sessions_this_month: sessions.length,
    upcoming_sessions: sessions.filter((s) => !ended(s)).sort(bySessionTime).slice(0, 10).map(sessionRow),
    pending_attendance: sessions.filter((s) => ended(s) && !recorded.has(s.id)).sort((x, y) => bySessionTime(y, x)).slice(0, 5).map(sessionRow),
    attendance_pct: total ? Math.round((1000 * present) / total) / 10 : null,
    attendance_records: total,
    evaluation_avg: evalAvg,
    evaluated_players_this_month: new Set(evals.map((e) => e.player_id)).size,
    pending_approvals: players.filter((p) => !p.active).length,
    upcoming_matches: {
      count: games.length,
      rows: games.map((g) => ({ id: g.id, team: teamName[g.team_id] || null, opponent: g.opponent, date: g.date, status: g.status, court: null })),
    },
    attendance_trend: trend,
    money: moneyVisible ? { billed_piasters: billed, collected_piasters: collected, outstanding_piasters: outstanding } : null,
    invoices: invoices.length,
    overdue_invoices: moneyVisible ? balances.filter((b) => Number(b.balance_piasters) > 0).length : null,
    subscription: { plan: a.plan || 'free', price_piasters: plan.price_piasters ?? 0, launch_price_piasters: plan.launch_price_piasters ?? null, renews_on: a.trial_ends_at || null },
    role,
  };
}
