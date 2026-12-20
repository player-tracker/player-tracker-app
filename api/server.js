// Player Tracker API: the documented JSON API in front of the Postgres database.
// The database (Supabase/Postgres with row level security) stays the single source of truth.
// This service never decides permissions: it forwards the caller's JWT and lets RLS answer.
// No dependencies: node:http and the built-in fetch (Node 18+).

const http = require('node:http');

const PORT = Number(process.env.PORT || 8000);
const SUPA_URL = process.env.SUPA_URL || 'https://kukavjgvyysjcukxdiit.supabase.co';
const SUPA_KEY = process.env.SUPA_KEY || 'sb_publishable_cRF9ZsrnCVN75rpfWcImaQ_oQP3KyfA';

// resource name in the public API -> table name in the database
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
  users: 'members',
  audit: 'audit_log',
};

const CORS = {
  'access-control-allow-origin': process.env.PT_WEB_ORIGIN || '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
  'access-control-allow-headers': 'authorization,content-type,apikey,prefer',
  'access-control-max-age': '86400',
};

function send(res, status, body, headers = {}) {
  const text = body === undefined || body === null ? '' : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS, ...headers });
  res.end(text);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

async function supa(path, { method = 'GET', token, body, headers = {} } = {}) {
  const h = { apikey: SUPA_KEY, 'content-type': 'application/json', ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  const r = await fetch(SUPA_URL + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  return { status: r.status, data };
}

function fail(res, status, error, message, details) {
  send(res, status, { error, message, ...(details ? { details } : {}) });
}

// map database/PostgREST errors to the API's documented error codes
function dbError(res, r) {
  const msg = typeof r.data === 'object' && r.data ? (r.data.message || '') : String(r.data || '');
  const known = ['plan_limit_teams', 'plan_limit_players', 'plan_limit_users', 'payment_exceeds_invoice',
    'invoice_academy_mismatch', 'session_conflict', 'not_authorized', 'academy_not_found', 'unknown_plan'];
  for (const k of known) if (msg.includes(k)) return fail(res, 400, k, msg);
  if (r.status === 401) return fail(res, 401, 'unauthorized', 'sign in required');
  if (r.status === 403 || msg.includes('row-level security') || msg.includes('permission denied'))
    return fail(res, 403, 'forbidden', 'not allowed for this user');
  if (r.status === 404) return fail(res, 404, 'not_found', 'not found');
  if (r.status === 409) return fail(res, 409, 'conflict', msg);
  return fail(res, r.status >= 400 ? r.status : 500, 'error', msg || 'request failed');
}

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

// ---------- module mount hook ----------
// Every file in ./routes that exports register(api) is loaded at startup. A builder adds a route
// by creating routes/<name>.js, never by editing this file.
const routes = [];
function addRoute(method, pattern, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:[A-Za-z0-9_]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '/?$');
  routes.push({ method, re, keys, handler });
}
const api = {
  get: (p, h) => addRoute('GET', p, h),
  post: (p, h) => addRoute('POST', p, h),
  patch: (p, h) => addRoute('PATCH', p, h),
  put: (p, h) => addRoute('PUT', p, h),
  delete: (p, h) => addRoute('DELETE', p, h),
  send, fail, supa, readBody, academyOf, bearer, TABLES,
};
function loadRoutes() {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.join(__dirname, 'routes');
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    try {
      const mod = require(path.join(dir, f));
      const register = typeof mod === 'function' ? mod : mod.register;
      if (typeof register === 'function') { register(api); console.log('mounted routes/' + f); }
    } catch (e) { console.error('route load failed', f, e.message); }
  }
}

async function matchRoute(req, res, method, pathname, token) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.re.exec(pathname);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    await r.handler({ req, res, params, token, url: new URL(req.url, 'http://x'), api });
    return true;
  }
  return false;
}

// ---------- auth ----------
async function register(req, res) {
  const b = await readBody(req);
  if (!b || !b.email || !b.password || !b.academy) return fail(res, 400, 'invalid_request', 'academy, email and password are required');
  if (String(b.password).length < 12) return fail(res, 400, 'weak_password', 'password must be at least 12 characters');
  const su = await supa('/auth/v1/signup', { method: 'POST', body: { email: b.email, password: b.password } });
  if (su.status >= 400) return dbError(res, su);
  const token = su.data.access_token;
  if (!token) return fail(res, 400, 'email_confirmation_required', 'confirm the email before signing in');
  const ac = await supa('/rest/v1/rpc/bootstrap_academy', { method: 'POST', token, body: { p_name: b.academy } });
  if (ac.status >= 400) return dbError(res, ac);
  send(res, 201, { token, academy_id: ac.data, email: b.email });
}

