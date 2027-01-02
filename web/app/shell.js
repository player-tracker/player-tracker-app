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
import { directFetch } from './direct.js';

// ---- the build this page is running -------------------------------------------------------
// A returning visitor can hold an old worker, an old cache or an old font for days: iOS keeps a
// home-screen app's worker until it decides otherwise, and a cache-first font entry outlives the
// deploy that replaced it. This file is the one thing that is always current, because the worker
// serves the shell network-first. So the build is stamped here, and a browser that last ran a
// different stamp drops its worker and its caches and loads once more. Nobody clears anything by
// hand, and a phone that has been asleep for a week catches up on its first load.
const BUILD = 'pt-build-p2';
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

const BUILD_TAG = 'p2';

const params = new URLSearchParams(location.search);
// Where the API lives.
//
// The app runs in two places. On the Render service the API serves this page, so the base is empty
// and every call is same-origin. On the static copy (GitHub Pages) there is no API at all: the page
// is only files, so the base has to point at the service. ?api= wins, then a base stored on this
// origin, then the service itself - and only on a *.github.io host, so a local checkout still
// defaults to same-origin.
const STATIC_HOST_API = 'https://player-tracker-wjbg.onrender.com';
// github.io serves the app; the githack host serves the same files from a branch, which is how a
// phase is reviewed before it is merged. Both are static: no API of their own.
const onStaticHost = /(^|\.)github\.io$|(^|\.)githack\.com$/i.test(location.hostname);
// On the static copy the browser talks to the database itself (see direct.js). On the service the
// page is served by the same origin that answers /api, and its CSP allows only that origin, so the
// direct path stays off there.
const USE_DIRECT = onStaticHost;
const API_BASE = (params.get('api') || localStorage.getItem('pt.api') || (onStaticHost ? STATIC_HOST_API : '')).replace(/\/$/, '');
const TOKEN_KEY = 'pt.token';
const LOCALE_KEY = 'pt.locale';

// The token lives in session storage so a reload keeps the session and closing the tab ends it.
// A WebView can refuse that storage (some OEM builds, privacy modes): the token then lives in memory
// only, and a sign-in that worked must never be reported as a failure because the store refused it.
const tokenStore = {
  get() { try { return sessionStorage.getItem(TOKEN_KEY); } catch (err) { return null; } },
  set(value) { try { sessionStorage.setItem(TOKEN_KEY, value); } catch (err) { /* memory only */ } },
  clear() { try { sessionStorage.removeItem(TOKEN_KEY); } catch (err) { /* nothing stored */ } },
};

const state = {
  token: tokenStore.get(),
  me: null,
  locale: localStorage.getItem(LOCALE_KEY) === 'en' ? 'en' : 'ar',
  active: (location.hash || '').replace('#', '') || 'dashboard',
  screen: null,
};

