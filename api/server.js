// Player Tracker API: the documented JSON API in front of the Postgres database.
// The database (Supabase/Postgres with row level security) stays the single source of truth.
// This service never decides permissions: it forwards the caller's JWT and lets RLS answer.
// No dependencies: node:http and the built-in fetch (Node 18+).

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT || 8000);
// Serve the app from this process when PT_WEB_DIR points at web/. One origin means no CORS in the
// browser, one deploy target, and the app and the API can never drift apart by hostname.
const WEB_DIR = process.env.PT_WEB_DIR ? path.resolve(process.env.PT_WEB_DIR) : '';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  // the install manifest: without this type a browser refuses to read it
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

// Static files: cacheable, but never trusted blindly.
//
// The Android app is a WebView (LOAD_DEFAULT), so the browser cache is the only thing that can open
// the app without waiting for the server. A free Render instance sleeps after fifteen minutes and
// takes about a minute to wake; with the old 'no-cache' header the WebView re-downloaded the whole
// shell on every launch and a cold launch took twenty seconds. These headers let the device show the
// copy it already has immediately and revalidate in the background, so the next launch is instant and
// a new build still arrives one launch later. API answers keep 'no-store' (see CORS below): a stale
// attendance list or invoice balance would be worse than a wait.
const STATIC_CACHE = 'public, max-age=0, stale-while-revalidate=604800, stale-if-error=604800';

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/app.html';
  const full = path.resolve(WEB_DIR, '.' + rel);
  if (!full.startsWith(WEB_DIR)) { res.writeHead(403, CORS); return res.end('forbidden'); }
  fs.stat(full, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(404, { ...CORS, 'content-type': 'text/plain; charset=utf-8' });
      return res.end('not found');
    }
    const etag = '"' + stat.size.toString(16) + '-' + Math.floor(stat.mtimeMs).toString(16) + '"';
    const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
    const headers = { ...CORS, 'content-type': type, 'cache-control': STATIC_CACHE, etag };
    // the revalidation the cache does in the background: 304 costs no body
    if ((req.headers['if-none-match'] || '') === etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    fs.readFile(full, (err, buf) => {
      if (err) { res.writeHead(404, { ...CORS, 'content-type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
      res.writeHead(200, headers);
      res.end(buf);
    });
  });
}

const STARTED_AT = new Date().toISOString();
let COMMIT = process.env.PT_COMMIT || null;
try { COMMIT = require('node:child_process').execSync('git rev-parse --short HEAD', { cwd: __dirname }).toString().trim(); } catch (e) { /* not a git checkout */ }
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
  player_guardians: 'player_guardians',
  users: 'members',
  audit: 'audit_log',
  expenses: 'expenses',
  salary_payments: 'salary_payments',
  branches: 'branches',
  mova_schedules: 'mova_schedules',
  holidays: 'mova_holidays',
};

// A CSP that is true for this app: everything is served from one origin, the browser talks to that
// origin and nothing else, and there are no inline scripts. Inline styles are allowed because module
// screens set style attributes. frame-ancestors none: nothing may embed it.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const CORS = {
  'access-control-allow-origin': process.env.PT_WEB_ORIGIN || '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
  'access-control-allow-headers': 'authorization,content-type,apikey,prefer',
  'access-control-max-age': '86400',
  'content-security-policy': CSP,
  // a browser must not sniff a JSON error body as HTML: that is how a reflected payload becomes a page
  'x-content-type-options': 'nosniff',
  // these responses carry children's names, guardian phones and payment records; nothing shared may
  // keep a copy. Any future caching is per-endpoint and deliberate, never a default.
  'cache-control': 'no-store',
};

function send(res, status, body, headers = {}) {
  const text = body === undefined || body === null ? '' : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS, ...headers });
  res.end(text);
}

// One megabyte is far more than any documented call needs (the largest is a bulk attendance
// batch or a box score) and it is documented in API-CONTRACTS.md. An undocumented limit is a
// limit someone discovers in production.
const MAX_BODY_BYTES = Number(process.env.PT_MAX_BODY_BYTES || 1048576);

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY_BYTES) {
      const err = new Error('request body is larger than ' + MAX_BODY_BYTES + ' bytes');
      err.status = 413;
      err.code = 'payload_too_large';
      throw err;
    }
    chunks.push(c);
  }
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

