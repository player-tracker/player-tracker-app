// The application shell.
//
// One app, one navigation, one auth session. The shell owns the header, the tabs, the language
// switch and the screen host; a module owns only what it renders inside that host. Modules are
// mounted through their exported `mount(root, ctx)` - never with their own top bar - so there is
// exactly one navigation on screen.
//
// The design pass in web/index.html is the visual reference; this file is the application. The
// CSS order in web/app.html (design system, module styles, design bridge) is what makes the module
// screens look like the design pass.

import { moduleById, modules, createApi, translate, dirOf } from '../modules/core/index.js';
import { icon } from '../modules/core/ui.js';
import { flushOps, pendingCount, sendOrQueue } from './offline.js';

// ---- the build this page is running -------------------------------------------------------
// A returning visitor can hold an old worker, an old cache or an old font for days: iOS keeps a
// home-screen app's worker until it decides otherwise, and a cache-first font entry outlives the
// deploy that replaced it. This file is the one thing that is always current, because the worker
// serves the shell network-first. So the build is stamped here, and a browser that last ran a
// different stamp drops its worker and its caches and loads once more. Nobody clears anything by
// hand, and a phone that has been asleep for a week catches up on its first load.
const BUILD = 'pt-build-10';
const BUILD_KEY = 'pt.build';

async function reconcileBuild() {
  let seen = null;
  try { seen = localStorage.getItem(BUILD_KEY); } catch (err) { return; } // no storage: nothing to compare
  if (seen === BUILD) return;

  let held = [];
  let registrations = [];
  try { held = await caches.keys(); } catch (err) { /* no cache api */ }
  try { registrations = await navigator.serviceWorker.getRegistrations(); } catch (err) { /* none */ }

  try { localStorage.setItem(BUILD_KEY, BUILD); } catch (err) { return; } // do not reload what we cannot remember
  const stale = held.length > 0 || registrations.length > 0;
  await Promise.all([
    ...held.map((name) => caches.delete(name).catch(() => {})),
    ...registrations.map((reg) => reg.unregister().catch(() => {})),
  ]);
  // one reload, and only when there was something old to drop: a first visit just records the build
  if (stale) location.reload();
}

await reconcileBuild();

// ---- which build is on screen ---------------------------------------------------------------
// Two deploys look identical on a phone that is holding an old copy, so the running build is
// printed on every screen: the stamp from this file, and the commit the server itself reports.
// The server's word wins, because the server is the thing that changed.
const BUILD_TAG = 'v10';
let serverCommit = null;

async function loadServerCommit() {
  if (serverCommit !== null) return serverCommit;
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const data = await res.json();
    serverCommit = (data && data.commit) || '';
  } catch (err) {
    serverCommit = '';
  }
  return serverCommit;
}

function buildTag() {
  const tag = el('div', { class: 'ptx-build', id: 'pt-build', text: BUILD_TAG + ' · …', attrs: { dir: 'ltr' } });
  loadServerCommit().then((commit) => { if (commit) tag.textContent = BUILD_TAG + ' · ' + commit; });
  return tag;
}

const params = new URLSearchParams(location.search);
// Same origin by default (the API serves this page), overridable for local work: /app.html?api=http://localhost:8080
const API_BASE = (params.get('api') || localStorage.getItem('pt.api') || '').replace(/\/$/, '');
const TOKEN_KEY = 'pt.token';
const LOCALE_KEY = 'pt.locale';

const state = {
  token: sessionStorage.getItem(TOKEN_KEY) || null,
  me: null,
  locale: localStorage.getItem(LOCALE_KEY) === 'en' ? 'en' : 'ar',
  active: (location.hash || '').replace('#', '') || 'dashboard',
  screen: null,
};