async function login(req, res) {
  const b = await readBody(req);
  if (!b || !b.email || !b.password) return fail(res, 400, 'invalid_request', 'email and password are required');
  const r = await supa('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: b.email, password: b.password } });
  if (r.status >= 400) return fail(res, 401, 'invalid_credentials', 'wrong email or password');
  send(res, 200, { token: r.data.access_token, refresh_token: r.data.refresh_token, expires_in: r.data.expires_in });
}

async function logout(req, res, token) {
  await supa('/auth/v1/logout', { method: 'POST', token });
  send(res, 204, null);
}

async function me(req, res, token) {
  const u = await supa('/auth/v1/user', { token });
  if (u.status >= 400) return fail(res, 401, 'unauthorized', 'sign in required');
  const m = await supa('/rest/v1/members?select=academy_id,role,display_name&user_id=eq.' + u.data.id, { token });
  if (m.status >= 400) return dbError(res, m);
  if (!m.data.length) return send(res, 200, { user_id: u.data.id, email: u.data.email, role: null, academy: null });
  const academyId = m.data[0].academy_id;
  const a = await supa(`/rest/v1/academies?select=id,name,plan,status,data_region,created_at&id=eq.${academyId}`, { token });
  send(res, 200, {
    user_id: u.data.id, email: u.data.email, role: m.data[0].role,
    display_name: m.data[0].display_name,
    academy: a.status < 400 ? (a.data[0] || null) : null,
    plan: a.status < 400 && a.data[0] ? a.data[0].plan : null,
  });
}

// ---------- generic resource handlers ----------
function filters(query, allowed) {
  const out = [];
  for (const [k, v] of query.entries()) {
    if (k === 'select' || k === 'order' || k === 'limit' || k === 'offset') continue;
    if (!allowed.includes(k)) continue;
    out.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  }
  return out;
}

async function academyOf(token) {
  const m = await supa('/rest/v1/members?select=academy_id,role&limit=1', { token });
  if (m.status >= 400 || !m.data.length) return null;
  return m.data[0].academy_id;
}

async function listOrCreate(req, res, token, resource, url) {
  const table = TABLES[resource];
  if (!table) return fail(res, 404, 'not_found', 'unknown resource');
  if (req.method === 'GET') {
    const qs = url.search || '?select=*';
    const r = await supa(`/rest/v1/${table}${qs}`, { token });
    if (r.status >= 400) return dbError(res, r);
    return send(res, 200, r.data);
  }
  const b = await readBody(req);
  if (!b) return fail(res, 400, 'invalid_request', 'body must be JSON');
  // the caller's academy comes from their membership, never from the request body
  if (!b.academy_id) {
    const aid = await academyOf(token);
    if (!aid) return fail(res, 403, 'forbidden', 'no academy membership');
    b.academy_id = aid;
  }
  const r = await supa(`/rest/v1/${table}`, { method: 'POST', token, body: b, headers: { Prefer: 'return=representation' } });
  if (r.status >= 400) return dbError(res, r);
  send(res, 201, r.data[0]);
}

async function item(req, res, token, resource, id, url) {
  const table = TABLES[resource];
  if (!table) return fail(res, 404, 'not_found', 'unknown resource');
  if (req.method === 'GET') {
    const r = await supa(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}&select=*`, { token });
    if (r.status >= 400) return dbError(res, r);
    if (!r.data.length) return fail(res, 404, 'not_found', 'not found');
    return send(res, 200, r.data[0]);
  }
  if (req.method === 'PATCH' || req.method === 'PUT') {
    const b = await readBody(req);
    const r = await supa(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH', token, body: b, headers: { Prefer: 'return=representation' },
    });
    if (r.status >= 400) return dbError(res, r);
    if (!r.data.length) return fail(res, 404, 'not_found', 'not found');
    return send(res, 200, r.data[0]);
  }
  if (req.method === 'DELETE') {
    const r = await supa(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', token });
    if (r.status >= 400) return dbError(res, r);
    return send(res, 204, null);
  }
  fail(res, 405, 'method_not_allowed', req.method);
}

// ---------- built-in composite endpoints ----------
async function dashboard(req, res, token) {
  const aid = await academyOf(token);
  if (!aid) return fail(res, 403, 'forbidden', 'no academy membership');
  const month = new Date().toISOString().slice(0, 7);
  const today = new Date().toISOString().slice(0, 10);
  const q = async (path) => { const r = await supa(path, { token }); return r.status < 400 ? r.data : []; };
  const [teams, players, sessions, upcoming, att, evals, invoices, balances] = await Promise.all([
    q(`/rest/v1/teams?select=id&academy_id=eq.${aid}`),
    q(`/rest/v1/players?select=id&academy_id=eq.${aid}&active=eq.true`),
    q(`/rest/v1/sessions?select=id&academy_id=eq.${aid}&date=gte.${month}-01`),
    q(`/rest/v1/sessions?select=id,date,start_at,title&academy_id=eq.${aid}&date=gte.${today}&order=date.asc&limit=10`),
    q(`/rest/v1/attendance?select=status&academy_id=eq.${aid}`),
    q(`/rest/v1/evaluations?select=shooting,dribbling,passing,defense,fitness&academy_id=eq.${aid}`),
    q(`/rest/v1/invoices?select=id&academy_id=eq.${aid}`),
    q(`/rest/v1/invoice_balances?select=balance_piasters&academy_id=eq.${aid}`),
  ]);
  const present = att.filter((a) => a.status === 'present' || a.status === 'late').length;
  const total = att.filter((a) => ['present', 'absent', 'late', 'excused'].includes(a.status)).length;
  const scores = [];
  for (const e of evals) for (const k of ['shooting', 'dribbling', 'passing', 'defense', 'fitness']) if (e[k] != null) scores.push(e[k]);
  const overdue = (balances || []).filter((b) => (b.balance_piasters || 0) > 0).length;
  const me = await supa('/rest/v1/members?select=role&limit=1', { token });
  const role = me.status < 400 && me.data.length ? me.data[0].role : null;
  send(res, 200, {
    teams: teams.length,
    active_players: players.length,
    sessions_this_month: sessions.length,
    upcoming_sessions: upcoming,
    attendance_pct: total ? Math.round((1000 * present) / total) / 10 : null,
    evaluation_avg: scores.length ? Math.round((100 * scores.reduce((a, b) => a + b, 0)) / scores.length) / 100 : null,
    invoices: invoices.length,
    overdue_invoices: role === 'owner' || role === 'accountant' ? overdue : null,
    role,
  });
}

async function attendanceBulk(req, res, token) {
  const b = await readBody(req);
  if (!b || !b.session_id || !Array.isArray(b.records)) return fail(res, 400, 'invalid_request', 'session_id and records[] are required');
  const aid = await academyOf(token);
  if (!aid) return fail(res, 403, 'forbidden', 'no academy membership');
  const rows = b.records.map((r) => ({ academy_id: aid, session_id: b.session_id, player_id: r.player_id, status: r.status, note: r.note || '' }));
  const r = await supa('/rest/v1/attendance?on_conflict=session_id,player_id', {
    method: 'POST', token, body: rows,
    headers: { Prefer: 'return=representation,resolution=merge-duplicates' },
  });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, { saved: r.data.length, records: r.data });
}

async function exportAcademy(req, res, token) {
  const b = await readBody(req);
  const aid = (b && b.academy_id) || (await academyOf(token));
  if (!aid) return fail(res, 403, 'forbidden', 'no academy membership');
  const r = await supa('/rest/v1/rpc/export_academy', { method: 'POST', token, body: { aid } });
  if (r.status >= 400) return dbError(res, r);
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="player-tracker-export-${new Date().toISOString().slice(0,10)}.json"` });
  res.end(JSON.stringify(r.data));
}