// Shell-owned strings. Module strings live in each module's i18n.
const S = {
  ar: {
    appName: 'HOOPMOVA',
    waking: 'بنشغّل الخدمة… لحظة.',
    signingIn: 'بندخل…',
    moreNav: 'المزيد',
    menuTitle: 'القائمة',
    closeMenu: 'إغلاق القائمة',
    groupTeam: 'الفريق',
    groupTraining: 'التدريب والملعب',
    groupGames: 'المباريات',
    groupMoney: 'الحسابات',
    academyRename: 'اسم الأكاديمية',
    about: 'حول التطبيق',
    'about.version': 'الإصدار',
    'about.build': 'بصمة البناء',
    'about.fonts': 'الخطوط',
    'about.fontsBody': 'Milan Display للعناوين، وAlmarai للنصوص والأزرار. الاتنين مستضافين جوه التطبيق، فمفيش نداء لأي سيرفر خطوط.',
    'about.data': 'البيانات',
    'about.dataBody': 'بيانات الأكاديمية محفوظة على Supabase، والتطبيق بيكلمها مباشرة من المتصفح.',
    'about.rights': 'العلامة والتصميم ملك أكاديمية HOOPMOVA.',
    academyRenameAsk: 'اسم الأكاديمية الجديد',
    academyRenameFailed: 'مش قادر أغيّر الاسم دلوقتي.',
    themeDark: 'الوضع الليلي',
    themeLight: 'الوضع النهاري',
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
    notif: 'التغييرات',
    notifTitle: 'آخر التغييرات',
    notifEmpty: 'مفيش تغييرات لسه.',
    notifMark: 'علّم الكل كمقروء',
    notifFailed: 'مش قادر أحمّل التغييرات دلوقتي.',
    notifNew: '{n} جديد',
    notifNow: 'دلوقتي',
    notifMinAgo: 'قبل {n} دقيقة',
    notifHourAgo: 'قبل {n} ساعة',
    notifDayAgo: 'قبل {n} يوم',
    'act.INSERT': 'إضافة',
    'act.UPDATE': 'تعديل',
    'act.DELETE': 'حذف',
    'ent.teams': 'فريق',
    'ent.players': 'لاعب',
    'ent.sessions': 'حصة',
    'ent.session_parts': 'جزء حصة',
    'ent.attendance': 'حضور',
    'ent.evaluations': 'تقييم',
    'ent.games': 'مباراة',
    'ent.game_stats': 'إحصائية',
    'ent.invoices': 'فاتورة',
    'ent.payments': 'دفعة',
    'ent.members': 'عضو',
    'ent.guardian_consents': 'موافقة',
    'ent.courts': 'ملعب',
    'ent.team_coaches': 'مدرب فريق',
  },
  en: {
    appName: 'HOOPMOVA',
    waking: 'Starting the service… one moment.',
    signingIn: 'Signing in…',
    moreNav: 'More',
    menuTitle: 'Menu',
    about: 'About the app',
    'about.version': 'Version',
    'about.build': 'Build',
    'about.fonts': 'Fonts',
    'about.fontsBody': 'Milan Display for headings, Almarai for text and buttons. Both are bundled with the app, so no font server is ever called.',
    'about.data': 'Data',
    'about.dataBody': 'Academy data lives in Supabase, and the app talks to it straight from the browser.',
    'about.rights': 'The brand and the design belong to the HOOPMOVA academy.',
    closeMenu: 'Close menu',
    groupTeam: 'Team',
    groupTraining: 'Training and court',
    groupGames: 'Games',
    groupMoney: 'Accounts',
    academyRename: 'Academy name',
    academyRenameAsk: 'The new academy name',
    academyRenameFailed: 'The name could not be changed.',
    themeDark: 'Dark mode',
    themeLight: 'Light mode',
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
    notif: 'Changes',
    notifTitle: 'Recent changes',
    notifEmpty: 'No changes yet.',
    notifMark: 'Mark all as read',
    notifFailed: 'Could not load the changes right now.',
    notifNew: '{n} new',
    notifNow: 'just now',
    notifMinAgo: '{n}m ago',
    notifHourAgo: '{n}h ago',
    notifDayAgo: '{n}d ago',
    'act.INSERT': 'added',
    'act.UPDATE': 'updated',
    'act.DELETE': 'deleted',
    'ent.teams': 'Team',
    'ent.players': 'Player',
    'ent.sessions': 'Session',
    'ent.session_parts': 'Session part',
    'ent.attendance': 'Attendance',
    'ent.evaluations': 'Evaluation',
    'ent.games': 'Match',
    'ent.game_stats': 'Box score line',
    'ent.invoices': 'Invoice',
    'ent.payments': 'Payment',
    'ent.members': 'Member',
    'ent.guardian_consents': 'Consent',
    'ent.courts': 'Court',
    'ent.team_coaches': 'Team coach',
  },
};

function t(key) {
  return (S[state.locale] && S[state.locale][key]) || key;
}