function fail(res, status, error, message, details, headers) {
  send(res, status, { error, message, ...(details ? { details } : {}) }, headers || {});
}

// --- login and signup throttling -------------------------------------------------
// Two keys per attempt: the address and the normalised account identifier, so one IP and one
// account are both defended. Counters live in the database (0014) so a deploy does not reset them;
// until that migration is applied the same rules run in memory, which is a speed bump rather than a
// wall and is reported as such.
const SHORT_LIMIT = 10, SHORT_WINDOW_MS = 15 * 60e3, SHORT_LOCK_MS = 15 * 60e3;
const LONG_LIMIT = 30, LONG_WINDOW_MS = 24 * 3600e3, LONG_LOCK_MS = 3600e3;
const memThrottle = new Map();
let throttleDb = true;

function clientIp(req) {
  const fwd = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || 'unknown';
}

function memCheck(key) {
  const row = memThrottle.get(key);
  if (!row) return { allowed: true, retry_after: 0, failures: 0 };
  if (row.lockedUntil && row.lockedUntil > Date.now()) {
    return { allowed: false, retry_after: Math.max(1, Math.ceil((row.lockedUntil - Date.now()) / 1000)), failures: row.failures };
  }
  return { allowed: true, retry_after: 0, failures: row.failures };
}

function memRecord(key, ok) {
  if (ok) { memThrottle.delete(key); return { allowed: true, retry_after: 0, failures: 0 }; }
  const now = Date.now();
  const row = memThrottle.get(key) || { failures: 0, windowStart: now, longFailures: 0, longStart: now, lockedUntil: 0 };
  if (now - row.windowStart > SHORT_WINDOW_MS) { row.failures = 0; row.windowStart = now; }
  if (now - row.longStart > LONG_WINDOW_MS) { row.longFailures = 0; row.longStart = now; }
  row.failures += 1;
  row.longFailures += 1;
  if (row.longFailures >= LONG_LIMIT) row.lockedUntil = now + LONG_LOCK_MS;
  else if (row.failures >= SHORT_LIMIT) row.lockedUntil = now + SHORT_LOCK_MS;
  memThrottle.set(key, row);
  return memCheck(key);
}

async function throttleCheck(key) {
  if (throttleDb) {
    const r = await supa('/rest/v1/rpc/auth_check', { method: 'POST', body: { p_key: key } });
    if (r.status < 400 && r.data && typeof r.data.allowed === 'boolean') return r.data;
    if (r.status === 404) { throttleDb = false; console.warn('auth throttle: 0014 not applied, using in-memory counters'); }
  }
  return memCheck(key);
}

async function throttleRecord(key, ok) {
  if (throttleDb) {
    const r = await supa('/rest/v1/rpc/auth_record', { method: 'POST', body: { p_key: key, p_ok: ok } });
    if (r.status < 400 && r.data && typeof r.data.allowed === 'boolean') return r.data;
    if (r.status === 404) throttleDb = false;
  }
  return memRecord(key, ok);
}

function authKeys(req, email) {
  return ['ip:' + clientIp(req), 'id:' + String(email || '').trim().toLowerCase()];
}

// An address that keeps failing is refused. An account that keeps failing is only slowed down: a
// stranger who knows a coach's email must not be able to lock that coach out of their own app, and a
// correct password always works. The delay grows with the failures in the window.
function accountDelayMs(failures) {
  if (failures < SHORT_LIMIT) return 0;
  return Math.min(4000, 1000 + (failures - SHORT_LIMIT + 1) * 500);
}

async function throttleGate(req, res, email) {
  const [ipKey, idKey] = authKeys(req, email);
  const ip = await throttleCheck(ipKey);
  if (!ip.allowed) {
    fail(res, 429, 'rate_limited', 'too many failed attempts from this address; try again later',
      { retry_after_seconds: ip.retry_after }, { 'retry-after': String(ip.retry_after) });
    return false;
  }
  const account = await throttleCheck(idKey);
  const delay = accountDelayMs(account.failures || 0);
  if (delay) await new Promise((done) => setTimeout(done, delay));
  return true;
}

async function throttleOutcome(req, email, ok) {
  for (const key of authKeys(req, email)) await throttleRecord(key, ok);
}

