/* ==========================================================================
   App shell + router
   - role-based navigation (owner / coach / accountant / parent)
   - theme + language switching, persisted
   - hash routes: #/dashboard, #/players, #/player/p1, #/match/m1 ...
   ========================================================================== */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;

  /* -------------------------------- state --------------------------------- */
  var params = new URLSearchParams(location.search);
  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem('pt.' + k); localStorage.setItem('pt.' + k, v); } catch (e) { return null; }
  }
  PT.state = {
    lang: params.get('lang') || store('lang') || 'ar',
    theme: params.get('theme') || store('theme') || 'light',
    role: params.get('role') || store('role') || 'owner',
    route: 'dashboard',
    param: null,
    query: {}
  };

  var ROLES = [
    { key: 'owner', ar: 'المالك', en: 'Owner', nameAR: 'كابتن عاطف غريب', nameEN: 'Coach Atef Ghareeb' },
    { key: 'coach', ar: 'المدرب', en: 'Coach', nameAR: 'كابتن كريم سامي', nameEN: 'Coach Karim Samy' },
    { key: 'accountant', ar: 'المحاسب', en: 'Accountant', nameAR: 'أستاذ حسام الدين', nameEN: 'Hossam Eldin' },
    { key: 'parent', ar: 'ولي الأمر', en: 'Parent', nameAR: 'محمد السيد', nameEN: 'Mohamed Elsayed' }
  ];

  var NAV = {
    owner: ['dashboard', 'teams', 'players', 'attendance', 'evaluations', 'training', 'matches', 'invoices', 'reports', 'settings'],
    coach: ['dashboard', 'teams', 'players', 'attendance', 'evaluations', 'training', 'matches', 'reports'],
    accountant: ['dashboard', 'invoices', 'reports'],
    parent: ['parent']
  };

  var ROUTES = {
    dashboard: { icon: 'home', ar: 'الرئيسية', en: 'Dashboard', screen: 'dashboard' },
    teams: { icon: 'users', ar: 'الفرق', en: 'Teams', screen: 'teams' },
    players: { icon: 'user', ar: 'اللاعبون', en: 'Players', screen: 'players' },
    player: { icon: 'user', ar: 'ملف اللاعب', en: 'Player profile', screen: 'player' },
    attendance: { icon: 'clipboard', ar: 'الحضور', en: 'Attendance', screen: 'attendance' },
    evaluations: { icon: 'star', ar: 'التقييم', en: 'Evaluations', screen: 'evaluations' },
    training: { icon: 'calendar', ar: 'التدريب', en: 'Training', screen: 'training' },
    matches: { icon: 'trophy', ar: 'المباريات', en: 'Matches', screen: 'matches' },
    match: { icon: 'trophy', ar: 'صندوق الإحصاء', en: 'Box score', screen: 'match' },
    invoices: { icon: 'wallet', ar: 'الفواتير', en: 'Invoices', screen: 'invoices' },
    reports: { icon: 'chart', ar: 'التقارير', en: 'Reports', screen: 'reports' },
    settings: { icon: 'settings', ar: 'الإعدادات', en: 'Settings', screen: 'settings' },
    parent: { icon: 'user', ar: 'بوابة ولي الأمر', en: 'Parent portal', screen: 'parent' },
    design: { icon: 'layers', ar: 'نظام التصميم', en: 'Design system', screen: 'design' }
  };

  PT.ROUTES = ROUTES;

  function role() { return PT.state.role; }
  function roleInfo() { return ROLES.filter(function (r) { return r.key === role(); })[0]; }
  function allowedRoutes() { return NAV[role()] || NAV.owner; }
  function canSee(route) {
    if (route === 'design') return true;
    if (route === 'player') return allowedRoutes().indexOf('players') >= 0;
    if (route === 'match') return allowedRoutes().indexOf('matches') >= 0;
    return allowedRoutes().indexOf(route) >= 0;
  }
  function pageTitle(route) { return F.isAR() ? ROUTES[route].ar : ROUTES[route].en; }

  /* ------------------------------- chrome --------------------------------- */
  function brandMark() {
    return '<svg class="pt-header__mark" viewBox="0 0 48 48" role="img" aria-label="Player Tracker">' +
      '<rect width="48" height="48" rx="12" fill="#06182d"/>' +
      '<circle cx="24" cy="24" r="13" fill="#ff7900"/>' +
      '<path d="M24 11v26M11 24h26" stroke="#06182d" stroke-width="2.2"/>' +
      '<path d="M15 15c5 4 5 14 0 18M33 15c-5 4-5 14 0 18" stroke="#06182d" stroke-width="2.2" fill="none"/>' +
      '</svg>';
  }

  function demobar() {
    var roles = ROLES.map(function (r) {
      return '<button data-action="set-role" data-role="' + r.key + '" aria-pressed="' + (r.key === role()) + '">' + U.esc(F.isAR() ? r.ar : r.en) + '</button>';
    }).join('');
    return '<div class="pt-demobar" role="region" aria-label="demo">' +
      '<span class="pt-demobar__tag">' + U.esc(T('نسخة تجريبية', 'Demo')) + '</span>' +
      '<b>' + U.esc(T('عرض كـ', 'View as')) + '</b>' +
      '<div class="pt-demobar__roles">' + roles + '</div>' +
      '<a href="#/design">' + U.esc(T('نظام التصميم', 'Design system')) + '</a>' +
      '</div>';
  }

  function header() {
    var r = roleInfo();
    var name = F.isAR() ? r.nameAR : r.nameEN;
    var title = pageTitle(PT.state.route);
    var lang = F.isAR() ? 'EN' : 'ع';
    var langLabel = F.isAR() ? 'Switch to English' : 'التبديل إلى العربية';
    return '<header class="pt-header">' +
      '<div class="pt-header__brand">' + brandMark() +
        '<div class="pt-header__name">' + U.esc(T('أكاديمية كابتن عاطف', 'Coach Atef Academy')) +
          '<div class="pt-header__sub">' + U.badge('Academy Pro', 'brand') + '</div>' +
        '</div>' +
      '</div>' +
      '<span class="pt-header__title">' + U.esc(title) + '</span>' +
      '<div class="pt-header__actions">' +
        '<button class="pt-header__icon" data-action="toggle-lang" aria-label="' + U.esc(langLabel) + '" title="' + U.esc(langLabel) + '"><span style="font-weight:700;font-size:13px">' + lang + '</span></button>' +
        '<button class="pt-header__icon" data-action="toggle-theme" aria-label="' + U.esc(T('الوضع الليلي', 'Dark mode')) + '">' + U.icon(F.isAR() ? 'moon' : 'moon') + '</button>' +
        '<button class="pt-header__icon" data-action="noop" aria-label="' + U.esc(T('الإشعارات', 'Notifications')) + '">' + U.icon('bell') + '<span class="pt-badge__dot" style="position:absolute;margin-inline-start:14px;margin-bottom:14px;background:var(--pt-brand)"></span></button>' +
        '<button class="pt-header__icon" data-action="noop" aria-label="' + U.esc(name) + '" title="' + U.esc(name + ' · ' + (F.isAR() ? r.ar : r.en)) + '">' + U.avatar(name, 'sm') + '</button>' +
      '</div>' +
      '</header>';
  }

  function sidebar() {
    var items = allowedRoutes().map(function (key) {
      var r = ROUTES[key];
      var current = PT.state.route === key || (key === 'players' && PT.state.route === 'player') || (key === 'matches' && PT.state.route === 'match');
      return '<a class="pt-nav__item" href="#/' + key + '"' + (current ? ' aria-current="page"' : '') + '>' +
        U.icon(r.icon) + '<span>' + U.esc(F.isAR() ? r.ar : r.en) + '</span></a>';
    }).join('');
    var plan = '<div class="pt-sidebar__foot">' +
      '<div class="pt-row" style="gap:6px;margin-bottom:6px">' + U.badge('Academy Pro', 'brand') + '</div>' +
      '<div>' + U.esc(T('التجديد', 'Renews')) + ' · ' + F.date('2027-01-12') + '</div>' +
      '<div style="margin-top:4px">' + U.esc(T('279 ج.م/شهر — عرض الإطلاق', 'EGP 279/mo — launch offer')) + '</div>' +
      '</div>';
    return '<aside class="pt-sidebar"><nav class="pt-nav" aria-label="' + U.esc(T('القائمة', 'Menu')) + '">' +
      '<div class="pt-nav__label">' + U.esc(T('الإدارة', 'Manage')) + '</div>' + items + '</nav>' + plan + '</aside>';
  }

  function bottomNav() {
    var routes = allowedRoutes().slice(0, 4);
    var rest = allowedRoutes().slice(4);
    var items = routes.map(function (key) {
      var r = ROUTES[key];
      var current = PT.state.route === key || (key === 'players' && PT.state.route === 'player') || (key === 'matches' && PT.state.route === 'match');
      return '<a href="#/' + key + '"' + (current ? ' aria-current="page"' : '') + '>' + U.icon(r.icon) + '<span>' + U.esc(F.isAR() ? r.ar : r.en) + '</span></a>';
    }).join('');
    if (rest.length) {
      items += '<button data-action="open-sheet" aria-label="' + U.esc(T('المزيد', 'More')) + '">' + U.icon('more') + '<span>' + U.esc(T('المزيد', 'More')) + '</span></button>';
    }
    return '<nav class="pt-bottomnav" aria-label="' + U.esc(T('التنقل', 'Navigation')) + '">' + items + '</nav>' +
      '<div class="pt-sheet" id="sheet" hidden><div class="pt-sheet__scrim" data-action="close-sheet"></div>' +
      '<div class="pt-sheet__panel" role="dialog" aria-modal="true" aria-label="' + U.esc(T('المزيد', 'More')) + '">' +
      '<div class="pt-sheet__grab"></div><div class="pt-sheet__title">' + U.esc(T('كل الشاشات', 'All screens')) + '</div>' +
      '<div class="pt-sheet__grid">' + rest.map(function (key) {
        var r = ROUTES[key];
        return '<a href="#/' + key + '">' + U.icon(r.icon) + '<span>' + U.esc(F.isAR() ? r.ar : r.en) + '</span></a>';
      }).join('') + '</div></div></div>';
  }

  /* -------------------------------- render -------------------------------- */
  var view = null;

  function shellHTML() {
    return demobar() + header() +
      '<div class="pt-shell">' + sidebar() +
      '<main class="pt-main" id="main"><div class="pt-page" id="view" aria-live="polite"></div></main></div>' +
      bottomNav() + '<div class="pt-toasts" role="status" aria-live="polite"></div>';
  }

  function applyDir() {
    document.documentElement.lang = F.isAR() ? 'ar' : 'en';
    document.documentElement.dir = F.isAR() ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('data-theme', PT.state.theme);
    document.title = (F.isAR() ? 'بلاير تراكر' : 'Player Tracker') + ' · ' + pageTitle(PT.state.route);
  }

  function parseHash() {
    var h = (location.hash || '#/dashboard').replace(/^#\/?/, '');
    var parts = h.split('/');
    var route = parts[0] || 'dashboard';
    if (!ROUTES[route]) route = 'dashboard';
    PT.state.route = route;
    PT.state.param = parts[1] || null;
  }

  var seq = 0;
  function render() {
    var my = ++seq;
    var route = PT.state.route;
    applyDir();
    document.body.innerHTML = shellHTML();
    view = document.getElementById('view');
    var screen = ROUTES[route].screen;
    var mod = PT.screens[screen];
    if (!mod) { view.innerHTML = U.empty('—', 'Screen not found'); return; }
    Promise.resolve(mod.render({ param: PT.state.param, role: role() })).then(function (html) {
      if (my !== seq) return;
      view.innerHTML = html;
      if (mod.after) mod.after(view);
      window.scrollTo(0, 0);
    }).catch(function (err) {
      if (my !== seq) return;
      view.innerHTML = U.empty(T('حصل خطأ', 'Something went wrong'), (err && (err.message || err.code)) || String(err));
    });
  }

  /* ------------------------------- actions -------------------------------- */
  function currentScreen() { return PT.screens[ROUTES[PT.state.route].screen]; }

  function setRole(r) {
    PT.state.role = r; store('role', r);
    var home = NAV[r] && NAV[r][0] ? NAV[r][0] : 'dashboard';
    location.hash = '#/' + home;
    render();
  }
  function toggleTheme() {
    PT.state.theme = PT.state.theme === 'dark' ? 'light' : 'dark';
    store('theme', PT.state.theme);
    applyDir();
    var btn = document.querySelector('[data-action="toggle-theme"]');
    if (btn) btn.innerHTML = U.icon(PT.state.theme === 'dark' ? 'sun' : 'moon');
  }
  function toggleLang() {
    PT.state.lang = F.isAR() ? 'en' : 'ar';
    store('lang', PT.state.lang);
    render();
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-action]');
    if (!t) return;
    var action = t.getAttribute('data-action');
    if (action === 'noop') return;
    if (action === 'set-role') { setRole(t.getAttribute('data-role')); return; }
    if (action === 'toggle-theme') { toggleTheme(); return; }
    if (action === 'toggle-lang') { toggleLang(); return; }
    if (action === 'open-sheet') { var s = document.getElementById('sheet'); if (s) s.hidden = false; return; }
    if (action === 'close-sheet') { var s2 = document.getElementById('sheet'); if (s2) s2.hidden = true; return; }
    if (action === 'modal-close') { U.closeModal(); return; }
    var mod = currentScreen();
    if (mod && mod.actions && mod.actions[action]) {
      e.preventDefault();
      var r = mod.actions[action](t, e);
      if (r && typeof r.catch === 'function') r.catch(function (err) { U.toast(err.message || String(err), 'bad'); });
      return;
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target.closest('[data-change]');
    if (!t) return;
    var mod = currentScreen();
    var name = t.getAttribute('data-change');
    if (mod && mod.changes && mod.changes[name]) mod.changes[name](t, e);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      U.closeModal();
      var s = document.getElementById('sheet'); if (s) s.hidden = true;
    }
  });

  window.addEventListener('hashchange', function () { parseHash(); render(); });

  /* -------------------------------- boot ---------------------------------- */
  PT.boot = function () {
    parseHash();
    if (!canSee(PT.state.route)) {
      location.hash = '#/' + allowedRoutes()[0];
      parseHash();
    }
    render();
  };

  PT.app = { render: render, setRole: setRole, toggleTheme: toggleTheme, toggleLang: toggleLang, ROLES: ROLES, NAV: NAV, pageTitle: pageTitle };
})(window.PT = window.PT || {});
