// Shared helpers for the games and reports tests.
// Everything runs against the live development Supabase project with fake data
// (addresses at pt-test.local). Nothing here touches the published app.

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SUPA_URL = process.env.SUPA_URL || 'https://kukavjgvyysjcukxdiit.supabase.co';
export const SUPA_KEY = process.env.SUPA_KEY || 'sb_publishable_cRF9ZsrnCVN75rpfWcImaQ_oQP3KyfA';
export const PASSWORD = 'TestPassw0rd!2026';

const HERE = fileURLToPath(new URL('.', import.meta.url));

export const results = [];

export function rec(name, ok, detail = '') {
  results.push({ name, ok, detail });
  const line = (ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '');
  console.log(line);
  return ok;
}

export function summary() {
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} passed`);
  return { passed, total: results.length, ok: passed === results.length };
}

export async function supa(path, { method = 'GET', token, body, prefer } = {}) {
  const headers = { apikey: SUPA_KEY, 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  if (prefer) headers.prefer = prefer;
  const r = await fetch(SUPA_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  return { status: r.status, data };
}

export async function signup(tag) {
  const email = `${tag}-${Math.random().toString(36).slice(2, 10)}@pt-test.local`;
  const r = await supa('/auth/v1/signup', { method: 'POST', body: { email, password: PASSWORD } });
  if (r.status >= 400 || !r.data || !r.data.access_token) throw new Error(`signup failed for ${tag}: ${r.status} ${JSON.stringify(r.data)}`);
  return { email, token: r.data.access_token, uid: r.data.user.id };
}

export async function rest(table, token, { method = 'GET', body, query = '', prefer = 'return=representation' } = {}) {
  return supa(`/rest/v1/${table}${query}`, { method, token, body, prefer });
}

export async function rpc(name, token, body) {
  return supa(`/rest/v1/rpc/${name}`, { method: 'POST', token, body });
}

export async function adminToken() {
  const r = await supa('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: 'admin@pt-test.local', password: PASSWORD } });
  if (r.status >= 400) throw new Error('platform admin login failed: ' + JSON.stringify(r.data));
  return r.data.access_token;
}

export async function setPlan(aid, plan, token) {
  return rpc('admin_set_plan', token, { p_academy: aid, p_plan: plan, p_status: 'active' });
}

export async function makeAcademy(token, uid, name, plan = 'free') {
  // The documented path is bootstrap_academy(), but it always creates a free
  // academy and the free plan allows one team and one user, which is too small
  // for a scoping test. A test fixture therefore inserts the academy row with
  // plan 'pro' directly. NOTE for the lead: this works because `plan` is
  // insertable by any signed-in user - see the security note in the report.
  const ac = await rest('academies', token, { method: 'POST', body: { name, ...(plan !== 'free' ? { plan } : {}) } });
  if (ac.status >= 400) throw new Error('academy: ' + JSON.stringify(ac.data));
  const aid = ac.data[0].id;
  const m = await rest('members', token, { method: 'POST', body: { academy_id: aid, user_id: uid, role: 'owner' } });
  if (m.status >= 400) throw new Error('member: ' + JSON.stringify(m.data));
  // The documented way to reach Pro without an admin: POST /api/trial, once.
  // The fixture uses the same database function through RPC.
  await rpc('start_trial', token, {});
  const after = await rest('academies', token, { query: `?select=plan&id=eq.${aid}` });
  const nowPlan = after.status < 400 && after.data && after.data[0] ? after.data[0].plan : ac.data[0].plan;
  return { id: aid, plan: nowPlan };
}

export async function api(base, path, { method = 'GET', token, body } = {}) {
  const r = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  return { status: r.status, data };
}

export async function startServer(port = 8099) {
  const child = spawn(process.execPath, [HERE + '../server/serve-dev.mjs', '--port', String(port)], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d.toString(); });
  child.stderr.on('data', (d) => { out += d.toString(); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i += 1) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) return { base, stop: () => child.kill('SIGTERM'), output: () => out };
    } catch { /* not up yet */ }
    await new Promise((res) => setTimeout(res, 100));
  }
  child.kill('SIGTERM');
  throw new Error('dev server did not start: ' + out);
}

export function close(a, b, tolerance = 0.051) {
  return a !== null && b !== null && Math.abs(Number(a) - Number(b)) <= tolerance;
}

export function dateDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}