// map database/PostgREST errors to the API's documented error codes
// Every code this API may answer with, and the one status that carries it. Codes come from two
// places: a database constraint, trigger or function (raised in a PostgREST message) and this
// service itself. A client switches on the code, so a code that reaches the wire as a generic 400
// "error" is a bug. tests/error-contract.test.mjs checks this map against the error table in
// docs/API-CONTRACTS.md and against the statuses used by fail() calls, so the three cannot drift -
// pro_required was documented and reached clients as "error" before this map existed.
const ERROR_STATUS = {
  // 400: the request is understood and refused for a domain reason
  plan_limit_teams: 400, plan_limit_players: 400, plan_limit_users: 400,
  pro_required: 400,
  payment_exceeds_invoice: 400, invoice_academy_mismatch: 400, period_total_mismatch: 400,
  session_conflict: 400, player_not_on_game_team: 400,
  trial_already_used: 400, not_on_free_plan: 400, unknown_plan: 400,
  invite_not_found: 400, invite_expired: 400, invite_already_used: 400,
  invite_email_mismatch: 400, invite_already_pending: 400,
  invalid_request: 400, invalid_role: 400, weak_secret: 400, weak_password: 400,
  invalid_name: 400, invalid_theme: 400,
  demo_unavailable: 503, demo_failed: 502,
  parts_exceed_session: 422,
  // measurements: named constraints, so the refusal reaches a client as a code
  height_out_of_range: 400, weight_out_of_range: 400,
  measurement_height_out_of_range: 400, measurement_weight_out_of_range: 400,
  measurement_not_in_future: 400,
  unknown_provider: 400, email_confirmation_required: 400, invoice_settled: 400,
  // 401 / 403 / 404
  unauthorized: 401, invalid_credentials: 401, invalid_signature: 401,
  forbidden: 403, not_authorized: 403,
  not_found: 404, academy_not_found: 404, invoice_not_found: 404,
  player_not_found: 404, guardian_not_found: 404,
  // 405 / 409 / 5xx
  method_not_allowed: 405,
  conflict: 409, email_taken: 409,
  server_error: 500,
  payload_too_large: 413,
  rate_limited: 429,
  live_payments_disabled: 501,
  billing_not_configured: 503,
};

// longest code first: 'session_conflict' contains 'conflict', 'invoice_not_found' contains
// 'not_found', so a plain scan would answer with the generic code and the wrong status.
const ERROR_CODES = Object.keys(ERROR_STATUS).sort((a, b) => b.length - a.length);

function dbError(res, r) {
  const msg = typeof r.data === 'object' && r.data ? (r.data.message || '') : String(r.data || '');
  // the schedule guard names who has the place and when: "venue_conflict: <team> already has <court> at 17:00:00"
  // Hand the team and the time to the screen so the coach reads a sentence, not a constraint name.
  const clash = msg.match(/^(venue_conflict|coach_conflict): (.*?) already has .*? at ([0-9]{1,2}:[0-9]{2})/);
  if (clash) return fail(res, 409, clash[1], `${clash[2]}|${clash[3]}`);
  for (const code of ERROR_CODES) {
    if (!msg.includes(code)) continue;
    // the parts rule carries its numbers: "parts_exceed_session: session=60 requested=70"
    if (code === 'parts_exceed_session') {
      const session = Number((msg.match(/session=([0-9.]+)/) || [])[1]);
      const requested = Number((msg.match(/requested=([0-9.]+)/) || [])[1]);
      return fail(res, 422, code, msg, { session_minutes: session || null, requested_minutes: requested || null });
    }
    return fail(res, ERROR_STATUS[code], code, msg);
  }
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

// Billing and parent-portal routes live in ./routes.js next to this file.
let featureRoutes = null;
try { featureRoutes = require('./routes.js'); } catch (e) { console.error('feature routes unavailable:', e.message); }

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
  if (!(await throttleGate(req, res, b.email))) return;
  const su = await supa('/auth/v1/signup', { method: 'POST', body: { email: b.email, password: b.password } });
  if (su.status >= 400) {
    const msg = (su.data && (su.data.msg || su.data.message || su.data.error_description)) || '';
    if (su.status === 422 || /already registered|already exists/i.test(msg)) {
      await throttleOutcome(req, b.email, false);
      return fail(res, 409, 'email_taken', msg || 'this email already has an account');
    }
    await throttleOutcome(req, b.email, false);
    return dbError(res, su);
  }
  const token = su.data.access_token;
  if (!token) return fail(res, 400, 'email_confirmation_required', 'confirm the email before signing in');
  const ac = await supa('/rest/v1/rpc/bootstrap_academy', { method: 'POST', token, body: { p_name: b.academy } });
  if (ac.status >= 400) return dbError(res, ac);
  send(res, 201, { token, academy_id: ac.data, email: b.email });
}