const api = createApi({
  baseUrl: API_BASE,
  getToken: () => state.token,
  onUnauthorized: () => signOut(),
  fetchImpl: wakeFetch,
  // a read may wait two minutes for a sleeping instance to wake (see wakeFetch below)
  timeoutMs: 120000,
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
  const res = await wakeFetch(API_BASE + path, {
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

// ---- a sleeping server is not a broken app ---------------------------------------------------
// The API runs on a free instance: it sleeps when nothing has touched it for fifteen minutes and
// takes about a minute to wake. A phone that opens the app at that moment used to get a dead
// ERR_TIMED_OUT page or an "offline" answer for a server that was only still starting.
//
// Now a request that fails at the network level is retried for about a minute while the app says
// what is happening, and the service worker opens the cached shell instead of waiting for a page
// that will not come in time. Only requests that are safe to send twice are retried: reads, and
// the sign-in calls. A write is never retried here - a second POST could book a payment twice.
// Render's free instance takes about 50-60 seconds to wake, so the budget has to outlast that with
// room to spare: the delays below add up to ~117 seconds across nine attempts. A read also gets a
// two-minute ceiling from createApi (see the api = createApi({...}) call below), because a GET is
// cut off at its own timeout and a 45-second cut-off would give up while the server is still coming
// up. A write is still never retried.
const WAKE_DELAYS_MS = [0, 2000, 4000, 8000, 12000, 16000, 20000, 25000, 30000];
// A request that is still waiting after this long is not a dead screen: say what is happening.
const WAKE_NOTICE_AFTER_MS = 8000;
const WAKE_SAFE_WRITES = [/^\/api\/health$/, /^\/api\/login$/, /^\/api\/demo-login$/, /^\/api\/register$/];

function apiPathOf(input) {
  const raw = typeof input === 'string' ? input : (input && input.url) || '';
  try { return new URL(raw, location.origin).pathname; } catch (err) { return String(raw); }
}

function safeToRetry(input, init) {
  const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return true;
  const path = apiPathOf(input);
  return WAKE_SAFE_WRITES.some((re) => re.test(path));
}

let wakeNotice = null;

function showWakeNotice() {
  if (USE_DIRECT || wakeNotice || !document.body) return;
  const dir = document.documentElement.getAttribute('dir') || 'rtl';
  const box = el('div', { id: 'pt-wake', attrs: { role: 'status', 'aria-live': 'polite', dir } });
  box.style.cssText = 'position:fixed;inset-inline:0;bottom:18px;z-index:9999;display:flex;justify-content:center;pointer-events:none;';
  const card = el('div', {});
  card.style.cssText = 'display:flex;align-items:center;gap:10px;background:#0B1425;color:#fff;padding:10px 16px;border-radius:999px;font:600 13px/1.3 Almarai,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);max-width:92vw;';
  const dot = el('span', {});
  dot.style.cssText = 'width:10px;height:10px;border-radius:50%;background:#FF7A00;flex:0 0 auto;';
  card.append(dot, el('span', { text: t('waking') }));
  box.append(card);
  document.body.append(box);
  wakeNotice = box;
}

function hideWakeNotice() {
  if (!wakeNotice) return;
  wakeNotice.remove();
  wakeNotice = null;
}

async function wakeFetch(input, init = {}) {
  if (USE_DIRECT) {
    // Answered from the database in the browser: no service, no wake, no wait.
    try {
      const direct = await directFetch(input, init, { token: () => state.token });
      if (direct) return direct;
    } catch (err) {
      return new Response(JSON.stringify({ error: 'network_error', message: 'no connection' }), {
        status: 503,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    // What is left still belongs to the service (billing, export, the schedule engine). One attempt:
    // a coach must get an honest "no connection" in a second, not a two minute wait.
    return fetch(input, init);
  }
  const delays = safeToRetry(input, init) ? WAKE_DELAYS_MS : [0];
  let lastError = null;
  // an attempt can sit there for a minute without failing, so the strip is on a timer rather than
  // only on a failed attempt: the coach sees the app is waiting, not a screen that did nothing
  const slow = setTimeout(showWakeNotice, WAKE_NOTICE_AFTER_MS);
  try {
    for (let attempt = 0; attempt < delays.length; attempt += 1) {
      if (delays[attempt]) await new Promise((done) => setTimeout(done, delays[attempt]));
      try {
        const res = await fetch(input, init);
        // the platform answers 502/503 while an instance is coming up: that is a wake, not a failure
        const platformWaking = res.status === 502 || res.status === 503;
        if (platformWaking && attempt < delays.length - 1) {
          lastError = new Error('service waking');
          showWakeNotice();
          continue;
        }
        hideWakeNotice();
        return res;
      } catch (err) {
        if (err && err.name === 'AbortError') throw err; // the caller's own ceiling: not ours to retry
        lastError = err;
        if (attempt < delays.length - 1) showWakeNotice();
      }
    }
    throw lastError || new Error('network request failed');
  } finally {
    clearTimeout(slow);
    hideWakeNotice();
  }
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

// The identity, as drawn: the mark, the wordmark and the tagline, one file per surface.
// Two facts decide which file: the surface (navy header, white login card) and the reading
// direction (in Arabic the mark sits to the right of the wordmark, in English to the left), so
// there is an RTL cut of each. Pure paths: nothing here needs a font at runtime.
function lockup(surface = 'light', height = 30, { tagline = false } = {}) {
  // The full lockup: mark, wordmark and the tagline drawn as one file, cut for the reading
  // direction. Used where the identity introduces the app (login, register, drawer); the header
  // itself stays mark plus wordmark so the bar does not grow.
  if (tagline) {
    const ar = state.locale === 'ar';
    const full = el('img', {
      class: 'ptx-lockup-full',
      src: `assets/img/brand/hoopmova-lockup-${ar ? 'ar-' : ''}on-${surface}.svg?v=5`,
      alt: ar ? 'HOOPMOVA — هندسة اللعبة' : 'HOOPMOVA — ENGINEERING THE GAME.',
    });
    full.style.height = `${height}px`;
    full.style.width = 'auto';
    return full;
  }
  // The mark is the drawn SVG and it moves: the file carries its own CSS and stops itself when the
  // device asks for reduced motion. The wordmark beside it is the drawn one, cut from the lockup so
  // nothing here depends on a font. Inline order is the reading order, so Arabic puts the mark on
  // the right and English on the left without a second layout.
  const mark = el('img', {
    class: 'ptx-lockup-mark',
    src: 'assets/img/brand/hoopmova-mark-loop.svg?v=5',
    alt: 'HOOPMOVA',
  });
  mark.style.height = `${height}px`;
  mark.style.width = 'auto';
  const word = el('img', {
    class: 'ptx-lockup-word',
    src: `assets/img/brand/hoopmova-name-on-${surface}.svg?v=5`,
    alt: '',
  });
  word.style.height = `${Math.round(height * 0.52)}px`;
  word.style.width = 'auto';
  return el('span', { class: 'ptx-lockup' }, mark, word);
}

// ------------------------------- auth -----------------------------------

// ---- the theme ------------------------------------------------------------------------------
// Light is the default and dark is a real choice, remembered with the account (members.theme) and
// cached on the device so a returning visitor paints in the right colours before the API answers.
const THEME_KEY = 'pt.theme';

function applyTheme(theme, { remember = true } = {}) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'dark' ? '#06182d' : '#ffffff');
  if (remember) { try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* private mode */ } }
  return next;
}

function storedTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch (err) { return 'light'; }
}

// before anything is painted: a device that chose dark last time should not flash white first
applyTheme(storedTheme(), { remember: false });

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
      el('div', {}, el('h1', { class: 'ptx-login-title' }, lockup('light', 46, { tagline: true })), el('p', { class: 'ptx-login-sub', text: t('signIn') })),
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
          // Never `disabled`: a button that goes grey and stays grey while a sleeping server wakes
          // reads as a broken app. It keeps its look, says what it is doing, and stays tappable.
          if (btn.dataset.busy === '1') return;
          btn.dataset.busy = '1';
          const label = btn.textContent;
          btn.textContent = t('signingIn');
          msg.textContent = '';
          // a second tap after ten seconds is allowed: the first attempt may be waiting on a wake
          const release = setTimeout(() => { btn.dataset.busy = ''; }, 10000);
          try {
            const out = await call('/api/demo-login', { method: 'POST' });
            state.token = out.token;
            tokenStore.set(out.token);
            await boot();
          } catch (err) {
            msg.textContent = err.code === 'demo_unavailable'
              ? t('demoOff')
              : t('demoFailed') + (err.status ? ' (' + err.status + ')' : '');
            msg.dataset.kind = 'err';
          } finally {
            clearTimeout(release);
            btn.dataset.busy = '';
            btn.textContent = label;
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
    const button = form.querySelector('button[type="submit"]');
    if (button.dataset.busy === '1') return;
    button.dataset.busy = '1';
    const buttonLabel = button.textContent;
    button.textContent = t('signingIn');
    const release = setTimeout(() => { button.dataset.busy = ''; }, 10000);
    msg.textContent = '';
    try {
      // A password copied from the vault page can carry a trailing space or newline, and the
      // server then says "wrong password" for a credential that is right. No password here starts
      // or ends with whitespace, so it is trimmed.
      const out = await call('/api/login', { method: 'POST', body: { email: email.value.trim(), password: password.value.trim() } });
      state.token = out.token;
      tokenStore.set(out.token);
      await boot();
    } catch (err) {
      msg.textContent = err.code === 'invalid_credentials'
        ? t('wrongLogin')
        : err.code === 'network_error'
          ? t('networkError')
          : err.message || t('wrongLogin');
    } finally {
      clearTimeout(release);
      button.dataset.busy = '';
      button.textContent = buttonLabel;
    }
  });

  document.body.replaceChildren(el('div', { class: 'ptx-login' }, form));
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
      el('div', {}, el('h1', { class: 'ptx-login-title', text: t('registerTitle') }), el('p', { class: 'ptx-login-sub' }, lockup('light', 30, { tagline: true }))),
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
    const button = form.querySelector('button[type="submit"]');
    if (button.dataset.busy === '1') return;
    button.dataset.busy = '1';
    const buttonLabel = button.textContent;
    button.textContent = t('signingIn');
    const release = setTimeout(() => { button.dataset.busy = ''; }, 10000);
    msg.textContent = '';
    try {
      const out = await call('/api/register', {
        method: 'POST',
        body: { academy: academy.value.trim(), email: email.value.trim(), password: password.value },
      });
      state.token = out.token;
      tokenStore.set(out.token);
      await boot();               // boot reads /api/me, which already carries the new academy
    } catch (err) {
      msg.textContent = err.code === 'email_taken' ? t('wrongLogin') : (err.message || t('registerFailed'));
    } finally {
      clearTimeout(release);
      button.dataset.busy = '';
      button.textContent = buttonLabel;
    }
  });

  document.body.replaceChildren(el('div', { class: 'ptx-login' }, form));
  academy.focus();
}