// Shell-owned strings. Module strings live in each module's i18n.
const S = {
  ar: {
    appName: 'Player Tracker',
    moreNav: 'المزيد',
    menuTitle: 'القائمة',
    closeMenu: 'إغلاق القائمة',
    groupTeam: 'الفريق',
    groupTraining: 'التدريب والملعب',
    groupGames: 'المباريات',
    signIn: 'تسجيل الدخول',
    email: 'البريد الإلكتروني',
    password: 'كلمة السر',
    signInBtn: 'دخول',
    registerCta: 'أول مرة؟ اعمل أكاديمية',
    registerTitle: 'أكاديمية جديدة',
    academyName: 'اسم الأكاديمية',
    registerBtn: 'اعمل الأكاديمية وادخل',
    backToLogin: 'عندي حساب بالفعل',
    passwordRule: 'كلمة السر ١٢ حرف على الأقل',
    registerFailed: 'مقدرناش نعمل الحساب. جرّب تاني.',
    signOut: 'خروج',
    language: 'English',
    noAcademy: 'الحساب ده مش مربوط بأكاديمية. كلّم صاحب الأكاديمية يضيفك.',
    wrongLogin: 'البريد أو كلمة السر غلط.',
    networkError: 'مفيش اتصال بالسيرفر. جرّب تاني بعد لحظة.',
    demoEnter: 'دخول تجريبي',
    demoNote: 'أكاديمية وهمية للتجربة — بيانات ديمو فقط، مش بيانات أكاديمية حقيقية.',
    demoFailed: 'الدخول التجريبي مش شغال دلوقتي. جرّب تاني أو ادخل بالإيميل.',
    demoOff: 'الدخول التجريبي مش متفعّل على النسخة دي.',
    matches: 'المباريات',
    newMatch: 'مباراة جديدة',
    team: 'الفريق',
    date: 'التاريخ',
    opponent: 'المنافس',
    ourScore: 'نقاطنا',
    theirScore: 'نقاط المنافس',
    save: 'حفظ المباراة',
    saved: 'تم حفظ المباراة.',
    noMatches: 'مفيش مباريات مسجلة لسه.',
    pickTeam: 'اختر فريق',
    upcoming: 'قادمة',
    cancelled: 'ملغاة',
    required: 'اختار الفريق والمنافس والتاريخ.',
    bootFail: 'تعذر تحميل البيانات. جرّب تحديث الصفحة.',
    statusLabel: 'الحالة',
    pendingSync: '{n} تسجيل على الجهاز، لسه ما اتزامنش.',
    syncRejected: '{n} تسجيل رفضه السيرفر، افتحه وصحّحه.',
  },
  en: {
    appName: 'Player Tracker',
    moreNav: 'More',
    menuTitle: 'Menu',
    closeMenu: 'Close menu',
    groupTeam: 'Team',
    groupTraining: 'Training and court',
    groupGames: 'Games',
    signIn: 'Sign in',
    email: 'Email',
    password: 'Password',
    signInBtn: 'Sign in',
    registerCta: 'First time? Create an academy',
    registerTitle: 'New academy',
    academyName: 'Academy name',
    registerBtn: 'Create the academy and sign in',
    backToLogin: 'I already have an account',
    passwordRule: 'At least 12 characters',
    registerFailed: 'We could not create the account. Try again.',
    signOut: 'Sign out',
    language: 'العربية',
    noAcademy: 'This account is not attached to an academy yet. Ask the academy owner to add you.',
    wrongLogin: 'Wrong email or password.',
    networkError: 'No connection to the server. Try again in a moment.',
    demoEnter: 'Enter the demo',
    demoNote: 'A made-up academy for a look around - demo data only, never a real academy.',
    demoFailed: 'The demo could not open. Try again, or sign in with your email.',
    demoOff: 'The demo is not enabled on this deployment.',
    matches: 'Matches',
    newMatch: 'New match',
    team: 'Team',
    date: 'Date',
    opponent: 'Opponent',
    ourScore: 'Our score',
    theirScore: 'Their score',
    save: 'Save match',
    saved: 'Match saved.',
    noMatches: 'No matches recorded yet.',
    pickTeam: 'Pick a team',
    upcoming: 'Upcoming',
    cancelled: 'Cancelled',
    required: 'Team, opponent and date are required.',
    bootFail: 'Could not load your data. Try reloading the page.',
    statusLabel: 'Status',
    pendingSync: '{n} record(s) on this device, not synced yet.',
    syncRejected: '{n} record(s) the server refused - open and fix them.',
  },
};

function t(key) {
  return (S[state.locale] && S[state.locale][key]) || key;
}

const api = createApi({
  baseUrl: API_BASE,
  getToken: () => state.token,
  onUnauthorized: () => signOut(),
});