// One tap into the demo academy.
//
// The account is fixed on the server, in the environment, and the client cannot name it: this
// endpoint can only ever sign in the demo, so a public button can never open a real academy.
// Nothing about the credential is in the app bundle or in Git.
const DEMO_EMAIL = process.env.PT_DEMO_EMAIL || '';
const DEMO_PASSWORD = process.env.PT_DEMO_PASSWORD || '';

async function demoLogin(req, res) {
  if (!DEMO_EMAIL || !DEMO_PASSWORD) {
    return fail(res, 503, 'demo_unavailable', 'the demo account is not configured on this deployment');
  }
  if (!(await throttleGate(req, res, DEMO_EMAIL))) return;
  const r = await supa('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: DEMO_EMAIL, password: DEMO_PASSWORD } });
  if (r.status >= 400) {
    await throttleOutcome(req, DEMO_EMAIL, false);
    return fail(res, 502, 'demo_failed', 'the demo account could not sign in');
  }
  await throttleOutcome(req, DEMO_EMAIL, true);
  send(res, 200, { token: r.data.access_token, refresh_token: r.data.refresh_token, expires_in: r.data.expires_in, demo: true });
}

async function login(req, res) {
  const b = await readBody(req);
  if (!b || !b.email || !b.password) return fail(res, 400, 'invalid_request', 'email and password are required');
  if (!(await throttleGate(req, res, b.email))) return;
  const r = await supa('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: b.email, password: b.password } });
  if (r.status >= 400) {
    await throttleOutcome(req, b.email, false);
    return fail(res, 401, 'invalid_credentials', 'wrong email or password');
  }
  await throttleOutcome(req, b.email, true);
  send(res, 200, { token: r.data.access_token, refresh_token: r.data.refresh_token, expires_in: r.data.expires_in });
}

async function logout(req, res, token) {
  await supa('/auth/v1/logout', { method: 'POST', token });
  send(res, 204, null);
}

async function me(req, res, token) {
  const u = await supa('/auth/v1/user', { token });
  if (u.status >= 400) return fail(res, 401, 'unauthorized', 'sign in required');
  const m = await supa('/rest/v1/members?select=academy_id,role,display_name,theme&user_id=eq.' + u.data.id, { token });
  if (m.status >= 400) return dbError(res, m);
  if (!m.data.length) return send(res, 200, { user_id: u.data.id, email: u.data.email, role: null, academy: null });
  const academyId = m.data[0].academy_id;
  const a = await supa(`/rest/v1/academies?select=id,name,plan,status,data_region,created_at&id=eq.${academyId}`, { token });
  send(res, 200, {
    user_id: u.data.id, email: u.data.email, role: m.data[0].role,
    display_name: m.data[0].display_name,
    theme: m.data[0].theme || 'light',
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
    // ask for the deleted rows back: if the caller cannot see the row, RLS deletes nothing
    // and the honest answer is 404, never 204.
    const r = await supa(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE', token, headers: { Prefer: 'return=representation' },
    });
    if (r.status >= 400) return dbError(res, r);
    if (!Array.isArray(r.data) || r.data.length === 0) return fail(res, 404, 'not_found', 'not found');
    return send(res, 204, null);
  }
  fail(res, 405, 'method_not_allowed', req.method);
}

// ---------- built-in composite endpoints ----------
async function dashboard(req, res, token) {
  const aid = await academyOf(token);
  if (!aid) return fail(res, 403, 'forbidden', 'no academy membership');
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  // Session dates and times are stored as Egypt wall-clock, so "now" has to be read the same way.
  const cairo = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'medium' }).format(now);
  const [today, nowTime] = cairo.split(' ');
  const ended = (s) => s.date < today || (s.date === today && (s.end_at || s.start_at) != null && (s.end_at || s.start_at) <= nowTime);
  const bySessionTime = (a, b) => `${a.date} ${a.start_at || ''}`.localeCompare(`${b.date} ${b.start_at || ''}`);
  const q = async (path) => { const r = await supa(path, { token }); return r.status < 400 ? r.data : []; };

  const [academy, plans, teams, players, sessions, att, evals, invoices, payments, balances, games, recentSessions] = await Promise.all([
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
    // "upcoming" means upcoming: a cancelled fixture is not, and a match that already carries a
    // result is not either. Before this filter a finished match sat under "مباريات قادمة" with a
    // "منتهية" pill beside it - a contradiction a coach reads as a broken dashboard.
    q(`/rest/v1/games?select=id,team_id,date,opponent,status&academy_id=eq.${aid}&date=gte.${today}&status=eq.scheduled&order=date.asc&limit=5`),
    q(`/rest/v1/sessions?select=id,date&academy_id=eq.${aid}&date=gte.${new Date(Date.now() - 56 * 864e5).toISOString().slice(0, 10)}`),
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
    const dow = (day.getUTCDay() + 6) % 7;                    // Monday-based week
    const monday = new Date(day.getTime() - dow * 864e5);
    const key = monday.toISOString().slice(0, 10);
    const w = weekPct.get(key) || { p: 0, t: 0 };
    if (r.status === 'present' || r.status === 'late') w.p += 1;
    if (['present', 'absent', 'late', 'excused'].includes(r.status)) w.t += 1;
    weekPct.set(key, w);
  }
  // Always eight weeks, oldest first. A week with no records is null, which the chart draws as a
  // dashed gap; an empty array draws an empty chart and reads as a broken screen, not a new academy.
  const thisMonday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  thisMonday.setUTCDate(thisMonday.getUTCDate() - ((thisMonday.getUTCDay() + 6) % 7));
  const trend = [];
  for (let i = 7; i >= 0; i -= 1) {
    const week = new Date(thisMonday.getTime() - i * 7 * 864e5).toISOString().slice(0, 10);
    const w = weekPct.get(week);
    trend.push({ week, pct: w && w.t ? Math.round((1000 * w.p) / w.t) / 10 : null });
  }

  const billed = invoices.filter((i) => i.month === month).reduce((s2, i) => s2 + Number(i.amount_piasters || 0), 0);
  const collected = payments.filter((p2) => (p2.date || '').slice(0, 7) === month).reduce((s2, p2) => s2 + Number(p2.amount_piasters || 0), 0);
  const outstanding = balances.reduce((s2, b) => s2 + Number(b.balance_piasters || 0), 0);

  // Scoped to this month's sessions, not to every attendance row in the academy: the dashboard
  // labels the number "this month", so it has to be this month.
  const monthSessionIds = new Set(sessions.filter((s2) => String(s2.date).slice(0, 7) === month).map((s2) => s2.id));
  const monthAtt = att.filter((r) => monthSessionIds.has(r.session_id));
  const present = monthAtt.filter((r) => r.status === 'present' || r.status === 'late').length;
  const total = monthAtt.filter((r) => ['present', 'absent', 'late', 'excused'].includes(r.status)).length;
  // The same eight criteria the evaluations screen scores, including الالتزام. `behaviour` is its own
  // column on purpose and is never averaged: a summary that disagrees with the detail is worse than none.
  const scoreKeys = ['shooting', 'dribbling', 'passing', 'defense', 'rebounding', 'fitness', 'decision_making', 'discipline'];
  const scores = [];
  for (const e of evals) for (const k of scoreKeys) if (e[k] != null) scores.push(e[k]);
  const evalAvg = scores.length ? Math.round((100 * scores.reduce((x, y) => x + y, 0)) / scores.length) / 100 : null;
  const me = await supa('/rest/v1/members?select=role&limit=1', { token });
  const role = me.status < 400 && me.data.length ? me.data[0].role : null;
  const moneyVisible = role === 'owner' || role === 'accountant';
  const activePlayers = players.filter((p2) => p2.active);

  const sessionRow = (s2) => ({ id: s2.id, date: s2.date, start_at: s2.start_at, title: s2.title, team: teamName[s2.team_id] || null, kind: s2.kind });
  const recorded = new Set(att.map((r) => r.session_id));

  send(res, 200, {
    teams: teams.length,
    active_players: activePlayers.length,
    sessions_this_month: sessions.length,
    upcoming_sessions: sessions.filter((s2) => !ended(s2)).sort(bySessionTime).slice(0, 10).map(sessionRow),
    // ended this month and nobody took attendance: newest first
    pending_attendance: sessions.filter((s2) => ended(s2) && !recorded.has(s2.id)).sort((a, b) => bySessionTime(b, a)).slice(0, 5).map(sessionRow),
    attendance_pct: total ? Math.round((1000 * present) / total) / 10 : null,
    // the denominator behind attendance_pct. Without it a brand-new academy shows "100%" after one
    // saved row, which is arithmetically true and misleading: a number must carry what it is based on.
    attendance_records: total,
    evaluation_avg: evalAvg,
    evaluated_players_this_month: new Set(evals.map((e) => e.player_id)).size,
    pending_approvals: players.filter((p2) => !p2.active).length,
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
  });
}

// The federation height check, computed in the database from the birth date, the gender, the height
// and the effective standard - never from a stored age group.
async function heightStatus(req, res, token) {
  const r = await supa('/rest/v1/rpc/player_height_status', { method: 'POST', token, body: {} });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, r.data);
}