async function invite(req, res, token) {
  const b = await readBody(req);
  if (!b || !b.email || !b.role) return fail(res, 400, 'invalid_request', 'email and role are required');
  const r = await supa('/rest/v1/rpc/create_invite', { method: 'POST', token, body: { p_email: b.email, p_role: b.role, p_team_ids: b.team_ids || [] } });
  if (r.status >= 400) return dbError(res, r);
  send(res, 201, { invite_id: r.data.invite_id, token: r.data.token, expires_in_days: r.data.expires_in_days, accept_path: '/invite?token=' + r.data.token });
}

async function inviteAccept(req, res, token) {
  const b = await readBody(req);
  if (!b || !b.token) return fail(res, 400, 'invalid_request', 'token is required');
  const r = await supa('/rest/v1/rpc/accept_invite', { method: 'POST', token, body: { p_token: b.token } });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, r.data);
}

// ---------- router ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
  const token = bearer(req);
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, service: 'player-tracker-api' });
    if (url.pathname === '/api/register' && req.method === 'POST') return register(req, res);
    if (url.pathname === '/api/login' && req.method === 'POST') return login(req, res);
    if (url.pathname === '/api/logout' && req.method === 'POST') return logout(req, res, token);
    if (url.pathname === '/api/me' && req.method === 'GET') return me(req, res, token);
    if (url.pathname === '/api/plans' && req.method === 'GET') {
      const r = await supa('/rest/v1/plans?select=*', { token });
      if (r.status >= 400) return dbError(res, r);
      return send(res, 200, r.data);
    }
    if (!token) return fail(res, 401, 'unauthorized', 'sign in required');

    if (url.pathname === '/api/dashboard' && req.method === 'GET') return dashboard(req, res, token);
    if (url.pathname === '/api/attendance/bulk' && req.method === 'POST') return attendanceBulk(req, res, token);
    if (url.pathname === '/api/export' && req.method === 'POST') return exportAcademy(req, res, token);
    if (url.pathname === '/api/invite' && req.method === 'POST') return invite(req, res, token);
    if (url.pathname === '/api/invite/accept' && req.method === 'POST') return inviteAccept(req, res, token);
    if (await matchRoute(req, res, req.method, url.pathname, token)) return;

    if (parts[0] === 'api' && parts[1]) {
      const resource = parts[1];
      if (parts.length === 2) return listOrCreate(req, res, token, resource, url);
      if (parts.length === 3) return item(req, res, token, resource, parts[2], url);
    }
    fail(res, 404, 'not_found', 'unknown route');
  } catch (e) {
    fail(res, 500, 'server_error', e.message);
  }
});

server.listen(PORT, () => { loadRoutes(); console.log(`player-tracker-api listening on ${PORT}`); });