// ------------------------------ offline writes ------------------------------
// Attendance and payments are the two writes a coach makes with no signal: they are kept on the
// device and sent when the connection returns. Nothing else is queued - a queued edit to a player
// or a match would need conflict rules that do not exist yet, and a silent guess is worse than a
// clear "no connection".
const offline = {
  send(kind, payload) {
    if (kind === 'attendance') return api.attendance.bulk(payload.session_id, payload.records);
    if (kind === 'payment') return api.request('POST', '/api/payments', { body: payload });
    return Promise.reject(Object.assign(new Error(`unknown offline operation: ${kind}`), { status: 400 }));
  },
  queue(kind, payload, id) {
    return sendOrQueue({ send: (op) => offline.send(op.kind, op.payload), kind, payload, id });
  },
  flush() {
    return flushOps((op) => offline.send(op.kind, op.payload));
  },
};

async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(API_BASE + path, {
    method,
    headers: {
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(state.token ? { authorization: 'Bearer ' + state.token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error((data && (data.message || data.error)) || 'request failed');
    err.status = res.status;
    err.code = data && data.error;
    throw err;
  }
  return data;
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'onClick') node.addEventListener('click', v);
    else if (k === 'attrs') for (const [a, av] of Object.entries(v)) node.setAttribute(a, av);
    else node[k] = v;
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

// ------------------------------- auth -----------------------------------

function renderLogin(message, kind) {
  document.documentElement.lang = state.locale;
  document.documentElement.dir = dirOf(state.locale);
  const email = el('input', { type: 'email', id: 'login-email', autocomplete: 'username', required: true, dir: 'ltr' });
  const password = el('input', { type: 'password', id: 'login-password', autocomplete: 'current-password', required: true });
  const msg = el('p', { class: 'ptx-login-msg', text: message || '' });
  if (kind) msg.dataset.kind = kind;

  const form = el(
    'form',
    { class: 'ptx-login-card' },
    el(
      'div',
      { class: 'ptx-login-head' },
      el('img', { src: 'assets/img/logo.png', alt: '' }),
      el('div', {}, el('h1', { class: 'ptx-login-title', text: t('appName') }), el('p', { class: 'ptx-login-sub', text: t('signIn') })),
    ),
    el('label', {}, el('span', { text: t('email') }), email),
    el('label', {}, el('span', { text: t('password') }), password),
    msg,
    el('button', { class: 'ptx-btn ptx-btn-primary', type: 'submit', text: t('signInBtn') }),
    // One tap into the demo academy. It is a fixed demo account on the server: this button cannot
    // open a real academy, and the screen says plainly that the data is fake.
    el('div', { class: 'ptx-demo' },
      el('button', {
        class: 'ptx-btn ptx-demo-btn',
        type: 'button',
        text: t('demoEnter'),
        onClick: async (event) => {
          const btn = event.currentTarget;
          btn.disabled = true;
          msg.textContent = '';
          try {
            const out = await call('/api/demo-login', { method: 'POST' });
            state.token = out.token;
            sessionStorage.setItem(TOKEN_KEY, out.token);
            await boot();
          } catch (err) {
            msg.textContent = err.code === 'demo_unavailable' ? t('demoOff') : t('demoFailed');
            msg.dataset.kind = 'err';
          } finally {
            btn.disabled = false;
          }
        },
      }),
      el('p', { class: 'ptx-demo-note', text: t('demoNote') }),
    ),
    el('button', {
      class: 'ptx-login-switch',
      type: 'button',
      text: t('registerCta'),
      onClick: () => renderRegister(),
    }),
    el('button', {
      class: 'ptx-login-switch',
      type: 'button',
      text: t('language'),
      onClick: () => {
        state.locale = state.locale === 'ar' ? 'en' : 'ar';
        localStorage.setItem(LOCALE_KEY, state.locale);
        renderLogin(message, kind);
      },
    }),
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    msg.textContent = '';
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      // A password copied from the vault page can carry a trailing space or newline, and the
      // server then says "wrong password" for a credential that is right. No password here starts
      // or ends with whitespace, so it is trimmed.
      const out = await call('/api/login', { method: 'POST', body: { email: email.value.trim(), password: password.value.trim() } });
      state.token = out.token;
      sessionStorage.setItem(TOKEN_KEY, out.token);
      await boot();
    } catch (err) {
      msg.textContent = err.code === 'invalid_credentials'
        ? t('wrongLogin')
        : err.code === 'network_error'
          ? t('networkError')
          : err.message || t('wrongLogin');
    } finally {
      button.disabled = false;
    }
  });

  document.body.replaceChildren(el('div', { class: 'ptx-login' }, form), buildTag());
  email.focus();
}

// A coach who opens the app for the first time has no account and no URL to guess: this is the
// only way in. POST /api/register creates the academy and returns a session, so the very next call
// (boot -> /api/me) already sees the academy - the user never lands on a "create an academy" state.
function renderRegister(message) {
  document.documentElement.lang = state.locale;
  document.documentElement.dir = dirOf(state.locale);
  const academy = el('input', { type: 'text', id: 'register-academy', required: true });
  const email = el('input', { type: 'email', id: 'register-email', autocomplete: 'username', required: true, dir: 'ltr' });
  const password = el('input', { type: 'password', id: 'register-password', autocomplete: 'new-password', minlength: '12', required: true });
  const msg = el('p', { class: 'ptx-login-msg', text: message || '' });

  const form = el(
    'form',
    { class: 'ptx-login-card' },
    el(
      'div',
      { class: 'ptx-login-head' },
      el('img', { src: 'assets/img/logo.png', alt: '' }),
      el('div', {}, el('h1', { class: 'ptx-login-title', text: t('registerTitle') }), el('p', { class: 'ptx-login-sub', text: t('appName') })),
    ),
    el('label', {}, el('span', { text: t('academyName') }), academy),
    el('label', {}, el('span', { text: t('email') }), email),
    el('label', {}, el('span', { text: t('password') }), password),
    el('p', { class: 'ptx-login-sub', text: t('passwordRule') }),
    msg,
    el('button', { class: 'ptx-btn ptx-btn-primary', type: 'submit', text: t('registerBtn') }),
    el('button', {
      class: 'ptx-login-switch',
      type: 'button',
      text: t('backToLogin'),
      onClick: () => renderLogin(),
    }),
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    msg.textContent = '';
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const out = await call('/api/register', {
        method: 'POST',
        body: { academy: academy.value.trim(), email: email.value.trim(), password: password.value },
      });
      state.token = out.token;
      sessionStorage.setItem(TOKEN_KEY, out.token);
      await boot();               // boot reads /api/me, which already carries the new academy
    } catch (err) {
      msg.textContent = err.code === 'email_taken' ? t('wrongLogin') : (err.message || t('registerFailed'));
    } finally {
      button.disabled = false;
    }
  });

  document.body.replaceChildren(el('div', { class: 'ptx-login' }, form), buildTag());
  academy.focus();
}