// ---------- parent links ----------
// A parent link keys on the parent's user id, which an owner cannot see. The owner knows the
// email, so the link is made by email through public.link_guardian() - which checks that the
// player is in the caller's academy and that the caller owns it. Nothing here decides that; the
// database does.
async function guardiansList(req, res, token) {
  const r = await supa('/rest/v1/rpc/academy_guardians', { method: 'POST', token, body: {} });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, r.data);
}

async function guardianLink(req, res, token) {
  const b = await readBody(req);
  if (!b || !b.player_id || !b.email) return fail(res, 400, 'invalid_request', 'player_id and email are required');
  const r = await supa('/rest/v1/rpc/link_guardian', {
    method: 'POST', token, body: { p_player_id: b.player_id, p_email: b.email, p_relationship: b.relationship || '' },
  });
  if (r.status >= 400) return dbError(res, r);
  send(res, 201, r.data);
}

async function guardianUnlink(req, res, token) {
  const b = await readBody(req);
  if (!b || !b.player_id || !b.user_id) return fail(res, 400, 'invalid_request', 'player_id and user_id are required');
  const r = await supa('/rest/v1/rpc/unlink_guardian', {
    method: 'POST', token, body: { p_player_id: b.player_id, p_user_id: b.user_id },
  });
  if (r.status >= 400) return dbError(res, r);
  if (r.data !== true) return fail(res, 404, 'not_found', 'no such parent link');
  send(res, 200, { unlinked: true });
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

async function startTrial(req, res, token) {
  const r = await supa('/rest/v1/rpc/start_trial', { method: 'POST', token, body: {} });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, r.data);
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
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > MAX_BODY_BYTES) {
      // answer before parsing, then close, so the client sees the 413 instead of a reset socket:
      // a refusal a client cannot see is indistinguishable from a server that died.
      res.writeHead(413, { ...CORS, connection: 'close', 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'payload_too_large', message: `request body is larger than ${MAX_BODY_BYTES} bytes` }));
      req.destroy();
      return;
    }
    if (WEB_DIR && req.method === 'GET' && !url.pathname.startsWith('/api/')) return serveStatic(req, res, url);
    if (featureRoutes) {
      const handled = await featureRoutes(req, res, { url, parts, token, supa, send, fail, dbError, readBody, CORS });
      if (handled) return;
    }
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, service: 'player-tracker-api', commit: COMMIT, started_at: STARTED_AT });
    // is this drill's video link still there? The app never hosts video, so the only honest answer
    // is the provider's own: YouTube's oEmbed answers 404 for a video that is gone or private.
    if (url.pathname === '/api/video/status' && req.method === 'GET') return videoStatus(req, res, token);
    if (url.pathname === '/api/register' && req.method === 'POST') return register(req, res);
    if (url.pathname === '/api/login' && req.method === 'POST') return login(req, res);
    if (url.pathname === '/api/demo-login' && req.method === 'POST') return demoLogin(req, res);
    if (url.pathname === '/api/logout' && req.method === 'POST') return logout(req, res, token);
    if (url.pathname === '/api/me' && req.method === 'GET') return me(req, res, token);
    if (url.pathname === '/api/plans' && req.method === 'GET') {
      const r = await supa('/rest/v1/plans?select=*', { token });
      if (r.status >= 400) return dbError(res, r);
      return send(res, 200, r.data);
    }
    if (!token) return fail(res, 401, 'unauthorized', 'sign in required');

    // the academy's name is the one thing an academy outgrows; its owner may change it
    if (url.pathname === '/api/academy' && req.method === 'PATCH') return renameAcademy(req, res, token);
    // the theme belongs to the person: a coach sets his own, whatever his role
    if (url.pathname === '/api/theme' && req.method === 'PATCH') return setTheme(req, res, token);
    // a team's fixed weekly schedule produces the season's sessions; generating twice adds nothing
    if (url.pathname === '/api/schedule/generate' && req.method === 'POST') return generateSchedule(req, res, token);
    if (url.pathname === '/api/schedule/clashes' && req.method === 'GET') return scheduleClashes(req, res, token);
    // the engine's verbs: one session, a future scope, all of it, cancel, postpone, make-up
    if (url.pathname === '/api/schedule/edit' && req.method === 'POST') return scheduleVerb(res, token, 'mova_edit_scope', req);
    if (url.pathname === '/api/schedule/cancel' && req.method === 'POST') return scheduleVerb(res, token, 'mova_cancel', req);
    if (url.pathname === '/api/schedule/postpone' && req.method === 'POST') return scheduleVerb(res, token, 'mova_postpone', req);
    if (url.pathname === '/api/schedule/makeup' && req.method === 'POST') return scheduleVerb(res, token, 'mova_makeup', req);
    if (url.pathname === '/api/dashboard' && req.method === 'GET') return dashboard(req, res, token);
    if (url.pathname === '/api/attendance/bulk' && req.method === 'POST') return attendanceBulk(req, res, token);
    if (url.pathname === '/api/export' && req.method === 'POST') return exportAcademy(req, res, token);
    if (url.pathname === '/api/trial' && req.method === 'POST') return startTrial(req, res, token);
    if (url.pathname === '/api/player_measurements') {
      if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed', 'change measurements on the player record');
      const r = await supa(`/rest/v1/player_measurements${url.search || '?select=*'}`, { token });
      return r.status >= 400 ? dbError(res, r) : send(res, 200, r.data);
    }
    if (url.pathname === '/api/players/height-status' && req.method === 'GET') return heightStatus(req, res, token);
    if (url.pathname === '/api/player_guardians' && req.method === 'GET') return guardiansList(req, res, token);
    if (url.pathname === '/api/player_guardians/link' && req.method === 'POST') return guardianLink(req, res, token);
    if (url.pathname === '/api/player_guardians/unlink' && req.method === 'POST') return guardianUnlink(req, res, token);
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
    if (e && e.code === 'payload_too_large') {
      if (!res.headersSent) {
        res.writeHead(413, { ...CORS, connection: 'close', 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'payload_too_large', message: e.message }));
      }
      req.destroy();
      return;
    }
    fail(res, 500, 'server_error', e.message);
  }
});

