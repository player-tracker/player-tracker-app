/* ==========================================================================
   HTTP — the transport. Speaks the published contract (API-CONTRACTS.md v1).
   - Authorization: Bearer <token>; never sends academy_id.
   - Errors surface as PT.ApiError{status, code, message} from {error,message}.
   - With no base URL configured the same calls are answered by the fixture
     backend below (offline demo + design page). Set a base URL to hit the API:
       ?api=https://host   or   localStorage['pt.api'] = 'https://host'
   ========================================================================== */
(function (PT) {
  'use strict';

  function ApiError(status, code, message) {
    this.name = 'ApiError'; this.status = status; this.code = code; this.message = message || code;
    if (Error.captureStackTrace) Error.captureStackTrace(this, ApiError);
  }
  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  var params = new URLSearchParams(location.search);
  function store(k, v) { try { if (v === undefined) return localStorage.getItem('pt.' + k); localStorage.setItem('pt.' + k, v); } catch (e) { return null; } }

  var config = {
    baseUrl: (params.get('api') || store('api') || '').replace(/\/$/, ''),
    token: store('token') || '',
    mock: !(params.get('api') || store('api'))
  };

  function qs(query) {
    if (!query) return '';
    var parts = [];
    Object.keys(query).forEach(function (k) {
      if (query[k] === undefined || query[k] === null || query[k] === '') return;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(query[k]));
    });
    return parts.length ? '?' + parts.join('&') : '';
  }

  function request(method, path, body, query) {
    if (config.mock) return mock(method, path, body, query);
    var url = config.baseUrl + path + qs(query);
    var opts = { method: method, headers: { 'Content-Type': 'application/json' } };
    if (config.token) opts.headers.Authorization = 'Bearer ' + config.token;
    if (body !== undefined) opts.body = JSON.stringify(body);
    return fetch(url, opts).then(function (res) {
      if (res.status === 204) return null;
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          var code = (data && (data.error || data.code)) || ('http_' + res.status);
          throw new ApiError(res.status, code, data && data.message);
        }
        return data;
      });
    });
  }

  var http = {
    ApiError: ApiError,
    config: config,
    setToken: function (t) { config.token = t || ''; store('token', t || ''); },
    setBaseUrl: function (u) { config.baseUrl = (u || '').replace(/\/$/, ''); config.mock = !u; store('api', config.baseUrl); },
    request: request,
    get: function (path, query) { return request('GET', path, undefined, query); },
    post: function (path, body) { return request('POST', path, body); },
    patch: function (path, body) { return request('PATCH', path, body); },
    del: function (path) { return request('DELETE', path); },

    /* ---- documented endpoints ---- */
    register: function (b) { return request('POST', '/api/register', b); },
    login: function (b) {
      return request('POST', '/api/login', b).then(function (r) { if (r && r.token) http.setToken(r.token); return r; });
    },
    logout: function () { return request('POST', '/api/logout').then(function () { http.setToken(''); }); },
    me: function () { return http.get('/api/me'); },
    plans: function () { return http.get('/api/plans'); },
    dashboard: function () { return http.get('/api/dashboard'); },
    list: function (resource, query) { return http.get('/api/' + resource, query); },
    one: function (resource, id) { return http.get('/api/' + resource + '/' + id); },
    create: function (resource, body) { return http.post('/api/' + resource, body); },
    update: function (resource, id, body) { return http.patch('/api/' + resource + '/' + id, body); },
    remove: function (resource, id) { return http.del('/api/' + resource + '/' + id); },
    attendanceBulk: function (body) { return http.post('/api/attendance/bulk', body); },
    invite: function (body) { return http.post('/api/invite', body); },
    inviteAccept: function (body) { return http.post('/api/invite/accept', body); }
  };

  /* ======================= fixture backend (mock) ========================= */
  var TABLES = ['academies','members','teams','team_coaches','players','player_guardians','guardian_consents',
    'courts','sessions','session_parts','attendance','evaluations','games','game_stats','invoices','payments',
    'invoice_balances','audit_log'];
  var RESOURCE = {
    teams: 'teams', players: 'players', courts: 'courts', trainings: 'sessions', session_parts: 'session_parts',
    attendance: 'attendance', evaluations: 'evaluations', matches: 'games', match_stats: 'game_stats',
    invoices: 'invoices', payments: 'payments', invoice_balances: 'invoice_balances',
    users: 'members', audit: 'audit_log', plans: 'plans', team_coaches: 'team_coaches'
  };

  function fixtureTable(resource) {
    var t = RESOURCE[resource];
    return t ? PT.fixtures[t] : null;
  }
  function filterRows(rows, query) {
    if (!query) return rows;
    var out = rows;
    Object.keys(query).forEach(function (key) {
      if (['limit', 'offset', 'order', 'select'].indexOf(key) >= 0) return;
      var v = String(query[key]);
      var m = /^eq\.(.*)$/.exec(v);
      if (m) out = out.filter(function (r) { return String(r[key]) === m[1]; });
    });
    if (query.order) {
      var p = String(query.order).split('.');
      out = out.slice().sort(function (a, b) {
        var av = a[p[0]], bv = b[p[0]];
        var c = av === bv ? 0 : (av > bv ? 1 : -1);
        return p[1] === 'desc' ? -c : c;
      });
    }
    var off = parseInt(query.offset || 0, 10);
    var lim = query.limit ? parseInt(query.limit, 10) : null;
    return out.slice(off, lim ? off + lim : undefined);
  }

  var sessionEdits = [];

  function mock(method, path, body, query) {
    return new Promise(function (resolve, reject) {
      function fail(status, code, message) { reject(new ApiError(status, code, message)); }
      var seg = path.replace(/^\/api\/?/, '').split('/').filter(Boolean);
      var head = seg[0], id = seg[1];

      if (head === 'login') { http.setToken('fixture-token'); return resolve({ token: 'fixture-token', refresh_token: 'fixture-refresh', expires_in: 3600 }); }
      if (head === 'register') { http.setToken('fixture-token'); return resolve({ token: 'fixture-token', academy_id: PT.fixtures.academy.id, email: body && body.email }); }
      if (head === 'logout') { http.setToken(''); return resolve(null); }
      if (head === 'me') {
        return resolve({
          user_id: '00000000-0000-4000-8000-000000000501', email: 'atef@academy.test', role: PT.state.role || 'owner',
          display_name: 'كابتن عاطف غريب', plan: PT.fixtures.academy.plan,
          academy: { id: PT.fixtures.academy.id, name: PT.fixtures.academy.name, name_en: PT.fixtures.academy.name_en, plan: PT.fixtures.academy.plan, status: PT.fixtures.academy.status, data_region: PT.fixtures.academy.data_region, launch_offer_until: PT.fixtures.academy.launch_offer_until }
        });
      }
      if (head === 'dashboard') return resolve(null); // shape not published: the adapter composes
      if (head === 'plans') return resolve(PT.fixtures.plans);
      if (head === 'parent') {
        if (seg[1] === 'children') {
          var child = PT.fixtures.players.filter(function (p) { return p.id === PT.fixtures.player_guardians[0].player_id; })[0];
          return resolve([child]);
        }
        return fail(404, 'not_found', 'parent endpoint not built yet');
      }
      if (head === 'attendance' && id === 'bulk') {
        (body && body.rows || []).forEach(function (r) {
          var row = PT.fixtures.attendance.filter(function (a) { return a.session_id === body.session_id && a.player_id === r.player_id; })[0];
          if (row) { sessionEdits.push({ from: row.status, to: r.status, player_id: r.player_id }); row.status = r.status; }
          else PT.fixtures.attendance.push({ id: PT.fixtures.uuid(4900 + PT.fixtures.attendance.length), session_id: body.session_id, player_id: r.player_id, status: r.status });
        });
        return resolve({ updated: (body && body.rows || []).length });
      }

      var table = fixtureTable(head);
      if (!table) return fail(404, 'not_found', 'unknown resource ' + head);

      if (method === 'GET' && !id) return resolve(filterRows(table, query));
      if (method === 'GET' && id) {
        var row = table.filter(function (r) { return r.id === id; })[0];
        return row ? resolve(row) : fail(404, 'not_found', head + ' not found');
      }
      if (method === 'POST') {
        if (head === 'payments') {
          var inv = PT.fixtures.invoices.filter(function (i) { return i.id === body.invoice_id; })[0];
          if (!inv) return fail(404, 'not_found', 'invoice not found');
          var bal = PT.fixtures.invoice_balances.filter(function (b) { return b.invoice_id === inv.id; })[0];
          if (!bal) return fail(404, 'not_found', 'invoice not found');
          if (body.amount_piasters > bal.balance) return fail(400, 'payment_exceeds_invoice', 'Amount exceeds the remaining balance');
          bal.paid += body.amount_piasters;
          bal.balance = bal.amount - bal.paid;
          var pay = { id: PT.fixtures.uuid(8900 + PT.fixtures.payments.length), number: 'RCPT-' + (6000 + PT.fixtures.payments.length), invoice_id: inv.id, date: body.date, amount_piasters: body.amount_piasters, method: body.method, reference: body.reference || '' };
          PT.fixtures.payments.push(pay);
          return resolve(pay);
        }
        if (head === 'attendance') {
          var exists = PT.fixtures.attendance.filter(function (a) { return a.session_id === body.session_id && a.player_id === body.player_id; })[0];
          if (exists) { sessionEdits.push({ from: exists.status, to: body.status, player_id: body.player_id }); exists.status = body.status; return resolve(exists); }
          var a = { id: PT.fixtures.uuid(4950 + PT.fixtures.attendance.length), session_id: body.session_id, player_id: body.player_id, status: body.status };
          PT.fixtures.attendance.push(a);
          return resolve(a);
        }
        if (head === 'trainings') {
          var clash = PT.fixtures.sessions.filter(function (s) {
            return s.date === body.date && (s.court_id === body.court_id || s.coach_id === body.coach_id) &&
              !(body.end_at <= s.start_at || body.start_at >= s.end_at);
          })[0];
          if (clash) return fail(400, 'session_conflict', 'Court or coach already booked at that time');
        }
        var created = Object.assign({ id: PT.fixtures.uuid(9500 + table.length) }, body);
        table.push(created);
        return resolve(created);
      }
      if (method === 'PATCH' && id) {
        var target = table.filter(function (r) { return r.id === id; })[0];
        if (!target) return fail(404, 'not_found', head + ' not found');
        Object.assign(target, body);
        return resolve(target);
      }
      if (method === 'DELETE' && id) {
        var i = table.findIndex(function (r) { return r.id === id; });
        if (i < 0) return fail(404, 'not_found', head + ' not found');
        table.splice(i, 1);
        return resolve(null);
      }
      fail(400, 'bad_request', 'unsupported ' + method + ' ' + path);
    });
  }

  PT.ApiError = ApiError;
  PT.http = http;
  PT.sessionEdits = sessionEdits;
})(window.PT = window.PT || {});