function signOut() {
  state.token = null;
  state.me = null;
  sessionStorage.removeItem(TOKEN_KEY);
  if (state.screen && state.screen.destroy) state.screen.destroy();
  state.screen = null;
  renderLogin();
}

// ------------------------------- screens --------------------------------

// The shell's own screen for fixtures and results. It is not part of the core module because the
// games module owns box scores and reports; this is the one screen the shell has to provide to
// finish the day-to-day loop (a match result that then shows on the dashboard).
function mountMatches(host) {
  const wrap = el('div', { class: 'ptx-matches' });
  const msg = el('p', { class: 'ptx-matches-msg', text: '' });
  const listBox = el('div', { class: 'ptx-matches-card' });
  let teams = [];

  const teamSelect = el('select', { id: 'match-team' });
  const date = el('input', { type: 'date', id: 'match-date', value: new Date().toISOString().slice(0, 10) });
  const opponent = el('input', { type: 'text', id: 'match-opponent' });
  const our = el('input', { type: 'number', id: 'match-our', min: '0', value: '0', dir: 'ltr' });
  const their = el('input', { type: 'number', id: 'match-their', min: '0', value: '0', dir: 'ltr' });

  const form = el(
    'form',
    { class: 'ptx-matches-card' },
    el('h2', { text: t('newMatch') }),
    el(
      'div',
      { class: 'ptx-matches-grid' },
      el('label', {}, el('span', { text: t('team') }), teamSelect),
      el('label', {}, el('span', { text: t('date') }), date),
      el('label', {}, el('span', { text: t('opponent') }), opponent),
      el('label', {}, el('span', { text: t('ourScore') }), our),
      el('label', {}, el('span', { text: t('theirScore') }), their),
    ),
    msg,
    el('button', { class: 'ptx-btn ptx-btn-primary', type: 'submit', text: t('save') }),
  );

  async function load() {
    const [teamRows, gameRows] = await Promise.all([
      api.teams.list(),
      call('/api/matches?select=*&order=date.desc&limit=50'),
    ]);
    teams = teamRows;
    teamSelect.replaceChildren(el('option', { value: '', text: t('pickTeam') }), ...teams.map((team) => el('option', { value: team.id, text: team.name })));
    const rows = (gameRows || []).map((g) => {
      const team = teams.find((x) => x.id === g.team_id);
      return el(
        'tr',
        {},
        el('td', { class: 'ptx-num', text: g.date }),
        el('td', { text: team ? team.name : '-' }),
        el('td', { text: g.opponent }),
        // One left-to-right island: in Arabic the two numbers would otherwise be laid out
        // right to left and the result would read backwards.
        el('td', { class: 'ptx-num' }, el('bdi', { class: 'ptx-score-sm', attrs: { dir: 'ltr' }, text: `${g.our_score} - ${g.their_score}` })),
        // never print the raw enum: a coach reads a word, not "final". A played match shows its
        // score and no status at all - whether it has been played is a fact about its time.
        el('td', { text: g.status === 'cancelled' ? t('cancelled') : g.status === 'scheduled' ? t('upcoming') : '' }),
      );
    });
    listBox.replaceChildren(
      el('h2', { text: t('matches') }),
      rows.length
        ? el(
            'table',
            {},
            el('thead', {}, el('tr', {}, ...[t('date'), t('team'), t('opponent'), t('ourScore'), t('statusLabel')].map((h) => el('th', { text: h })))),
            el('tbody', {}, ...rows),
          )
        : el('p', { class: 'ptx-matches-empty', text: t('noMatches') }),
    );
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    msg.textContent = '';
    if (!teamSelect.value || !opponent.value.trim() || !date.value) {
      msg.textContent = t('required');
      return;
    }
    try {
      await call('/api/matches', {
        method: 'POST',
        body: {
          team_id: teamSelect.value,
          date: date.value,
          opponent: opponent.value.trim(),
          our_score: Number(our.value || 0),
          their_score: Number(their.value || 0),
          status: 'final',
        },
      });
      msg.textContent = t('saved');
      msg.dataset.kind = 'ok';
      opponent.value = '';
      our.value = '0';
      their.value = '0';
      await load();
      if (state.active === 'matches') go('matches');
    } catch (err) {
      msg.textContent = err.message;
    }
  });

  wrap.append(form, listBox);
  host.append(wrap);
  load().catch((err) => {
    msg.textContent = err.message;
  });

  return { destroy() {} };
}

