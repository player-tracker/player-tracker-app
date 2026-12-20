/* ==========================================================================
   REMOTE API CLIENT — the real backend, shaped to match PT.api's conventions.
   --------------------------------------------------------------------------
   Nothing in the screens changes. This file gives PT.api a drop-in source:
   every function returns a Promise, money stays in piasters, null means
   "no data" (never 0), lists carry `total`, mutations resolve {ok:true} or
   throw {code, message}.

   Wiring, screen by screen (the lead agent's order):
     login and invite accept -> PT.remote.login / acceptInvite
     dashboard               -> PT.remote.dashboard
     teams and players       -> PT.remote.teams / players
     attendance by session   -> PT.remote.sessions / attendanceBulk
     evaluations             -> PT.remote.evaluations
     matches and box score   -> PT.remote.matches / matchStats
     invoices and payments   -> PT.remote.invoices / payments / balances
     reports                 -> build from the lists above
     parent portal           -> PT.remote.parentChildren / parentInvoices

   Until a screen is wired, it keeps rendering the fake data from api.js, so
   the design page never breaks.
   ========================================================================== */
(function (PT) {
  'use strict';

  var BASE = (window.PT_API_BASE || 'http://127.0.0.1:8000');
  var TOKEN_KEY = 'pt.token';

  function token() { try { return localStorage.getItem(TOKEN_KEY) || null; } catch (e) { return null; } }
  function setToken(t) { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  function request(method, path, body) {
    var headers = { 'content-type': 'application/json' };
    var t = token();
    if (t) headers.authorization = 'Bearer ' + t;
    return fetch(BASE + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        if (r.status === 204) return null;
        return r.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
          if (!r.ok) {
            var err = new Error((data && data.message) || 'request failed');
            err.code = (data && data.error) || ('http_' + r.status);
            err.status = r.status;
            throw err;
          }
          return data;
        });
      });
  }

  function list(rows) { return { items: rows || [], total: (rows || []).length }; }

  var remote = {
    base: BASE,
    token: token,
    setToken: setToken,
    request: request,

    /* ---- auth ---- */
    register: function (academy, email, password) {
      return request('POST', '/api/register', { academy: academy, email: email, password: password })
        .then(function (r) { setToken(r.token); return r; });
    },
    login: function (email, password) {
      return request('POST', '/api/login', { email: email, password: password })
        .then(function (r) { setToken(r.token); return r; });
    },
    logout: function () { return request('POST', '/api/logout').then(function () { setToken(null); return { ok: true }; }); },
    me: function () { return request('GET', '/api/me'); },
    invite: function (email, role, teamIds) { return request('POST', '/api/invite', { email: email, role: role, team_ids: teamIds || [] }); },
    acceptInvite: function (t) { return request('POST', '/api/invite/accept', { token: t }); },

    /* ---- dashboard ---- */
    dashboard: function () { return request('GET', '/api/dashboard'); },

    /* ---- teams ---- */
    teams: function () { return request('GET', '/api/teams?select=*&order=name').then(list); },
    createTeam: function (t) { return request('POST', '/api/teams', t).then(function () { return { ok: true }; }); },
    updateTeam: function (id, t) { return request('PATCH', '/api/teams/' + id, t).then(function () { return { ok: true }; }); },
    deleteTeam: function (id) { return request('DELETE', '/api/teams/' + id).then(function () { return { ok: true }; }); },

    /* ---- players ---- */
    players: function (teamId) {
      var q = teamId ? '&team_id=eq.' + encodeURIComponent(teamId) : '';
      return request('GET', '/api/players?select=*&order=name' + q).then(list);
    },
    createPlayer: function (p) { return request('POST', '/api/players', p).then(function () { return { ok: true }; }); },
    updatePlayer: function (id, p) { return request('PATCH', '/api/players/' + id, p).then(function () { return { ok: true }; }); },
    deletePlayer: function (id) { return request('DELETE', '/api/players/' + id).then(function () { return { ok: true }; }); },

    /* ---- sessions and attendance ---- */
    sessions: function (date) {
      var q = date ? '&date=eq.' + date : '';
      return request('GET', '/api/trainings?select=*&order=date.desc' + q).then(list);
    },
    createSession: function (s) { return request('POST', '/api/trainings', s).then(function () { return { ok: true }; }); },
    attendance: function (sessionId) { return request('GET', '/api/attendance?select=*&session_id=eq.' + sessionId).then(list); },
    attendanceBulk: function (sessionId, records) { return request('POST', '/api/attendance/bulk', { session_id: sessionId, records: records }); },

    /* ---- evaluations ---- */
    evaluations: function (playerId) {
      var q = playerId ? '&player_id=eq.' + encodeURIComponent(playerId) : '';
      return request('GET', '/api/evaluations?select=*&order=date.desc' + q).then(list);
    },
    createEvaluation: function (e) { return request('POST', '/api/evaluations', e).then(function () { return { ok: true }; }); },

    /* ---- matches ---- */
    matches: function (teamId) {
      var q = teamId ? '&team_id=eq.' + encodeURIComponent(teamId) : '';
      return request('GET', '/api/matches?select=*&order=date.desc' + q).then(list);
    },
    createMatch: function (m) { return request('POST', '/api/matches', m).then(function () { return { ok: true }; }); },
    matchStats: function (matchId) { return request('GET', '/api/match_stats?select=*&game_id=eq.' + matchId).then(list); },
    saveStat: function (s) { return request('POST', '/api/match_stats', s).then(function () { return { ok: true }; }); },

    /* ---- money ---- */
    invoices: function () { return request('GET', '/api/invoices?select=*&order=month.desc').then(list); },
    balances: function () { return request('GET', '/api/invoice_balances?select=*').then(list); },
    createInvoice: function (i) { return request('POST', '/api/invoices', i).then(function () { return { ok: true }; }); },
    payments: function (invoiceId) {
      var q = invoiceId ? '&invoice_id=eq.' + invoiceId : '';
      return request('GET', '/api/payments?select=*&order=date.desc' + q).then(list);
    },
    createPayment: function (p) { return request('POST', '/api/payments', p).then(function () { return { ok: true }; }); },

    /* ---- export (owner takes the data away at any time) ---- */
    exportAcademy: function (academyId) { return request('POST', '/api/export', { academy_id: academyId }); },
  };

  PT.remote = remote;
})(window.PT = window.PT || {});
