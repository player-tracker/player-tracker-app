// Development harness for the games and reports module.
//
// It is NOT the product API. It exists so the module can be run and tested
// end to end before the API service mounts the router:
//   - static files for the module (index.html and friends)
//   - /api/login, /api/me, /api/plans (the same shapes as the API service)
//   - the games router from ./routes.mjs, exactly as the API service will mount it
//   - a minimal passthrough for teams, players, sessions, attendance,
//     evaluations and members so the screens have data. The API service
//     already serves these generically; this stand-in is dev-only.
//
// Usage: node web/modules/games/server/serve-dev.mjs [--port 8080]

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGamesRouter } from './routes.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO = normalize(join(HERE, '../../../..'));
const argPort = process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : null;
const PORT = Number(argPort || process.env.PORT || 8080);
const SUPA_URL = process.env.SUPA_URL || 'https://kukavjgvyysjcukxdiit.supabase.co';
const SUPA_KEY = process.env.SUPA_KEY || 'sb_publishable_cRF9ZsrnCVN75rpfWcImaQ_oQP3KyfA';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

async function supa(path, { method = 'GET', token, body, headers = {} } = {}) {
  const h = { apikey: SUPA_KEY, 'content-type': 'application/json', ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  const r = await fetch(SUPA_URL + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  return { status: r.status, data };
}

const gamesRoute = createGamesRouter({ supa });

const PASSTHROUGH = {
  teams: 'teams',
  players: 'players',
  courts: 'courts',
  trainings: 'sessions',
  attendance: 'attendance',
  evaluations: 'evaluations',
  users: 'members',
  plans: 'plans',
};

function send(res, status, body) {
  const text = body === null || body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(text);
}

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

async function academyOf(token) {
  const m = await supa('/rest/v1/members?select=academy_id,role&limit=1', { token });
  if (m.status >= 400 || !Array.isArray(m.data) || !m.data.length) return null;
  return m.data[0];
}

async function passthrough(req, res, token, resource, id, url) {
  const table = PASSTHROUGH[resource];
  if (!table) return send(res, 404, { error: 'not_found', message: 'unknown resource' });
  if (req.method === 'GET' && !id) {
    const r = await supa(`/rest/v1/${table}${url.search || '?select=*'}`, { token });
    return send(res, r.status, r.data);
  }
  if (req.method === 'GET' && id) {
    const r = await supa(`/rest/v1/${table}?select=*&id=eq.${encodeURIComponent(id)}`, { token });
    if (r.status >= 400) return send(res, r.status, r.data);
    if (!Array.isArray(r.data) || !r.data.length) return send(res, 404, { error: 'not_found', message: 'not found' });
    return send(res, 200, r.data[0]);
  }
  if (req.method === 'POST' && !id) {
    const body = await readJson(req);
    if (!body) return send(res, 400, { error: 'invalid_request', message: 'body must be JSON' });
    if (!body.academy_id) {
      const m = await academyOf(token);
      if (!m) return send(res, 403, { error: 'forbidden', message: 'no academy membership' });
      body.academy_id = m.academy_id;
    }
    const r = await supa(`/rest/v1/${table}`, { method: 'POST', token, body, headers: { Prefer: 'return=representation' } });
    return send(res, r.status, Array.isArray(r.data) ? r.data[0] : r.data);
  }
  if ((req.method === 'PATCH' || req.method === 'PUT') && id) {
    const body = await readJson(req);
    const r = await supa(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', token, body, headers: { Prefer: 'return=representation' } });
    return send(res, r.status, Array.isArray(r.data) ? r.data[0] : r.data);
  }
  if (req.method === 'DELETE' && id) {
    const r = await supa(`/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', token });
    if (r.status >= 400) return send(res, r.status, r.data);
    res.writeHead(204).end();
    return undefined;
  }
  return send(res, 405, { error: 'method_not_allowed', message: req.method });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const token = bearer(req);
  try {
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/health') return send(res, 200, { ok: true, service: 'games-dev' });
      if (url.pathname === '/api/login' && req.method === 'POST') {
        const b = await readJson(req);
        const r = await supa('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: b.email, password: b.password } });
        if (r.status >= 400) return send(res, 401, { error: 'invalid_credentials', message: 'wrong email or password' });
        return send(res, 200, { token: r.data.access_token, refresh_token: r.data.refresh_token, expires_in: r.data.expires_in });
      }
      if (url.pathname === '/api/me') {
        if (!token) return send(res, 401, { error: 'unauthorized', message: 'sign in required' });
        const u = await supa('/auth/v1/user', { token });
        if (u.status >= 400) return send(res, 401, { error: 'unauthorized', message: 'sign in required' });
        const m = await supa('/rest/v1/members?select=academy_id,role,display_name&user_id=eq.' + u.data.id, { token });
        if (m.status >= 400) return send(res, m.status, m.data);
        if (!Array.isArray(m.data) || !m.data.length) return send(res, 200, { user_id: u.data.id, email: u.data.email, role: null, academy: null });
        const a = await supa(`/rest/v1/academies?select=id,name,plan,status,data_region,created_at&id=eq.${m.data[0].academy_id}`, { token });
        return send(res, 200, {
          user_id: u.data.id, email: u.data.email, role: m.data[0].role,
          display_name: m.data[0].display_name,
          academy: a.status < 400 && Array.isArray(a.data) ? (a.data[0] || null) : null,
        });
      }

      if (!token) return send(res, 401, { error: 'unauthorized', message: 'sign in required' });

      if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') {
        url.body = await readJson(req);
        if (url.body === null) return send(res, 400, { error: 'invalid_request', message: 'body must be JSON' });
      }

      const handled = await gamesRoute({ method: req.method, url, token });
      if (handled && handled.raw !== undefined) {
        res.writeHead(handled.status, handled.headers || {});
        return res.end(handled.raw);
      }
      if (handled) return send(res, handled.status, handled.body);

      const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
      if (parts[0] === 'api' && parts[1]) return passthrough(req, res, token, parts[1], parts[2], url);
      return send(res, 404, { error: 'not_found', message: 'unknown route' });
    }

    // static files
    if (url.pathname === '/') {
      res.writeHead(302, { location: '/web/modules/games/index.html' + url.search });
      return res.end();
    }
    const file = normalize(join(REPO, url.pathname));
    if (!file.startsWith(REPO)) return send(res, 403, { error: 'forbidden', message: 'no' });
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    if (e && e.code === 'ENOENT') return send(res, 404, { error: 'not_found', message: 'file not found' });
    send(res, 500, { error: 'server_error', message: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`games dev harness on http://127.0.0.1:${PORT}`);
  console.log(`module demo: http://127.0.0.1:${PORT}/web/modules/games/index.html`);
});