function screenById(id) {
  const core = moduleById(id);
  if (core) return core;
  if (id === 'matches') {
    return { id: 'matches', titleKey: null, mount: (host) => mountMatches(host) };
  }
  return null;
}

const NAV = () => [...modules.map((m) => ({ id: m.id, title: translate(state.locale, m.titleKey) })), { id: 'matches', title: t('matches') }];

// How many writes are still on the device, said plainly. A coach must never wonder whether the
// attendance he took on the court was sent.
async function paintSync() {
  if (!state.syncChip) return;
  const n = await pendingCount();
  if (!n) {
    state.syncChip.textContent = '';
    state.syncChip.dataset.state = '';
    return;
  }
  state.syncChip.textContent = t('pendingSync').replace('{n}', String(n));
  state.syncChip.dataset.state = 'pending';
}

async function syncNow() {
  if (!state.token) return;
  try {
    const result = await offline.flush();
    if (state.syncChip && result.rejected.length) {
      state.syncChip.textContent = t('syncRejected').replace('{n}', String(result.rejected.length));
      state.syncChip.dataset.state = 'rejected';
      return;
    }
    await paintSync();
  } catch {
    await paintSync();
  }
}

function renderApp() {
  document.documentElement.lang = state.locale;
  document.documentElement.dir = dirOf(state.locale);

  const host = el('main', { class: 'ptx-screen', id: 'pt-screen' });
  // ---- the drawer ---------------------------------------------------------------------------
  // The dashboard opens clean. Everything else lives in a drawer that slides in from the side the
  // language reads from: a round hamburger at the top, the dashboard dimmed behind it, one row per
  // screen with an icon and a label, the open screen marked, and the account actions folded under
  // «المزيد» so the list of screens stays short.
  const GROUPS = () => [
    { title: t('groupTeam'), items: ['teams', 'players'] },
    { title: t('groupTraining'), items: ['courts', 'trainings', 'practice', 'attendance', 'evaluations'] },
    { title: t('groupGames'), items: ['matches'] },
  ];

  const titleOf = (id) => (NAV().find((item) => item.id === id) || {}).title || id;
  const iconOf = (id) => (moduleById(id) && moduleById(id).icon) || (id === 'matches' ? 'chart' : 'grid');

  let drawerOpen = false;
  const drawerBody = el('div', { class: 'ptx-drawer-body' });
  const drawer = el('aside', {
    class: 'ptx-drawer',
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('menuTitle'), hidden: 'hidden' },
  }, drawerBody);
  const scrim = el('div', { class: 'ptx-scrim', onClick: () => setDrawer(false) });

  const menuBtn = el('button', {
    class: 'ptx-menu-btn',
    type: 'button',
    attrs: { 'aria-label': t('menuTitle'), 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: t('menuTitle') },
    onClick: () => setDrawer(true),
  }, icon('menu', 20));

  function setDrawer(open) {
    drawerOpen = open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.classList.toggle('ptx-drawer-open', open);
    if (open) {
      drawer.removeAttribute('hidden');
      scrim.removeAttribute('hidden');
      // the panel starts off-canvas, so the slide is one frame behind the unhide
      requestAnimationFrame(() => {
        drawer.classList.add('is-open');
        scrim.classList.add('is-open');
      });
      const closeBtn = drawer.querySelector('.ptx-drawer-close');
      if (closeBtn) closeBtn.focus();
      return;
    }
    drawer.classList.remove('is-open');
    scrim.classList.remove('is-open');
    // hidden is what actually takes it out of the page: a phone never keeps a closed drawer in flow
    const hide = () => {
      drawer.setAttribute('hidden', 'hidden');
      scrim.setAttribute('hidden', 'hidden');
    };
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) hide();
    else setTimeout(hide, 240);
    if (document.activeElement && drawer.contains(document.activeElement)) menuBtn.focus();
  }

  function drawerRow(id) {
    const active = id === state.active;
    return el('button', {
      class: `ptx-drawer-row${active ? ' is-active' : ''}`,
      type: 'button',
      attrs: { 'aria-current': active ? 'page' : 'false' },
      onClick: () => {
        setDrawer(false);
        go(id);
      },
    }, icon(iconOf(id), 18), el('span', { text: titleOf(id) }));
  }

  function paintDrawer() {
    const account = el('div', { class: 'ptx-drawer-account', attrs: { hidden: 'hidden' } });
    const moreRow = el('button', {
      class: 'ptx-drawer-row ptx-drawer-expand',
      type: 'button',
      attrs: { 'aria-expanded': 'false' },
      onClick: () => {
        const open = moreRow.getAttribute('aria-expanded') !== 'true';
        moreRow.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) account.removeAttribute('hidden');
        else account.setAttribute('hidden', 'hidden');
      },
    }, icon('chevron', 18), el('span', { text: t('moreNav') }));

    drawerBody.replaceChildren(
      el(
        'div',
        { class: 'ptx-drawer-head' },
        el(
          'div',
          { class: 'ptx-drawer-brand' },
          el('img', { src: 'assets/img/logo.png', alt: '' }),
          el(
            'div',
            { class: 'ptx-drawer-brand-text' },
            el('strong', { text: t('appName') }),
            state.me && state.me.academy ? el('small', { text: state.me.academy.name }) : null,
            state.me ? el('small', { text: state.me.email, attrs: { dir: 'ltr' } }) : null,
          ),
        ),
        el(
          'button',
          { class: 'ptx-drawer-close', type: 'button', attrs: { 'aria-label': t('closeMenu'), title: t('closeMenu') }, onClick: () => setDrawer(false) },
          icon('close', 18),
        ),
      ),
      drawerRow('dashboard'),
      ...GROUPS().map((group) =>
        el(
          'div',
          { class: 'ptx-drawer-group' },
          el('div', { class: 'ptx-drawer-group-title', text: group.title }),
          ...group.items.map(drawerRow),
        ),
      ),
      moreRow,
      account,
    );

    account.replaceChildren(
      el(
        'button',
        {
          class: 'ptx-drawer-row',
          type: 'button',
          onClick: () => {
            state.locale = state.locale === 'ar' ? 'en' : 'ar';
            localStorage.setItem(LOCALE_KEY, state.locale);
            setDrawer(false);
            renderApp();
          },
        },
        icon('globe', 18),
        el('span', { text: t('language') }),
      ),
      el(
        'button',
        { class: 'ptx-drawer-row', type: 'button', onClick: () => { setDrawer(false); signOut(); } },
        icon('logout', 18),
        el('span', { text: t('signOut') }),
      ),
    );
  }

  // Escape closes the drawer; focus starts inside it, so one listener on the panel is enough.
  drawer.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setDrawer(false);
    }
  });

  const header = el(
    'header',
    { class: 'ptx-header' },
    menuBtn,
    el(
      'div',
      { class: 'ptx-brand' },
      el('img', { src: 'assets/img/logo.png', alt: '' }),
      el(
        'div',
        { class: 'ptx-brand-text' },
        el('span', { text: t('appName') }),
        // the academy this session belongs to, on every screen: after sign-up a coach must see the
        // academy that already exists with his name on it, not only an empty state.
        state.me && state.me.academy ? el('span', { class: 'ptx-brand-academy', text: state.me.academy.name }) : null,
      ),
    ),
    el(
      'div',
      { class: 'ptx-right' },
      el('span', { class: 'ptx-sync', attrs: { role: 'status', 'aria-live': 'polite' } }),
    ),
  );

  document.body.replaceChildren(el('div', { class: 'ptx-shell' }, header, host), scrim, drawer, buildTag());
  paintDrawer();
  state.syncChip = document.querySelector('.ptx-sync');
  paintSync();

  function go(id, nextParams) {
    const screen = screenById(id);
    if (!screen) return;
    if (drawerOpen) setDrawer(false);
    if (state.screen && state.screen.destroy) state.screen.destroy();
    state.active = id;
    if (location.hash !== `#${id}`) history.replaceState(null, '', `#${id}`);
    paintDrawer();
    host.replaceChildren();
    state.screen = screen.mount(host, {
      api,
      me: state.me,
      locale: state.locale,
      params: nextParams || null,
      onNavigate: go,
      offline,
    });
  }

  state.go = go;
  if (!screenById(state.active)) state.active = 'dashboard';
  go(state.active);
}

