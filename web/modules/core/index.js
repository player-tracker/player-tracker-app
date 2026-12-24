// Core module entry point.
//
// The shell can either:
//   a) import { modules } and mount one screen itself: modules[i].mount(root, ctx), or
//   b) import { createCoreRouter } and let this module own its own nav (used by the dev harness).
//
// ctx contract (everything optional except api):
//   api        - an object from createApi() (or a compatible stub in tests)
//   locale     - 'ar' | 'en'
//   me         - the GET /api/me payload
//   onNavigate - (moduleId, params) => void
//   onLocaleChange - (locale) => void

import { dashboardScreen } from './screens/dashboard.js';
import { teamsScreen } from './screens/teams.js';
import { playersScreen } from './screens/players.js';
import { courtsScreen } from './screens/courts.js';
import { trainingsScreen } from './screens/trainings.js';
import { practiceScreen } from './screens/practice.js';
import { attendanceScreen } from './screens/attendance.js';
import { evaluationsScreen } from './screens/evaluations.js';
import { moneyScreen } from './screens/money.js';
import { branchesScreen } from './screens/branches.js';

import { h, clear, icon } from './ui.js';
import { translate, dirOf, LOCALES } from './i18n.js';

export { createApi, ApiError } from './api.js';
export { translate, dirOf, LOCALES } from './i18n.js';

export const modules = [
  dashboardScreen,
  teamsScreen,
  playersScreen,
  courtsScreen,
  trainingsScreen,
  practiceScreen,
  attendanceScreen,
  evaluationsScreen,
  moneyScreen,
  branchesScreen,
];

export function moduleById(id) {
  return modules.find((module) => module.id === id) || null;
}

/**
 * A self-contained shell: top bar with the module tabs and a language switch,
 * one mounted screen at a time. Used by dev/harness.html; the real app shell can
 * replace it without touching the screens.
 */
export function createCoreRouter({ container, api, me, locale = 'ar', onLocaleChange, chrome = true }) {
  const state = { id: 'dashboard', params: null, locale, screen: null, api, me };
  const tabs = h('nav', { class: 'ptc-tabs', attrs: { role: 'tablist' } });
  const host = h('main', { class: 'ptc-main', id: 'ptc-main' });
  const langBtn = h('button', { class: 'ptc-btn ptc-btn-ghost ptc-lang', type: 'button' });
  const bar = h(
    'header',
    { class: 'ptc-topbar' },
    h('div', { class: 'ptc-brand' }, h('span', { class: 'ptc-logo' }, icon('whistle', 20)), h('span', { text: 'HOOPMOVA' })),
    tabs,
    langBtn,
  );
  // chrome: false when the shell already owns navigation (it must not render two).
  container.replaceChildren(...(chrome ? [bar] : []), host);

  function t(key) {
    return translate(state.locale, key);
  }

  function paintTabs() {
    clear(tabs);
    for (const module of modules) {
      tabs.append(
        h(
          'button',
          {
            type: 'button',
            class: `ptc-tab${module.id === state.id ? ' is-active' : ''}`,
            attrs: { role: 'tab', 'aria-selected': module.id === state.id ? 'true' : 'false' },
            onClick: () => go(module.id),
          },
          icon(module.icon, 18),
          h('span', { text: t(module.titleKey) }),
        ),
      );
    }
    langBtn.textContent = t('common.language');
    langBtn.setAttribute('aria-label', t('common.language'));
  }

  function go(id, params) {
    const module = moduleById(id);
    if (!module) return;
    if (state.screen && state.screen.destroy) state.screen.destroy();
    state.id = id;
    state.params = params || null;
    paintTabs();
    host.setAttribute('dir', dirOf(state.locale));
    host.setAttribute('lang', state.locale);
    clear(host);
    state.screen = module.mount(host, {
      api: state.api,
      me: state.me,
      locale: state.locale,
      params: state.params,
      onNavigate: go,
    });
    if (window.location.hash !== `#${id}`) window.history.replaceState(null, '', `#${id}`);
  }

  langBtn.addEventListener('click', () => {
    state.locale = state.locale === 'ar' ? 'en' : 'ar';
    if (typeof onLocaleChange === 'function') onLocaleChange(state.locale);
    document.documentElement.lang = state.locale;
    document.documentElement.dir = dirOf(state.locale);
    paintTabs();
    if (state.screen && state.screen.setLocale) state.screen.setLocale(state.locale);
    else go(state.id, state.params);
  });

  const initial = (window.location.hash || '').replace('#', '');
  go(moduleById(initial) ? initial : 'dashboard');

  return {
    go,
    setLocale(next) {
      state.locale = next;
      document.documentElement.dir = dirOf(next);
      paintTabs();
      if (state.screen && state.screen.setLocale) state.screen.setLocale(next);
    },
    refresh() {
      if (state.screen && state.screen.refresh) state.screen.refresh();
    },
    destroy() {
      if (state.screen && state.screen.destroy) state.screen.destroy();
      container.replaceChildren();
    },
  };
}
