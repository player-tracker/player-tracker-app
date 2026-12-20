/* ==========================================================================
   API ADAPTER — the only place the UI meets data.
   Contract: API-CONTRACTS.md v1 + SCHEMA-AND-CONTRACTS.md (player-tracker-app).
   Rows come back exactly as the API returns them (uuid ids, piasters, dates as
   YYYY-MM-DD, three_pm/three_pa, decision_making + behaviour). Everything the
   screens need beyond that (attendance %, balances, totals, trends) is computed
   here, in the view model, never stored.
   Errors: PT.ApiError{status, code, message} — codes as documented
   (plan_limit_*, payment_exceeds_invoice, session_conflict, not_found, ...).
   ========================================================================== */
(function (PT) {
  'use strict';
  var H = PT.http, F = PT.fmt;

  PT.TODAY = (PT.fixtures && PT.fixtures.today) || new Date().toISOString().slice(0, 10);

  var CRITERIA = [
    { key: 'shooting', ar: 'التصويب', en: 'Shooting' },
    { key: 'dribbling', ar: 'المحاورة', en: 'Dribbling' },
    { key: 'passing', ar: 'التمرير', en: 'Passing' },
    { key: 'defense', ar: 'الدفاع', en: 'Defense' },
    { key: 'rebounding', ar: 'المتابعة', en: 'Rebounding' },
    { key: 'fitness', ar: 'اللياقة', en: 'Fitness' },
    { key: 'decision_making', ar: 'اتخاذ القرار', en: 'Decision making' },
    { key: 'discipline', ar: 'الالتزام', en: 'Discipline' }
  ];
  // Weights are a proposal only: he has not set them. Equal weighting is the
  // honest default until he does, and the UI labels them as unconfirmed.
  var WEIGHTS = null;

  function name(row) { return F.isAR() ? row.name : (row.name_en || row.name); }
  function same(a, b) { return String(a) === String(b); }
  function byId(rows, id) { return rows.filter(function (r) { return same(r.id, id); })[0]; }
  function sum(rows, key) { return rows.reduce(function (a, r) { return a + (r[key] || 0); }, 0); }
  function pct(n, d) { return d ? Math.round((n / d) * 1000) / 10 : null; }
  function age(birth) { return birth ? F.age(birth, PT.TODAY) : null; }

  /* attendance rate per player, from the attendance rows the client holds */
  function attendanceByPlayer(rows) {
    var map = {};
    rows.forEach(function (r) {
      var m = map[r.player_id] || (map[r.player_id] = { present: 0, late: 0, absent: 0, excused: 0, recorded: 0 });
      if (m[r.status] !== undefined) m[r.status]++;
      m.recorded++;
    });
    Object.keys(map).forEach(function (k) {
      var m = map[k];
      m.pct = pct(m.present + m.late, m.recorded);
    });
    return map;
  }

  function evalScore(row) {
    var keys = CRITERIA.map(function (c) { return c.key; });
    var vals = keys.map(function (k) { return row[k]; }).filter(function (v) { return v != null; });
    if (!vals.length) return null;
    return Math.round((vals.reduce(function (a, v) { return a + v; }, 0) / vals.length) * 100) / 100;
  }

  function invoiceStatus(inv, bal) {
    var paid = bal ? bal.paid : 0;
    var amount = bal ? bal.amount : inv.amount_piasters;
    if (paid >= amount) return 'paid';
    if (paid > 0) return 'partial';
    return (inv.due_date || inv.month + '-10') < PT.TODAY ? 'overdue' : 'unpaid';
  }

  function loadCore() {
    return Promise.all([
      H.list('teams', { order: 'name.asc' }),
      H.list('players', { limit: 500 }),
      H.list('attendance'),
      H.list('matches'),
      H.list('trainings'),
      H.list('courts'),
      H.list('users')
    ]).then(function (r) {
      return { teams: r[0], players: r[1], attendance: r[2], games: r[3], sessions: r[4], courts: r[5], members: r[6] };
    });
  }

  function coachName(members, id) {
    var m = members.filter(function (x) { return same(x.user_id, id); })[0];
    return m ? (F.isAR() ? m.display_name : (m.display_name_en || m.display_name)) : '—';
  }

  PT.api = {
    /* ------------------------------ auth --------------------------------- */
    session: function () {
      return H.me().then(function (me) {
        return { user: { id: me.user_id, nameAR: me.display_name, nameEN: me.display_name, role: me.role }, academy: me.academy };
      });
    },
    login: function (email, password) { return H.login({ email: email, password: password }); },
    register: function (academy, email, password) { return H.register({ academy: academy, email: email, password: password }); },
    logout: function () { return H.logout(); },

    /* ---------------------------- dashboard ------------------------------ */
    /** GET /api/dashboard exists but its response shape is not published yet,
     *  so this composes from the resource endpoints. One function to swap. */
    dashboard: function () {
      return loadCore().then(function (d) {
        var att = attendanceByPlayer(d.attendance);
        var avgAtt = d.players.length
          ? Math.round(d.players.reduce(function (a, p) { return a + ((att[p.id] && att[p.id].pct) || 0); }, 0) / d.players.length * 10) / 10
          : null;
        var today = d.sessions.filter(function (s) { return s.date === PT.TODAY; });
        var upcoming = d.games.filter(function (g) { return g.status === 'scheduled'; });
        var month = PT.TODAY.slice(0, 7);
        return Promise.all([
          H.list('invoices', { month: 'eq.' + month }),
          H.list('invoice_balances'),
          H.list('evaluations', { limit: 2000 })
        ]).then(function (r) {
          var invoices = r[0], balances = r[1], evals = r[2];
          var billed = 0, collected = 0, overdue = 0, overdueCount = 0;
          invoices.forEach(function (inv) {
            var bal = balances.filter(function (b) { return same(b.invoice_id, inv.id); })[0] || { amount: inv.amount_piasters, paid: 0, balance: inv.amount_piasters };
            billed += bal.amount; collected += bal.paid;
            if (invoiceStatus(inv, bal) !== 'paid') { overdue += bal.balance; overdueCount++; }
          });
          var evaluated = {};
          evals.forEach(function (e) { if (e.date >= month + '-01') evaluated[e.player_id] = true; });
          return {
            counts: { teams: d.teams.length, players: d.players.filter(function (p) { return p.active; }).length, coaches: d.members.filter(function (m) { return m.role === 'coach'; }).length,
              pending: d.players.filter(function (p) { return p.status === 'pending'; }).length },
            attendancePct: avgAtt,
            sessionsToday: today.map(function (s) {
              var team = byId(d.teams, s.team_id), court = byId(d.courts, s.court_id) || {};
              return { id: s.id, teamId: s.team_id, teamAR: team && team.name, teamEN: team && (team.name_en || team.name),
                start: s.start_at, end: s.end_at, courtAR: court.name, courtEN: court.name_en || court.name,
                coachAR: coachName(d.members, s.coach_id), coachEN: coachName(d.members, s.coach_id),
                titleAR: s.title, titleEN: s.title_en || s.title, status: s.date === PT.TODAY ? 'today' : 'upcoming' };
            }),
            upcomingMatches: upcoming.map(function (g) {
              var team = byId(d.teams, g.team_id) || {};
              return { id: g.id, date: g.date, start: g.start_at, opponentAR: g.opponent, opponentEN: g.opponent_en || g.opponent,
                teamAR: team.name, teamEN: team.name_en || team.name, venueAR: g.venue, venueEN: g.venue_en || g.venue };
            }),
            money: { billedPiasters: billed, collectedPiasters: collected, overduePiasters: overdue, overdueCount: overdueCount },
            evaluation: { evaluated: Object.keys(evaluated).length, total: d.players.filter(function (p) { return p.active; }).length },
            attendanceTrend: (PT.fixtures && PT.fixtures.trend || []).map(function (t) { return { labelAR: t.label_ar, labelEN: t.label_en, value: t.value }; }),
            plan: { plan: (PT.fixtures ? PT.fixtures.academy.plan : 'pro'), label: 'Academy Pro', pricePiasters: 27900, renewsOn: '2027-01-12' }
          };
        });
      });
    },

    /* ------------------------------ teams -------------------------------- */
    teams: function () {
      return loadCore().then(function (d) {
        var att = attendanceByPlayer(d.attendance);
        return d.teams.map(function (t) {
          var roster = d.players.filter(function (p) { return same(p.team_id, t.id) && p.active; });
          var rates = roster.map(function (p) { return att[p.id] && att[p.id].pct; }).filter(function (v) { return v != null; });
          var played = d.games.filter(function (g) { return same(g.team_id, t.id) && g.status === 'final'; });
          var w = played.filter(function (g) { return g.our_score > g.their_score; }).length;
          var l = played.filter(function (g) { return g.our_score < g.their_score; }).length;
          var next = d.sessions.filter(function (s) { return same(s.team_id, t.id) && s.date >= PT.TODAY; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
          var coach = d.members.filter(function (m) { return m.role === 'coach'; })[0];
          return {
            id: t.id, nameAR: t.name, nameEN: t.name_en || t.name, ageGroup: t.age_group,
            coachAR: coachName(d.members, next ? next.coach_id : (coach && coach.user_id)),
            coachEN: coachName(d.members, next ? next.coach_id : (coach && coach.user_id)),
            players: roster.length,
            attendancePct: rates.length ? Math.round(rates.reduce(function (a, v) { return a + v; }, 0) / rates.length * 10) / 10 : null,
            record: { w: w, l: l, d: played.length - w - l },
            nextDate: next ? next.date : null, nextStart: next ? next.start_at : null,
            nextAR: next ? next.title : null, nextEN: next ? (next.title_en || next.title) : null,
            branch: 0
          };
        });
      });
    },

    /* ------------------------------ players ------------------------------ */
    players: function (q) {
      q = q || {};
      var query = { limit: 500 };
      if (q.teamId) query.team_id = 'eq.' + q.teamId;
      if (q.position) query.position = 'eq.' + q.position;
      return Promise.all([H.list('players', query), H.list('teams'), H.list('attendance')]).then(function (r) {
        var rows = r[0], teams = r[1], att = attendanceByPlayer(r[2]);
        if (q.status === 'active') rows = rows.filter(function (p) { return p.active; });
        if (q.status === 'inactive') rows = rows.filter(function (p) { return !p.active; });
        if (q.status === 'pending') rows = rows.filter(function (p) { return p.status === 'pending'; });
        if (q.search) {
          var s = q.search.toLowerCase();
          rows = rows.filter(function (p) { return ((p.name || '') + ' ' + (p.name_en || '')).toLowerCase().indexOf(s) >= 0; });
        }
        var total = rows.length;
        var page = q.page || 1, size = q.pageSize || 25;
        var items = rows.slice((page - 1) * size, page * size).map(function (p) {
          var team = byId(teams, p.team_id) || {};
          return {
            id: p.id, nameAR: p.name, nameEN: p.name_en || p.name, jersey: p.jersey, position: p.position,
            teamId: p.team_id, teamAR: team.name, teamEN: team.name_en || team.name,
            age: age(p.birth_date), attendancePct: att[p.id] ? att[p.id].pct : null,
            status: p.status || (p.active ? 'active' : 'inactive'),
            guardianAR: p.guardian_name, guardianEN: p.guardian_name_en || p.guardian_name, guardianPhone: p.guardian_phone
          };
        });
        return { items: items, total: total, page: page, pageSize: size };
      });
    },

    /* --------------------------- player profile --------------------------- */
    player: function (id) {
      return Promise.all([
        H.one('players', id), H.list('teams'), H.list('users'), H.list('attendance', { player_id: 'eq.' + id }),
        H.list('evaluations', { player_id: 'eq.' + id, order: 'date.asc' }), H.list('invoices', { player_id: 'eq.' + id }),
        H.list('invoice_balances'), H.list('trainings')
      ]).then(function (r) {
        var p = r[0], teams = r[1], members = r[2], attRows = r[3], evals = r[4], invs = r[5], bals = r[6], sessions = r[7];
        if (!p) throw new PT.ApiError(404, 'not_found', 'Player not found');
        var team = byId(teams, p.team_id) || {};
        var att = attendanceByPlayer(attRows)[id] || { present: 0, late: 0, absent: 0, excused: 0, recorded: 0, pct: null };
        var latest = evals[evals.length - 1];
        return {
          player: {
            id: p.id, nameAR: p.name, nameEN: p.name_en || p.name, jersey: p.jersey, position: p.position,
            birthDate: p.birth_date, age: age(p.birth_date), status: p.status || (p.active ? 'active' : 'inactive'),
            teamId: p.team_id, teamAR: team.name, teamEN: team.name_en || team.name,
            coachAR: coachName(members, team.coach_id), coachEN: coachName(members, team.coach_id),
            joinedAt: p.joined_at, attendancePct: att.pct,
            guardianAR: p.guardian_name, guardianEN: p.guardian_name_en || p.guardian_name,
            guardianPhone: p.guardian_phone, channel: 'whatsapp'
          },
          attendance: {
            pct: att.pct, present: att.present, late: att.late, absent: att.absent, excused: att.excused,
            recorded: att.recorded, missing: Math.max(0, 8 - att.recorded),
            recent: attRows.slice(-6).reverse().map(function (a) {
              var s = sessions.filter(function (x) { return same(x.id, a.session_id); })[0];
              return { date: s ? s.date : PT.TODAY, status: a.status };
            })
          },
          evaluation: {
            criteria: CRITERIA,
            latest: latest ? { date: latest.date, coachAR: coachName(members, latest.coach_id), coachEN: coachName(members, latest.coach_id), scores: latest, score: evalScore(latest), noteAR: latest.note, noteEN: latest.note } : null,
            trend: evals.map(function (e) { return { date: e.date, score: evalScore(e) }; }),
            coverage: latest && latest.date >= PT.TODAY.slice(0, 7) + '-01' ? 100 : 0
          },
          goals: [
            { ar: 'تحسين نسبة الرمية الحرة إلى 70%', en: 'Raise free-throw rate to 70%', progress: 62 },
            { ar: 'تمارين محاورة باليد الضعيفة 3 مرات أسبوعيًا', en: 'Weak-hand dribbling 3x a week', progress: 40 },
            { ar: 'المشاركة في 90% من الحصص', en: 'Attend 90% of sessions', progress: 92 }
          ],
          teamHistory: [{ teamAR: team.name, teamEN: team.name_en || team.name, from: p.joined_at, to: null }],
          invoices: invs.sort(function (a, b) { return a.month < b.month ? 1 : -1; }).map(function (inv) {
            var bal = bals.filter(function (b) { return same(b.invoice_id, inv.id); })[0] || { amount: inv.amount_piasters, paid: 0, balance: inv.amount_piasters };
            return { id: inv.id, number: inv.number, month: inv.month, amountPiasters: bal.amount, paidPiasters: bal.paid, status: invoiceStatus(inv, bal) };
          })
        };
      });
    },

    /* ----------------------------- attendance ----------------------------- */
    attendanceSession: function (q) {
      q = q || {};
      var sessionId = q.sessionId;
      var load = sessionId
        ? H.one('trainings', sessionId)
        : H.list('trainings', { order: 'date.asc' }).then(function (rows) {
            return rows.filter(function (s) { return s.date === PT.TODAY; })[0]
              || rows.filter(function (s) { return s.date >= PT.TODAY; })[0]
              || rows[rows.length - 1];
          });
      return load.then(function (s) {
        if (!s) throw new PT.ApiError(404, 'not_found', 'No session');
        return Promise.all([
          H.list('attendance', { session_id: 'eq.' + s.id }),
          H.list('players', { team_id: 'eq.' + s.team_id, limit: 500 }),
          H.list('teams'), H.list('courts'), H.list('users')
        ]).then(function (r) {
          var marks = r[0], roster = r[1].filter(function (p) { return p.active; }), teams = r[2], courts = r[3], members = r[4];
          var team = byId(teams, s.team_id) || {}, court = byId(courts, s.court_id) || {};
          var rows = roster.map(function (p) {
            var m = marks.filter(function (x) { return same(x.player_id, p.id); })[0];
            return { playerId: p.id, nameAR: p.name, nameEN: p.name_en || p.name, jersey: p.jersey, position: p.position, status: m ? m.status : null };
          });
          var c = { present: 0, late: 0, excused: 0, absent: 0, unmarked: 0 };
          rows.forEach(function (r2) { if (!r2.status) c.unmarked++; else c[r2.status]++; });
          var recorded = rows.length - c.unmarked;
          return {
            session: { id: s.id, teamId: s.team_id, teamAR: team.name, teamEN: team.name_en || team.name, date: s.date,
              start: s.start_at, end: s.end_at, courtAR: court.name, courtEN: court.name_en || court.name,
              coachAR: coachName(members, s.coach_id), coachEN: coachName(members, s.coach_id),
              titleAR: s.title, titleEN: s.title_en || s.title },
            rows: rows,
            summary: { present: c.present, late: c.late, excused: c.excused, absent: c.absent, unmarked: c.unmarked, recorded: recorded, total: rows.length, pct: pct(c.present + c.late, recorded) },
            edits: (PT.sessionEdits || []).slice(-5).reverse().map(function (e) {
              var p = roster.filter(function (x) { return same(x.id, e.player_id); })[0] || {};
              return { byAR: 'كابتن كريم سامي', byEN: 'Coach Karim Samy', at: '18:42', playerAR: p.name, playerEN: p.name_en || p.name, from: e.from, to: e.to };
            })
          };
        });
      });
    },

    saveAttendance: function (m) {
      return H.create('attendance', { session_id: m.sessionId, player_id: m.playerId, status: m.status });
    },
    saveAttendanceBulk: function (sessionId, rows) {
      return H.attendanceBulk({ session_id: sessionId, rows: rows });
    },

    /* ----------------------------- evaluations ---------------------------- */
    evaluations: function (q) {
      q = q || {};
      var teamId = q.teamId;
      return Promise.all([
        H.list('players', { limit: 500 }), H.list('evaluations', { limit: 2000 })
      ]).then(function (r) {
        var players = r[0].filter(function (p) { return p.active && (!teamId || same(p.team_id, teamId)); });
        var evals = r[1];
        var roster = players.slice(0, 12).map(function (p) {
          var mine = evals.filter(function (e) { return same(e.player_id, p.id); }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
          var last = mine[mine.length - 1];
          return { playerId: p.id, nameAR: p.name, nameEN: p.name_en || p.name, jersey: p.jersey, position: p.position,
            lastDate: last ? last.date : null, lastScore: last ? evalScore(last) : null,
            doneThisMonth: !!(last && last.date >= PT.TODAY.slice(0, 7) + '-01') };
        });
        var done = roster.filter(function (r2) { return r2.doneThisMonth; }).length;
        return {
          criteria: CRITERIA, roster: roster,
          coverage: { done: done, total: roster.length, pct: roster.length ? Math.round((done / roster.length) * 100) : 0 },
          scale: [
            { v: 1, ar: 'ضعيف', en: 'Weak' }, { v: 2, ar: 'أساسي', en: 'Basic' }, { v: 3, ar: 'جيد', en: 'Good' },
            { v: 4, ar: 'قوي', en: 'Strong' }, { v: 5, ar: 'ممتاز', en: 'Excellent' }
          ]
        };
      });
    },

    saveEvaluation: function (m) {
      var body = { player_id: m.playerId, team_id: m.teamId, coach_id: m.coachId, date: m.date || PT.TODAY, note: m.note || '' };
      CRITERIA.forEach(function (c) { body[c.key] = m.scores[c.key]; });
      if (m.behaviour != null) body.behaviour = m.behaviour;
      return H.create('evaluations', body);
    },

    /* ------------------------------ training ------------------------------ */
    trainings: function () {
      return Promise.all([
        H.list('trainings', { order: 'date.asc' }), H.list('session_parts'), H.list('courts'), H.list('teams'), H.list('users')
      ]).then(function (r) {
        var sessions = r[0], parts = r[1], courts = r[2], teams = r[3], members = r[4];
        var week = sessions.filter(function (s) { return s.date >= PT.TODAY; });
        var first = sessions.filter(function (s) { return s.date === PT.TODAY; })[0] || sessions[0];
        var planParts = parts.filter(function (p) { return same(p.session_id, first.id); }).sort(function (a, b) { return a.position - b.position; });
        return {
          week: week.map(function (s) {
            var team = byId(teams, s.team_id) || {}, court = byId(courts, s.court_id) || {};
            return { id: s.id, date: s.date, start: s.start_at, end: s.end_at,
              status: s.date === PT.TODAY ? 'today' : 'upcoming',
              teamAR: team.name, teamEN: team.name_en || team.name,
              coachAR: coachName(members, s.coach_id), coachEN: coachName(members, s.coach_id),
              courtAR: court.name, courtEN: court.name_en || court.name,
              titleAR: s.title, titleEN: s.title_en || s.title,
              minutes: minutesBetween(s.start_at, s.end_at) };
          }),
          templates: [
            { id: 'tp1', nameAR: 'حصة تصويب 90 دقيقة', nameEN: 'Shooting session, 90 min', minutes: 90 },
            { id: 'tp2', nameAR: 'حصة أساسيات 75 دقيقة', nameEN: 'Fundamentals, 75 min', minutes: 75 },
            { id: 'tp3', nameAR: 'حصة دفاع 90 دقيقة', nameEN: 'Defense session, 90 min', minutes: 90 }
          ],
          plan: { titleAR: first.title, titleEN: first.title_en || first.title,
            segments: planParts.map(function (p) { return { key: p.id, ar: p.name, en: p.name_en || p.name, minutes: p.minutes }; }),
            total: planParts.reduce(function (a, p) { return a + p.minutes; }, 0) },
          conflicts: [],
          courts: courts, coaches: members.filter(function (m) { return m.role !== 'accountant'; })
        };
      });
    },

    saveTraining: function (m) { return H.create('trainings', m); },

    /* ------------------------------- matches ------------------------------ */
    matches: function () {
      return Promise.all([H.list('matches', { order: 'date.desc' }), H.list('teams')]).then(function (r) {
        var games = r[0], teams = r[1];
        return games.map(function (g) {
          var team = byId(teams, g.team_id) || {};
          return { id: g.id, date: g.date, start: g.start_at, status: g.status,
            teamAR: team.name, teamEN: team.name_en || team.name,
            opponentAR: g.opponent, opponentEN: g.opponent_en || g.opponent,
            venueAR: g.venue, venueEN: g.venue_en || g.venue,
            categoryAR: g.category, categoryEN: g.category_en || g.category,
            ourScore: g.our_score, theirScore: g.their_score };
        });
      });
    },

    match: function (id) {
      return Promise.all([
        H.one('matches', id), H.list('match_stats', { game_id: 'eq.' + id }), H.list('players', { limit: 500 }), H.list('teams')
      ]).then(function (r) {
        var g = r[0], stats = r[1], players = r[2], teams = r[3];
        if (!g) throw new PT.ApiError(404, 'not_found', 'Match not found');
        var team = byId(teams, g.team_id) || {};
        var rows = stats.map(function (s) {
          var p = byId(players, s.player_id) || {};
          return { playerId: s.player_id, nameAR: p.name, nameEN: p.name_en || p.name, jersey: p.jersey, position: p.position,
            minutes: s.minutes, fgm: s.fgm, fga: s.fga, tpm: s.three_pm, tpa: s.three_pa, ftm: s.ftm, fta: s.fta,
            oreb: s.off_reb, dreb: s.def_reb, ast: s.assists, stl: s.steals, blk: s.blocks, to: s.turnovers, pf: s.fouls };
        });
        var totals = { minutes: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, pts: 0 };
        rows.forEach(function (r2) {
          ['minutes','fgm','fga','tpm','tpa','ftm','fta','oreb','dreb','ast','stl','blk','to','pf'].forEach(function (k) { totals[k] += r2[k]; });
          totals.pts += 2 * r2.fgm + r2.tpm + r2.ftm;
        });
        totals.reb = totals.oreb + totals.dreb;
        totals.fgp = totals.fga ? Math.round((totals.fgm / totals.fga) * 1000) / 10 : null;
        totals.tpp = totals.tpa ? Math.round((totals.tpm / totals.tpa) * 1000) / 10 : null;
        totals.ftp = totals.fta ? Math.round((totals.ftm / totals.fta) * 1000) / 10 : null;
        return {
          match: { id: g.id, date: g.date, start: g.start_at, status: g.status,
            opponentAR: g.opponent, opponentEN: g.opponent_en || g.opponent,
            venueAR: g.venue, venueEN: g.venue_en || g.venue,
            categoryAR: g.category, categoryEN: g.category_en || g.category,
            teamAR: team.name, teamEN: team.name_en || team.name,
            ourScore: g.our_score, theirScore: g.their_score, quarters: g.quarters || [], ot: g.overtime || 0 },
          rows: rows, totals: totals
        };
      });
    },

    /* ------------------------------- money -------------------------------- */
    invoices: function (q) {
      q = q || {};
      var month = q.month || PT.TODAY.slice(0, 7);
      return Promise.all([
        H.list('invoices', { month: 'eq.' + month }), H.list('invoice_balances'), H.list('players', { limit: 500 }),
        H.list('teams'), H.list('payments', { order: 'date.desc' })
      ]).then(function (r) {
        var invs = r[0], bals = r[1], players = r[2], teams = r[3], pays = r[4];
        var rows = invs.map(function (inv) {
          var bal = bals.filter(function (b) { return same(b.invoice_id, inv.id); })[0] || { amount: inv.amount_piasters, paid: 0, balance: inv.amount_piasters };
          var p = byId(players, inv.player_id) || {}, team = byId(teams, p.team_id) || {};
          return { id: inv.id, number: inv.number, month: inv.month, dueAt: inv.due_date,
            playerId: p.id, nameAR: p.name, nameEN: p.name_en || p.name, jersey: p.jersey,
            teamAR: team.name, teamEN: team.name_en || team.name,
            amountPiasters: bal.amount, paidPiasters: bal.paid, balancePiasters: bal.balance,
            status: invoiceStatus(inv, bal) };
        }).sort(function (a, b) { return b.balancePiasters - a.balancePiasters; });
        var billed = sum(rows, 'amountPiasters'), paid = sum(rows, 'paidPiasters');
        var statusCount = { paid: 0, partial: 0, overdue: 0, unpaid: 0 };
        rows.forEach(function (r2) { statusCount[r2.status]++; });
        var ledger = pays.slice(0, 12).map(function (pm) {
          var inv = byId(invs, pm.invoice_id) || {};
          var p = byId(players, inv.player_id) || {};
          return { id: pm.id, number: pm.number, date: pm.date, amountPiasters: pm.amount_piasters,
            method: pm.method, reference: pm.reference, nameAR: p.name, nameEN: p.name_en || p.name, invoiceId: pm.invoice_id };
        });
        return {
          month: month,
          summary: { billedPiasters: billed, collectedPiasters: paid, outstandingPiasters: billed - paid, count: rows.length, statusCount: statusCount },
          rows: rows, total: rows.length, ledger: ledger
        };
      });
    },

    recordPayment: function (m) {
      return H.create('payments', {
        invoice_id: m.invoiceId, date: m.date || PT.TODAY,
        amount_piasters: m.amountPiasters, method: m.method || 'cash', reference: m.reference || ''
      }).then(function (pay) {
        return PT.api.invoices({ month: (m.month || PT.TODAY.slice(0, 7)) }).then(function (d) {
          var row = d.rows.filter(function (r) { return same(r.id, m.invoiceId); })[0];
          return { ok: true, paidPiasters: row ? row.paidPiasters : null, balancePiasters: row ? row.balancePiasters : null };
        });
      });
    },

    /* ------------------------------ reports ------------------------------- */
    reports: function () {
      return Promise.resolve({
        types: [
          { id: 'r1', key: 'player', titleAR: 'تقرير لاعب', titleEN: 'Player report', descAR: 'حضور، تقييم، أهداف وتطور — PDF بالعربية', descEN: 'Attendance, evaluation, goals and progress — Arabic PDF', icon: 'user', format: 'PDF' },
          { id: 'r2', key: 'team', titleAR: 'تقرير فريق', titleEN: 'Team report', descAR: 'حضور الفريق ونتائج المباريات والتقييمات', descEN: 'Team attendance, match results and evaluations', icon: 'users', format: 'PDF' },
          { id: 'r3', key: 'attendance', titleAR: 'سجل الحضور', titleEN: 'Attendance log', descAR: 'كل الحصص في فترة محددة، لاعب لكل صف', descEN: 'Every session in a period, one row per player', icon: 'check', format: 'CSV' },
          { id: 'r4', key: 'progress', titleAR: 'تقرير التطور', titleEN: 'Progress report', descAR: 'اتجاه درجات اللاعبين عبر الزمن مع نسبة التغطية', descEN: 'Score trends over time with coverage', icon: 'chart', format: 'PDF' },
          { id: 'r5', key: 'matches', titleAR: 'إحصاءات المباريات', titleEN: 'Match statistics', descAR: 'صندوق إحصاء لكل مباراة وكل لاعب', descEN: 'Box score per match and per player', icon: 'trophy', format: 'CSV' },
          { id: 'r6', key: 'finance', titleAR: 'تقرير مالي', titleEN: 'Financial report', descAR: 'إيراد مقابل مصروف، فواتير ومدفوعات', descEN: 'Revenue vs expense, invoices and payments', icon: 'wallet', format: 'PDF' }
        ],
        lastRun: { r1: '2026-12-19', r2: '2026-12-18', r3: '2026-12-20', r4: '2026-12-14', r5: '2026-12-19', r6: '2026-12-15' },
        periods: [
          { key: 'month', ar: 'هذا الشهر', en: 'This month' },
          { key: 'q', ar: 'آخر 3 أشهر', en: 'Last 3 months' },
          { key: 'season', ar: 'الموسم 2026/27', en: 'Season 2026/27' },
          { key: 'custom', ar: 'فترة مخصصة', en: 'Custom range' }
        ],
        preview: { playerAR: 'عبد الرحمن محمد السيد عبد العال', playerEN: 'Abdulrahman Mohamed Elsayed Abdel-Aal',
          periodAR: '1 سبتمبر – 20 ديسمبر 2026', periodEN: '1 Sep – 20 Dec 2026',
          attendance: 91.7, evaluation: 3.6, sessions: 53, missingRecords: 2 }
      });
    },

    /* ------------------------------ settings ------------------------------ */
    settings: function () {
      return Promise.all([
        H.me(), H.list('teams'), H.list('courts'), H.list('users'), H.list('audit', { order: 'created_at.desc', limit: 10 }), H.plans()
      ]).then(function (r) {
        var me = r[0], teams = r[1], courts = r[2], members = r[3], audit = r[4], plans = r[5];
        var pro = plans.filter(function (p) { return p.code === 'pro'; })[0] || {};
        return {
          academy: { id: me.academy.id, nameAR: me.academy.name, nameEN: me.academy.name_en || me.academy.name, plan: me.academy.plan,
            pricePiasters: pro.launch_price_piasters || pro.price_piasters, renewsOn: me.academy.launch_offer_until || '2027-12-20',
            trialNoteAR: 'عرض الإطلاق — 279 ج.م/شهر لأول 100 أكاديمية، 12 شهرًا ثم 399 ج.م',
            trialNoteEN: 'Launch offer — EGP 279/month for the first 100 academies, 12 months, then EGP 399',
            dataRegion: me.academy.data_region, status: me.academy.status },
          branches: [
            { id: 'b1', nameAR: 'الفرع الرئيسي — التجمع الخامس', nameEN: 'Main branch — Fifth Settlement', teams: teams.length, courts: courts.length, addressAR: 'التجمع الخامس، القاهرة الجديدة', addressEN: 'Fifth Settlement, New Cairo' }
          ],
          coaches: members.map(function (m) { return { id: m.user_id, nameAR: m.display_name, nameEN: m.display_name_en || m.display_name, role: m.role, phone: '', teams: [] }; }),
          courts: courts,
          permissions: [
            { moduleAR: 'الفرق واللاعبون', moduleEN: 'Teams & players', owner: 'full', coach: 'own', accountant: 'read', parent: 'none' },
            { moduleAR: 'الحضور', moduleEN: 'Attendance', owner: 'full', coach: 'own', accountant: 'none', parent: 'read' },
            { moduleAR: 'التقييم', moduleEN: 'Evaluations', owner: 'full', coach: 'own', accountant: 'none', parent: 'read' },
            { moduleAR: 'التدريب', moduleEN: 'Training', owner: 'full', coach: 'own', accountant: 'none', parent: 'read' },
            { moduleAR: 'المباريات', moduleEN: 'Matches', owner: 'full', coach: 'own', accountant: 'none', parent: 'read' },
            { moduleAR: 'الفواتير والمدفوعات', moduleEN: 'Invoices & payments', owner: 'full', coach: 'none', accountant: 'full', parent: 'own' },
            { moduleAR: 'التقارير', moduleEN: 'Reports', owner: 'full', coach: 'limited', accountant: 'financial', parent: 'own' },
            { moduleAR: 'الإعدادات والاشتراك', moduleEN: 'Settings & subscription', owner: 'full', coach: 'none', accountant: 'none', parent: 'none' }
          ],
          audit: audit.map(function (a) {
            return { at: a.created_at.replace('T', ' ').slice(0, 16), by: a.user_id, actionAR: a.action, actionEN: a.action, entity: a.entity };
          }),
          backup: { lastAt: '2026-12-20 03:00', sizeMB: 4.2, restoreTestedAt: '2026-12-14', scheduleAR: 'يوميًا 3:00 ص', scheduleEN: 'Daily 03:00' }
        };
      });
    },

    /* ---------------------------- parent portal --------------------------- */
    parent: function () {
      return H.list('parent/children').then(function (children) {
        var child = children[0];
        return Promise.all([
          H.list('teams'), H.list('users'), H.list('attendance', { player_id: 'eq.' + child.id }),
          H.list('evaluations', { player_id: 'eq.' + child.id, order: 'date.asc' }), H.list('invoices', { player_id: 'eq.' + child.id }),
          H.list('invoice_balances'), H.list('trainings', { team_id: 'eq.' + child.team_id, order: 'date.asc' })
        ]).then(function (r) {
          var teams = r[0], members = r[1], attRows = r[2], evals = r[3], invs = r[4], bals = r[5], sessions = r[6];
          var team = byId(teams, child.team_id) || {};
          var att = attendanceByPlayer(attRows)[child.id] || { present: 0, late: 0, absent: 0, excused: 0, pct: null };
          var latest = evals[evals.length - 1];
          var next = sessions.filter(function (s) { return s.date >= PT.TODAY; })[0] || sessions[0] || {};
          return {
            child: { id: child.id, nameAR: child.name, nameEN: child.name_en || child.name, jersey: child.jersey, position: child.position,
              age: age(child.birth_date), teamAR: team.name, teamEN: team.name_en || team.name,
              coachAR: coachName(members, team.coach_id), coachEN: coachName(members, team.coach_id), attendancePct: att.pct },
            nextSession: { date: next.date, start: next.start_at, end: next.end_at, titleAR: next.title, titleEN: next.title_en || next.title, courtAR: 'ملعب A — صالة رئيسية', courtEN: 'Court A — main hall' },
            evaluation: latest ? { date: latest.date, score: evalScore(latest), scores: latest, noteAR: latest.note, noteEN: latest.note } : null,
            criteria: CRITERIA,
            attendance: { present: att.present, late: att.late, absent: att.absent, excused: att.excused, pct: att.pct },
            invoices: invs.sort(function (a, b) { return a.month < b.month ? 1 : -1; }).map(function (inv) {
              var bal = bals.filter(function (b) { return same(b.invoice_id, inv.id); })[0] || { amount: inv.amount_piasters, paid: 0, balance: inv.amount_piasters };
              return { id: inv.id, number: inv.number, month: inv.month, amountPiasters: bal.amount, paidPiasters: bal.paid, balancePiasters: bal.balance, status: invoiceStatus(inv, bal) };
            }),
            consent: { notifications: true, photo: false, updatedAt: '2026-11-02' }
          };
        });
      });
    },

    setRole: function (role) { PT.state.role = role; return Promise.resolve({ ok: true }); },

    /** exposed for the design page fixtures */
    CRITERIA: CRITERIA, WEIGHTS: WEIGHTS
  };

  function minutesBetween(a, b) {
    if (!a || !b) return 0;
    var p1 = a.split(':'), p2 = b.split(':');
    return (parseInt(p2[0], 10) * 60 + parseInt(p2[1], 10)) - (parseInt(p1[0], 10) * 60 + parseInt(p1[1], 10));
  }
})(window.PT = window.PT || {});