// -------------------------------- boot ----------------------------------

async function boot() {
  if (!state.token) {
    renderLogin();
    return;
  }
  try {
    const me = await api.me();
    state.me = me;
    if (!me || !me.role) {
      renderLogin(t('noAcademy'));
      return;
    }
    renderApp();
    syncNow();
  } catch (err) {
    if (err && err.status === 401) {
      signOut();
      return;
    }
    renderLogin(t('bootFail') + (err && err.message ? ` (${err.message})` : ''));
  }
}

window.addEventListener('hashchange', () => {
  const id = (location.hash || '').replace('#', '');
  if (id && id !== state.active && state.go) state.go(id);
});

// The app is installable and opens offline: the worker caches the shell and the screens already
// used, and never caches data.
if ('serviceWorker' in navigator) {
  // A page that loaded under the previous worker reloads once when the new one takes over, so the
  // coach sees the build that was just deployed rather than the one in their cache.
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    // ask for the new worker now instead of waiting for the browser's own check
    reg.update().catch(() => {});
  }).catch(() => {});
}

// Nothing decorative keeps running while the coach is in another app: the dashboard's ball and any
// other moving piece stop with the tab and pick up where they were when it comes back.
document.addEventListener('visibilitychange', () => {
  document.documentElement.classList.toggle('tab-hidden', document.visibilityState === 'hidden');
});

// A queued write goes out as soon as the phone has a connection again.
window.addEventListener('online', () => syncNow());

boot();
