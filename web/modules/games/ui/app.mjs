// Games and reports module entry point.
//
// mount(root, ctx) renders the module into any container. The shell keeps the
// session; this module never sees a password and never reads academy_id.
//   ctx = {
//     api: { request(path, {method, body}) },   // authenticated JSON client
//     t: (key, params) => string,                // optional, falls back to the module dictionary
//     lang: 'ar' | 'en',
//     role: 'owner' | 'coach' | 'accountant' | 'parent',
//     academyName: string,
//     route: string,                             // optional initial route, e.g. 'matches'
//   }
// Returns { dispose, navigate, refresh }.

import { makeT } from '../core/i18n.mjs';
import { h, clear, message } from './dom.mjs';
import { renderMatches, renderMatchForm } from './matches.mjs';
import { renderBoxScore } from './boxscore.mjs';
import { renderReports } from './reports.mjs';
import { renderAudit } from './audit.mjs';

export function createModuleContext({ api, lang = 'ar', t, role = 'owner', academyName = '' } = {}) {
  const tt = t || makeT(lang);
  return { api, t: tt, lang, role, academyName };
}

function parseRoute(hash) {
  const raw = String(hash || '').replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const query = new URLSearchParams(queryPart || '');
  return { parts, query, raw: pathPart };
}

export function mount(root, ctx) {
  const t = ctx.t || makeT(ctx.lang || 'ar');
  const lang = ctx.lang || 'ar';
  root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
  root.setAttribute('lang', lang);
  root.classList.add('pt-games');

  const nav = h('nav', { class: 'games-nav' },
    h('span', { class: 'games-brand' }, h('b', {}, 'Player Tracker'), h('span', { class: 'brand-sep' }, ' · '), t('app.title')),
    h('div', { class: 'games-tabs' },
      h('a', { href: '#/matches', dataset: { tab: 'matches' } }, t('nav.matches')),
      h('a', { href: '#/reports', dataset: { tab: 'reports' } }, t('nav.reports')),
      h('a', { href: '#/audit', dataset: { tab: 'audit' } }, t('nav.audit')),
    ),
  );
  const view = h('main', { class: 'games-view' });
  const status = h('div', { class: 'msg', role: 'status', 'aria-live': 'polite' });
  clear(root);
  root.append(nav, status, view);

  const state = {
    teams: null,
    players: {},
    route: null,
  };

  const shell = {
    t,
    lang,
    role: ctx.role,
    academyName: ctx.academyName,
    api: ctx.api,
    state,
    navigate(route) {
      if (location.hash !== '#/' + route) location.hash = '#/' + route;
      else render();
    },
    notify(kind, text) {
      message(status, kind, text);
      if (kind === 'ok') setTimeout(() => { if (status.textContent === text) message(status, '', ''); }, 4000);
    },
    async teams() {
      if (state.teams) return state.teams;
      const rows = await ctx.api.request('/api/teams?select=*&order=name.asc');
      state.teams = Array.isArray(rows) ? rows : [];
      return state.teams;
    },
    async players(teamId) {
      const key = teamId || 'all';
      if (state.players[key]) return state.players[key];
      const q = teamId ? `/api/players?select=*&team_id=eq.${encodeURIComponent(teamId)}&order=name.asc` : '/api/players?select=*&order=name.asc';
      const rows = await ctx.api.request(q);
      state.players[key] = Array.isArray(rows) ? rows : [];
      return state.players[key];
    },
    invalidate(what) {
      if (what === 'teams' || !what) state.teams = null;
      if (what === 'players' || !what) state.players = {};
    },
  };

  async function render() {
    const route = parseRoute(location.hash || '#/' + (ctx.route || 'matches'));
    state.route = route;
    for (const a of nav.querySelectorAll('a[data-tab]')) {
      const tab = a.dataset.tab;
      const active = route.parts[0] === tab || (tab === 'matches' && route.parts[0] === 'matches');
      a.classList.toggle('active', active);
    }
    clear(view);
    const [head, second, third] = route.parts;
    try {
      if (!head || head === 'matches') {
        if (second === 'new') view.append(await renderMatchForm(shell, { mode: 'create', query: route.query }));
        else if (second && third === 'edit') view.append(await renderMatchForm(shell, { mode: 'edit', id: second }));
        else if (second && third === 'box') view.append(await renderBoxScore(shell, { id: second }));
        else view.append(await renderMatches(shell, { query: route.query }));
      } else if (head === 'reports') {
        view.append(await renderReports(shell, { kind: second || 'player', id: third || null, query: route.query }));
      } else if (head === 'audit') {
        view.append(await renderAudit(shell, {}));
      } else {
        view.append(h('p', { class: 'muted' }, t('msg.notFound')));
      }
    } catch (e) {
      view.append(h('div', { class: 'msg msg-err' },
        t('msg.error', { message: e && e.message ? e.message : String(e) }),
        e && e.code ? h('code', {}, ' ' + e.code) : null,
      ));
    }
  }

  const onHash = () => render();
  window.addEventListener('hashchange', onHash);
  render();

  return {
    dispose() {
      window.removeEventListener('hashchange', onHash);
      clear(root);
    },
    navigate: (r) => shell.navigate(r),
    refresh: render,
  };
}

/** Authenticated JSON client for the module (used by the standalone demo and
 *  available to the shell if it does not already have one). */
export function makeApiClient({ base = '', getToken }) {
  return {
    async request(path, { method = 'GET', body } = {}) {
      const token = getToken ? getToken() : null;
      const res = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: 'Bearer ' + token } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status === 204) return null;
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const e = new Error((data && (data.message || data.error)) || res.statusText);
        e.status = res.status;
        e.code = data && data.error;
        e.details = data && data.details;
        throw e;
      }
      return data;
    },
  };
}