function signOut() {
  state.token = null;
  state.me = null;
  tokenStore.clear();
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

// ---- about --------------------------------------------------------------------------------
// The version used to sit as a fixed stamp in the corner of every screen, which is a debug label
// a coach should never have to read. It lives here now, next to what the app actually is.
function mountAbout(host) {
  const row = (label, value) =>
    el(
      'div',
      { class: 'ptx-about-row' },
      el('span', { class: 'ptx-about-label', text: label }),
      el('span', { class: 'ptx-about-value', text: value, attrs: { dir: 'ltr' } }),
    );

  host.append(
    el(
      'div',
      { class: 'ptx-about' },
      el('div', { class: 'ptx-about-brand' }, lockup('light', 40, { tagline: true })),
      el(
        'section',
        { class: 'ptc-card' },
        el('h1', { class: 'ptc-h1', text: t('about') }),
        row(t('about.version'), BUILD_TAG),
        row(t('about.build'), BUILD),
        el('h2', { text: t('about.fonts') }),
        el('p', { class: 'ptc-muted', text: t('about.fontsBody') }),
        el('h2', { text: t('about.data') }),
        el('p', { class: 'ptc-muted', text: t('about.dataBody') }),
        el('p', { class: 'ptc-muted', text: t('about.rights') }),
      ),
    ),
  );
  return { destroy() {} };
}

function screenById(id) {
  const core = moduleById(id);
  if (core) return core;
  if (id === 'matches') {
    return { id: 'matches', titleKey: null, mount: (host) => mountMatches(host) };
  }
  if (id === 'about') {
    return { id: 'about', titleKey: null, mount: (host) => mountAbout(host) };
  }
  return null;
}

const NAV = () => [
  ...modules.map((m) => ({ id: m.id, title: translate(state.locale, m.titleKey) })),
  { id: 'matches', title: t('matches') },
  { id: 'about', title: t('about') },
];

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
    { title: t('groupTeam'), items: ['teams', 'players', 'branches'] },
    { title: t('groupTraining'), items: ['courts', 'trainings', 'practice', 'attendance', 'evaluations'] },
    { title: t('groupGames'), items: ['matches'] },
    { title: t('groupMoney'), items: ['money'] },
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
          lockup('light', 34, { tagline: true }),
          el(
            'div',
            { class: 'ptx-drawer-brand-text' },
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
      drawerRow('about'),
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
      // Light or dark, per person: the row says what it will switch to, not what is on.
      el(
        'button',
        {
          class: 'ptx-drawer-row',
          type: 'button',
          onClick: async () => {
            const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
            const next = applyTheme(current === 'dark' ? 'light' : 'dark');
            setDrawer(false);
            try { await call('/api/theme', { method: 'PATCH', body: { theme: next } }); } catch (err) { /* the device keeps it */ }
          },
        },
        icon('globe', 18),
        el('span', { text: document.documentElement.getAttribute('data-theme') === 'dark' ? t('themeLight') : t('themeDark') }),
      ),
      // The academy's name is written once at sign-up; this is where its owner fixes it later.
      state.me && state.me.academy ? el(
        'button',
        {
          class: 'ptx-drawer-row',
          type: 'button',
          onClick: async () => {
            const next = prompt(t('academyRenameAsk'), state.me.academy.name);
            if (!next || !next.trim() || next.trim() === state.me.academy.name) return;
            try {
              const updated = await call('/api/academy', { method: 'PATCH', body: { name: next.trim() } });
              state.me.academy.name = updated.name;
              setDrawer(false);
              renderApp();
            } catch (err) {
              alert(err.message || t('academyRenameFailed'));
            }
          },
        },
        icon('edit', 18),
        el('span', { text: t('academyRename') }),
      ) : null,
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

  // ---- changes: the audit log, in the header ---------------------------------------------------
  // Every write in the academy leaves a row in audit_log, and the database lets the owner read it.
  // The bell lists the newest rows and counts the ones that arrived since this device last looked.
  // Nothing is pushed and nothing leaves the app. A user the database refuses (a coach, a parent)
  // gets a 403, and then the bell is not in the page at all: no bell that opens onto a refusal.
  const NOTIF_KEY = 'pt.notif.seen';
  const notif = { rows: [], allowed: false, open: false, failed: false };

  function notifSeen() {
    try { return localStorage.getItem(NOTIF_KEY) || ''; } catch (err) { return ''; }
  }
  function notifStamp(row) {
    return (row && row.created_at) || '';
  }
  function notifUnread() {
    const seen = notifSeen();
    return notif.rows.filter((r) => notifStamp(r) > seen).length;
  }
  // A change said in words, never as the database's own word for it: "Player added", not "INSERT".
  function notifLine(row) {
    const act = t('act.' + String(row.action || '').toUpperCase());
    const ent = t('ent.' + String(row.entity || ''));
    if (act.startsWith('act.') || ent.startsWith('ent.')) return String(row.entity || '');
    return state.locale === 'ar' ? `${act} ${ent}` : `${ent} ${act}`;
  }
  function notifWhen(row) {
    const at = Date.parse(notifStamp(row));
    if (!at) return '';
    const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
    if (mins < 1) return t('notifNow');
    if (mins < 60) return t('notifMinAgo').replace('{n}', String(mins));
    const hours = Math.round(mins / 60);
    if (hours < 24) return t('notifHourAgo').replace('{n}', String(hours));
    return t('notifDayAgo').replace('{n}', String(Math.round(hours / 24)));
  }

  const bellBadge = el('span', { class: 'ptx-bell-badge', attrs: { hidden: 'hidden' } });
  const notifBody = el('div', { class: 'ptx-notif-body' });
  const notifPanel = el(
    'div',
    { class: 'ptx-notif', attrs: { hidden: 'hidden', role: 'dialog', 'aria-label': t('notifTitle') } },
    el(
      'div',
      { class: 'ptx-notif-head' },
      el('strong', { text: t('notifTitle') }),
      el('button', { class: 'ptx-notif-mark', type: 'button', text: t('notifMark'), onClick: () => markAllSeen() }),
    ),
    notifBody,
  );
  const bell = el(
    'button',
    {
      class: 'ptx-bell',
      type: 'button',
      attrs: { 'aria-label': t('notif'), title: t('notif'), 'aria-haspopup': 'dialog', 'aria-expanded': 'false', hidden: 'hidden' },
      onClick: () => toggleNotif(),
    },
    icon('bell', 20),
    bellBadge,
  );

  function paintBell() {
    if (!notif.allowed) return;
    bell.removeAttribute('hidden');
    const n = notifUnread();
    if (n > 0) {
      bellBadge.textContent = n > 9 ? '9+' : String(n);
      bellBadge.removeAttribute('hidden');
      bell.dataset.unread = 'true';
    } else {
      bellBadge.textContent = '';
      bellBadge.setAttribute('hidden', 'hidden');
      delete bell.dataset.unread;
    }
  }

  function paintNotif() {
    if (notif.failed) {
      notifBody.replaceChildren(el('p', { class: 'ptx-notif-note', text: t('notifFailed') }));
      return;
    }
    if (!notif.rows.length) {
      notifBody.replaceChildren(el('p', { class: 'ptx-notif-note', text: t('notifEmpty') }));
      return;
    }
    const seen = notifSeen();
    notifBody.replaceChildren(
      ...notif.rows.map((row) =>
        el(
          'div',
          { class: `ptx-notif-row${notifStamp(row) > seen ? ' is-new' : ''}` },
          el('span', { class: 'ptx-notif-what', text: notifLine(row) }),
          el('span', { class: 'ptx-notif-when', text: notifWhen(row) }),
        ),
      ),
    );
  }

  async function loadNotif() {
    if (!state.token) return;
    try {
      const data = await api.request('GET', '/api/audit', { query: { select: 'created_at,action,entity,entity_id', order: 'created_at.desc', limit: 20 } });
      // the generic list endpoint answers with the rows themselves; older wrappers answer {rows}
      notif.rows = Array.isArray(data) ? data : (data && data.rows) || [];
      notif.allowed = true;
      notif.failed = false;
    } catch (err) {
      // A refusal is not an empty list: the owner sees the bell, everybody else does not.
      if (err && (err.status === 403 || err.status === 401 || err.isRefusal)) {
        notif.allowed = false;
        bell.setAttribute('hidden', 'hidden');
        return;
      }
      notif.allowed = true;
      notif.failed = true;
    }
    paintBell();
    if (notif.open) paintNotif();
  }

  function setNotifOpen(open) {
    notif.open = open;
    bell.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      notifPanel.removeAttribute('hidden');
      paintNotif();
    } else {
      notifPanel.setAttribute('hidden', 'hidden');
    }
  }

  async function toggleNotif() {
    if (notif.open) return setNotifOpen(false);
    setNotifOpen(true);
    await loadNotif();
  }

  function markAllSeen() {
    const newest = notif.rows.map(notifStamp).sort().pop();
    if (newest) {
      try { localStorage.setItem(NOTIF_KEY, newest); } catch (err) { /* no storage: the badge just stays */ }
    }
    paintBell();
    paintNotif();
  }

  document.addEventListener('click', (event) => {
    if (!notif.open) return;
    if (notifPanel.contains(event.target) || bell.contains(event.target)) return;
    setNotifOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && notif.open) {
      event.preventDefault();
      setNotifOpen(false);
    }
  });

  const header = el(
    'header',
    { class: 'ptx-header' },
    menuBtn,
    el(
      'div',
      { class: 'ptx-brand' },
      lockup('light', 30),
      // the academy this session belongs to, on every screen: after sign-up a coach must see the
      // academy that already exists with his name on it, not only an empty state.
      state.me && state.me.academy ? el('span', { class: 'ptx-brand-academy', text: state.me.academy.name }) : null,
    ),
    el(
      'div',
      { class: 'ptx-right' },
      el('span', { class: 'ptx-sync', attrs: { role: 'status', 'aria-live': 'polite' } }),
      bell,
    ),
  );

  document.body.replaceChildren(el('div', { class: 'ptx-shell' }, header, host), scrim, drawer, notifPanel);
  paintDrawer();
  state.syncChip = document.querySelector('.ptx-sync');
  paintSync();
  loadNotif();

  function go(id, nextParams) {
    // an address that names no screen lands on the home screen instead of leaving the coach on
    // whatever they were looking at with a URL that says something else
    const screen = screenById(id) || screenById('dashboard');
    if (!screen) return;
    // The screen owns the question; the shell only refuses to leave when the answer is no.
    if (state.screen && state.screen.id !== screen.id && typeof state.screen.confirmLeave === 'function' && !state.screen.confirmLeave()) return;
    if (drawerOpen) setDrawer(false);
    if (state.screen && state.screen.destroy) state.screen.destroy();
    state.active = screen.id;
    if (location.hash !== `#${screen.id}`) history.replaceState(null, '', `#${screen.id}`);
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

// How long a stored session may hold the screen before the app stops waiting and shows the form.
const BOOT_PATIENCE_MS = 5000;

async function boot() {
  if (!state.token) {
    renderLogin();
    return;
  }
  // A stored session must never be a gate on opening the app. /api/me can sit in the wake retry for
  // two minutes when the API is asleep, and a coach watching a loading card cannot tell that from a
  // dead app. After a few seconds the sign-in screen opens instead; the request keeps running, and
  // if it still answers the app takes over on its own.
  let movedOn = false;
  const patience = setTimeout(() => {
    if (movedOn) return;
    movedOn = true;
    renderLogin();
  }, BOOT_PATIENCE_MS);
  try {
    const me = await api.me();
    clearTimeout(patience);
    state.me = me;
    // the account's own choice wins over whatever this device last used
    if (me && me.theme) applyTheme(me.theme);
    if (!me || !me.role) {
      renderLogin(t('noAcademy'));
      return;
    }
    renderApp();
    syncNow();
  } catch (err) {
    clearTimeout(patience);
    if (err && err.status === 401) {
      signOut();
      return;
    }
    renderLogin(t('bootFail') + (err && err.message ? ` (${err.message})` : ''));
  }
}

// Closing the tab or the app with unsaved marks asks the same question the router asks.
window.addEventListener('beforeunload', (event) => {
  if (state.screen && typeof state.screen.confirmLeave === 'function' && !state.screen.confirmLeave()) {
    event.preventDefault();
    event.returnValue = '';
  }
});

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
  navigator.serviceWorker.register(new URL('sw.js', location.href).pathname).then((reg) => {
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
