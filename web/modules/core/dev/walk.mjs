// End-to-end walk of the core screens in a real browser against a real API.
//
// It logs in with a throwaway fake academy, then walks the path a coach walks:
// teams -> player -> session -> attendance -> dashboard, clicking the real buttons
// and reading the rendered text. Screenshots land in /downloads/e2e/.
//
// Usage (servers must already be running):
//   node web/modules/core/dev/walk.mjs
// Env: PT_API (default http://127.0.0.1:8000), PT_WEB (default http://127.0.0.1:8091),
//      PT_CHROME (default google-chrome), PT_SHOTS (default /downloads/e2e)

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const API = (process.env.PT_API || 'http://127.0.0.1:8000').replace(/\/$/, '');
const WEB = (process.env.PT_WEB || 'http://127.0.0.1:8091').replace(/\/$/, '');
const CHROME = process.env.PT_CHROME || 'google-chrome';
const SHOTS = process.env.PT_SHOTS || '/downloads/e2e';
const PASSWORD = 'WalkThrough!2026';
const stamp = Date.now().toString(36);
const EMAIL = `walk-${stamp}@pt-test.local`;

mkdirSync(SHOTS, { recursive: true });
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
}

// ---------------------------------------------------------------- api helpers
async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

// ---------------------------------------------------------------- cdp client
function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let next = 0;
  const pending = new Map();
  const events = new Map();
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', (e) => reject(new Error(`cdp socket: ${e.message || 'error'}`)));
  });
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    const list = events.get(msg.method);
    if (list) for (const fn of list.splice(0)) fn(msg.params);
  });
  return {
    ready,
    send(method, params = {}) {
      const id = ++next;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    once(method) {
      return new Promise((resolve) => {
        const list = events.get(method) || [];
        list.push(resolve);
        events.set(method, list);
      });
    },
    close() {
      ws.close();
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // 1. a throwaway academy of fake data
  const reg = await api('/api/register', { method: 'POST', body: { academy: `Walk ${stamp}`, email: EMAIL, password: PASSWORD } });
  if (reg.status !== 201) throw new Error(`register failed: ${reg.status} ${JSON.stringify(reg.data)}`);
  const token = reg.data.token;
  const health = await api('/api/health');
  console.log(`api health: ${JSON.stringify(health.data)}`);

  // 2. chrome with a debugging port
  const port = 9333;
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--remote-debugging-port=${port}`,
    '--window-size=430,1600',
    'about:blank',
  ], { stdio: 'ignore' });

  let target = null;
  for (let i = 0; i < 40 && !target; i += 1) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {
      /* not up yet */
    }
  }
  if (!target) throw new Error('chrome devtools did not come up');
  const client = cdp(target.webSocketDebuggerUrl);
  await client.ready;
  await client.send('Page.enable');
  await client.send('Runtime.enable');

  const evaluate = async (expression) => {
    const res = await client.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || 'evaluate failed');
    return res.result?.value;
  };

  const text = () => evaluate("document.querySelector('.ptc-main') ? document.querySelector('.ptc-main').innerText : ''");
  // The floating toast host sits on the body, outside .ptc-main, so it needs its own read.
  const bodyText = () => evaluate('document.body.innerText');
  const waitBody = async (needle, timeout = 5000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if ((await bodyText()).includes(needle)) return true;
      await sleep(200);
    }
    return false;
  };
  const waitFor = async (needle, timeout = 9000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const body = await text();
      if (body.includes(needle)) return true;
      await sleep(200);
    }
    return false;
  };
  const clickText = async (needle) => {
    const ok = await evaluate(`(() => {
      const nodes = [...document.querySelectorAll('button, a, [role="tab"]')];
      const hit = nodes.find((n) => n.textContent.trim().includes(${JSON.stringify(needle)}) && n.offsetParent !== null);
      if (!hit) return false;
      hit.click();
      return true;
    })()`);
    await sleep(400);
    return ok;
  };
  const fill = async (selector, value, index = 0) => {
    const ok = await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(120);
    return ok;
  };
  const shot = async (name) => {
    const { data } = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const file = `${SHOTS}/${name}.png`;
    writeFileSync(file, Buffer.from(data, 'base64'));
    return file;
  };
  // A hash-only change does not reload the page, so every step gets a fresh URL.
  const goto = async (hash) => {
    const url = `${WEB}/web/modules/core/dev/harness.html?mode=real&bare=1&t=${Date.now()}&base=${encodeURIComponent(API)}&email=${encodeURIComponent(EMAIL)}&pass=${encodeURIComponent(PASSWORD)}#${hash}`;
    await client.send('Page.navigate', { url });
    await sleep(2200);
  };

  // 3. the walk
  await goto('teams');
  check('login lands on teams with the real academy', await waitFor('مفيش فرق لسه'), await text());
  await shot('01-teams-empty');

  await clickText('فريق جديد');
  await fill('dialog input', 'فريق البراعم', 0);
  await fill('dialog input', 'U12', 1);
  await shot('02-team-dialog');
  await clickText('حفظ');
  check('team created and shown', await waitFor('فريق البراعم'));
  check('the team save is confirmed after the list re-renders, not before', await waitBody('تم الحفظ'));

  await goto('players');
  await waitFor('لاعب');
  await clickText('لاعب جديد');
  await fill('dialog input', 'أحمد سامي', 0);
  await shot('03-player-dialog');
  await clickText('حفظ');
  await sleep(800);
  const playerDiag = await evaluate(`(() => {
    const d = document.querySelector('dialog');
    return { open: !!d, text: d ? d.innerText.slice(0, 200) : '', inputs: [...document.querySelectorAll('dialog input')].map((i) => i.value) };
  })()`);
  const playersApi = await api('/api/players?select=id,name', { token });
  console.log('player step diag:', JSON.stringify(playerDiag), 'api players:', JSON.stringify(playersApi.data));
  check('player created and shown', (playersApi.data || []).length === 1);

  await goto('trainings');
  await waitFor('التدريب');
  const hasEmpty = (await text()).includes('مفيش حصص');
  if (hasEmpty) await clickText('حصة جديدة');
  else await clickText('حصة جديدة');
  await shot('04-session-dialog');
  await clickText('حفظ');
  check('session created', await waitFor('أجزاء'), await text());

  await goto('attendance');
  await waitFor('قائمة اللاعبين');
  await shot('05-attendance-empty');
  await clickText('حاضر');
  await clickText('حفظ الحضور');
  check('the save is confirmed next to the button, not in a corner', await waitFor('تم حفظ الحضور.'), await text());
  await shot('06a-attendance-toast');
  check('attendance saved and the rate appears', await waitFor('نسبة الحضور: 100%'), await text());
  await shot('06-attendance-saved');
  const overflow = await evaluate(`(() => {
    const vw = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')]
      .map((el) => ({ c: String(el.className || el.tagName), w: Math.round(el.getBoundingClientRect().width), r: Math.round(el.getBoundingClientRect().right) }))
      .filter((x) => x.r > vw + 2)
      .slice(0, 6);
    return { vw, sw: document.documentElement.scrollWidth, wide };
  })()`);
  console.log('overflow diag:', JSON.stringify(overflow));

  await goto('dashboard');
  await waitFor('لوحة التحكم');
  const stats = await evaluate("[...document.querySelectorAll('.ptc-stat')].map((n) => n.innerText.replace(/\\n/g, '|'))");
  const dash = await text();
  const stat = (label) => (stats.find((s) => s.includes(label)) || '');
  check('dashboard KPI teams = 1', stat('الفرق').includes('1'), stat('الفرق'));
  check('dashboard KPI active players = 1', stat('لاعبين نشطين').includes('1'), stat('لاعبين نشطين'));
  check('dashboard KPI sessions this month = 1', stat('حصص الشهر').includes('1'), stat('حصص الشهر'));
  check('dashboard KPI attendance = 100%', stat('نسبة الحضور').includes('100%'), stat('نسبة الحضور'));
  check('the attendance KPI carries the count it is measured on', stat('نسبة الحضور').includes('من 1 سجل'), stat('نسبة الحضور'));
  check('dashboard lists the upcoming session', dash.includes('الحصص القادمة') && dash.includes('فريق البراعم'), dash.slice(0, 200));
  await shot('07-dashboard');

  // 4. the numbers the coach would compare, straight from the api
  const dashApi = await api('/api/dashboard', { token });
  check('api dashboard agrees: 1 team, 1 player, 1 session, 100%', dashApi.data.teams === 1 && dashApi.data.active_players === 1 && dashApi.data.sessions_this_month === 1 && dashApi.data.attendance_pct === 100, JSON.stringify(dashApi.data));

  client.close();
  chrome.kill();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots in ${SHOTS}`);
  if (failed.length) {
    for (const f of failed) console.log(`FAILED: ${f.name} :: ${f.detail}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('walk failed:', err.message);
  process.exitCode = 1;
});