server.listen(PORT, () => { loadRoutes(); console.log(`player-tracker-api listening on ${PORT}`); });

// A drill's video is a link. Nothing is stored or streamed by us, so the app can only ask the
// provider whether the link still resolves. Only https links to a public host are ever fetched,
// and the caller must be signed in: this endpoint is not a general-purpose fetcher.
async function videoStatus(req, res, token) {
  const { parseVideoUrl } = await import('../web/modules/core/models/video.js');
  const academy = await academyOf(token);
  if (!academy) return fail(res, 403, 'forbidden', 'no academy membership');

  const raw = new URL(req.url, 'http://local').searchParams.get('url') || '';
  const parsed = parseVideoUrl(raw);
  if (!parsed.ok) return send(res, 400, { state: 'invalid', reason: parsed.reason });

  const timeout = (promise) => Promise.race([
    promise,
    new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), 5000); }),
  ]);

  try {
    if (parsed.provider === 'youtube') {
      const r = await timeout(fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.openUrl)}&format=json`));
      if (r.status === 200) return send(res, 200, { state: 'ok', provider: 'youtube' });
      // YouTube answers 400 for an id that does not exist, and 401/403/404 for a video that is
      // private or taken down; to a coach all of them mean the same thing: this link will not play
      if (r.status === 400 || r.status === 401 || r.status === 403 || r.status === 404 || r.status === 410) {
        return send(res, 200, { state: 'missing', provider: 'youtube' });
      }
      return send(res, 200, { state: 'unknown', provider: 'youtube' });
    }
    if (parsed.provider === 'drive') {
      // a private file answers a signed-out request with a sign-in page, which is not a "missing"
      // answer and not an "ok" one: say so instead of guessing
      return send(res, 200, { state: 'unknown', provider: 'drive' });
    }
    const r = await timeout(fetch(parsed.openUrl, { method: 'HEAD', redirect: 'follow' }));
    if (r.status >= 200 && r.status < 400) return send(res, 200, { state: 'ok', provider: 'other' });
    if (r.status === 404 || r.status === 410) return send(res, 200, { state: 'missing', provider: 'other' });
    return send(res, 200, { state: 'unknown', provider: 'other' });
  } catch (err) {
    return send(res, 200, { state: 'unknown', provider: parsed.provider });
  }
}

// The academy's own name. The name is written once at sign-up and then lives in the drawer, so an
// owner who picked a placeholder had no way to fix it. RLS decides who may write: a coach's update
// touches no row and comes back as a refusal, never as a silent success.
async function renameAcademy(req, res, token) {
  const b = await readBody(req);
  const name = String((b && b.name) || '').trim();
  if (name.length < 2 || name.length > 80) return fail(res, 400, 'invalid_name', 'the name must be 2 to 80 characters');
  const academy = await academyOf(token);
  if (!academy) return fail(res, 403, 'forbidden', 'no academy membership');
  const r = await supa(`/rest/v1/academies?id=eq.${encodeURIComponent(academy)}`, {
    method: 'PATCH', token, body: { name }, headers: { Prefer: 'return=representation' },
  });
  if (r.status >= 400) return dbError(res, r);
  if (!r.data || !r.data.length) return fail(res, 403, 'forbidden', 'only an owner may rename the academy');
  send(res, 200, r.data[0]);
}

// Light or dark, remembered with the member. The function is security definer and only ever touches
// the caller's own row, so a coach can set his theme without the right to edit member records.
async function setTheme(req, res, token) {
  const b = await readBody(req);
  const theme = String((b && b.theme) || '');
  if (theme !== 'light' && theme !== 'dark') return fail(res, 400, 'invalid_theme', 'theme must be light or dark');
  const r = await supa('/rest/v1/rpc/set_my_theme', { method: 'POST', token, body: { p_theme: theme } });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, { theme });
}

// Fill the season from a team's weekly rhythm. The function is idempotent: the unique index on
// (schedule_id, series_date) means a second run reports what it kept instead of adding a duplicate.
async function generateSchedule(req, res, token) {
  const b = await readBody(req);
  const id = String((b && b.schedule_id) || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(res, 400, 'invalid_request', 'schedule_id is required');
  const r = await supa('/rest/v1/rpc/mova_generate', { method: 'POST', token, body: { p_schedule_id: id } });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, r.data || {});
}

// Two teams on one court at one time, for the window the screen is showing.
async function scheduleClashes(req, res, token) {
  const url = new URL(req.url, 'http://x');
  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return fail(res, 400, 'invalid_request', 'from and to are required dates');
  }
  const r = await supa('/rest/v1/rpc/court_clashes', { method: 'POST', token, body: { p_from: from, p_to: to } });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, r.data || []);
}

// One door for the engine's verbs. The functions are security definer and check the caller's role
// themselves, so this route only names them: it can never widen what they allow.
const SCHEDULE_VERBS = {
  mova_edit_scope: ['p_session_id', 'p_scope', 'p_changes', 'p_reason'],
  mova_cancel: ['p_session_id', 'p_reason'],
  mova_postpone: ['p_session_id', 'p_new_date', 'p_new_start', 'p_reason'],
  mova_makeup: ['p_cancelled_id', 'p_date', 'p_start'],
};

async function scheduleVerb(res, token, fn, req) {
  const b = (await readBody(req)) || {};
  const args = {};
  for (const key of SCHEDULE_VERBS[fn]) {
    const short = key.replace(/^p_/, '');
    if (b[short] !== undefined) args[key] = b[short];
    else if (b[key] !== undefined) args[key] = b[key];
  }
  const r = await supa(`/rest/v1/rpc/${fn}`, { method: 'POST', token, body: args });
  if (r.status >= 400) return dbError(res, r);
  send(res, 200, r.data || {});
}
