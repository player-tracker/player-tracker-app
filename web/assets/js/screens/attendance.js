/* Attendance — one session, one row per player, four states.
   Session-based (session_id) per the spec's upgrade note; the old
   player-per-date model is what the live app still uses. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  var STATE_ORDER = ['present', 'late', 'excused', 'absent'];

  function stateClass(s) {
    return s === 'present' ? 'pt-seg--ok' : s === 'late' ? 'pt-seg--late' : s === 'excused' ? 'pt-seg--excused' : 'pt-seg--absent';
  }

  PT.screens.attendance = {
    render: async function () {
      var d = await PT.api.attendanceSession({});
      PT._sessionId = d.session.id;
      var s = d.session, sum = d.summary;

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('الحضور', 'Attendance')) + '</h1>' +
        '<p>' + U.esc(T('حصة واحدة · سجّل الحضور لكل لاعب', 'One session · mark each player')) + '</p></div>' +
        '<div class="pt-pagehead__actions">' +
          '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="all-present">' + U.icon('check') + U.esc(T('تحضير الجميع', 'Mark all present')) + '</button>' +
          '<button class="pt-btn pt-btn--ghost pt-btn--sm" data-action="clear-all">' + U.esc(T('مسح', 'Clear')) + '</button>' +
        '</div></div>';

      var sessionCard = '<section class="pt-card">' +
        '<div class="pt-row" style="gap:var(--pt-s3);align-items:flex-start;flex-wrap:wrap">' +
          '<div style="min-width:0;flex:1 1 200px">' +
            '<div class="pt-row" style="gap:6px;flex-wrap:wrap">' + U.badge(F.isAR() ? s.teamAR : s.teamEN, 'brand') + U.badge(s.titleAR && F.isAR() ? s.titleAR : s.titleEN) + '</div>' +
            '<div class="pt-h2 pt-bold" style="margin-top:6px;font-size:var(--pt-fs-lg)">' + U.esc(F.dateLong(s.date)) + '</div>' +
            '<div class="pt-small pt-muted">' + U.esc(F.time(s.start) + ' – ' + F.time(s.end) + ' · ' + (F.isAR() ? s.courtAR : s.courtEN) + ' · ' + (F.isAR() ? s.coachAR : s.coachEN)) + '</div>' +
          '</div>' +
          '<div style="text-align:center"><b class="pt-num" style="font-size:var(--pt-fs-2xl);display:block;line-height:1">' + (sum.pct == null ? '—' : F.pct(sum.pct, 1)) + '</b>' +
          '<span class="pt-xs pt-muted">' + U.esc(T('حضور الحصة', 'Session rate')) + '</span></div>' +
        '</div>' +
      '</section>';

      var summary = '<div class="pt-card pt-card--flush"><div class="pt-att__summary">' +
        [['present', sum.present], ['late', sum.late], ['excused', sum.excused], ['absent', sum.absent]].map(function (x) {
          return '<div class="pt-att__stat"><b style="color:var(--pt-' + (x[0] === 'present' ? 'ok' : x[0] === 'late' ? 'warn' : x[0] === 'excused' ? 'info' : 'bad') + '-ink)">' + F.int(x[1]) + '</b>' +
            '<span>' + U.esc(U.statusLabel(x[0])) + '</span></div>';
        }).join('') +
      '</div>' +
      '<div class="pt-row" style="padding:var(--pt-s2) var(--pt-s4);gap:var(--pt-s2);flex-wrap:wrap">' +
        '<span class="pt-xs pt-muted">' + U.esc(T('مسجّل', 'Recorded') + ': ') + U.ratio(F.int(sum.recorded), F.int(sum.total)) + '</span>' +
        '<span class="pt-spacer"></span>' +
        (sum.unmarked ? '<span class="pt-badge pt-badge--warn">' + U.esc(F.int(sum.unmarked) + ' ' + T('لم يُسجّل', 'not marked')) + '</span>' : '<span class="pt-badge pt-badge--ok">' + U.esc(T('كل اللاعبين مسجلين', 'Everyone marked')) + '</span>') +
      '</div></div>';

      var rows = d.rows.map(function (r) {
        var seg = STATE_ORDER.map(function (st) {
          return '<button data-action="mark" data-player="' + r.playerId + '" data-status="' + st + '" aria-pressed="' + (r.status === st) + '" aria-label="' + U.esc(U.statusLabel(st)) + '">' + U.esc(U.statusLabel(st)) + '</button>';
        }).join('');
        return '<div class="pt-att">' +
          '<span class="pt-att__num">' + F.int(r.jersey) + '</span>' +
          '<span class="pt-att__name">' + U.esc(F.isAR() ? r.nameAR : r.nameEN) + '</span>' +
          '<div class="pt-seg ' + stateClass(r.status) + '" role="group" aria-label="' + U.esc(T('حالة الحضور', 'Attendance state')) + '">' + seg + '</div>' +
        '</div>';
      }).join('');

      var roster = '<section class="pt-card pt-card--flush">' +
        '<header class="pt-card__head"><h2>' + U.esc(T('قائمة الحصة', 'Session roster')) + '</h2><span class="pt-spacer"></span>' +
          '<span class="pt-xs pt-muted">' + U.esc(F.int(sum.total) + ' ' + T('لاعب', 'players')) + '</span></header>' +
        rows +
        '<footer class="pt-card__foot pt-row" style="gap:var(--pt-s2)">' +
          '<span class="pt-hint" style="flex:1;min-width:0">' + U.esc(T('الحفظ فوري لكل لاعب. النسبة تتحدث تلقائيًا.', 'Each mark saves immediately. The rate updates itself.')) + '</span>' +
          '<button class="pt-btn pt-btn--primary pt-btn--sm" data-action="done">' + U.esc(T('إنهاء الحصة', 'Finish session')) + '</button>' +
        '</footer></section>';

      var edits = U.card(T('مراجعة التعديلات', 'Edit trail'), '<div class="pt-stack">' +
        (d.edits.length ? d.edits.map(function (e) {
          return '<div class="pt-row" style="gap:var(--pt-s2);align-items:flex-start">' + U.icon('edit', '') +
            '<div style="min-width:0"><div class="pt-small">' + U.esc(T('غيّر ', 'Changed ') + (F.isAR() ? e.playerAR : e.playerEN) + ' ' + T('من ', 'from ') + U.statusLabel(e.from) + ' ' + T('إلى ', 'to ') + U.statusLabel(e.to)) + '</div>' +
            '<div class="pt-xs pt-muted">' + U.esc((F.isAR() ? e.byAR : e.byEN) + ' · ' + e.at) + '</div></div></div>';
        }).join('') : '<p class="pt-hint">' + U.esc(T('مفيش تعديلات بعد التسجيل الأول.', 'No edits after the first save.')) + '</p>') +
        '<p class="pt-hint">' + U.esc(T('كل تعديل بيتسجل باسم المدرب والوقت، للمراجعة من مالك الأكاديمية.', 'Every change is recorded with the coach and time for the owner to review.')) + '</p>' +
      '</div>');

      return head + sessionCard + summary + '<div class="pt-cols">' +
        '<div class="pt-stack" style="gap:var(--pt-s3)">' + roster + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + edits +
          U.card(T('قواعد الحساب', 'How it is counted'), '<p class="pt-hint" style="margin:0">' +
            U.esc(T('معدل الحضور = (حاضر + متأخر) ÷ كل السجلات المكتملة. الحصة اللي بدون تسجيل مش غياب، وبتظهر كـ «لم يُسجّل».',
              'Attendance rate = (present + late) / all completed records. An unrecorded session is not an absence and shows as "not marked".')) + '</p>') +
        '</div></div>';
    },
    actions: {
      mark: function (el) {
        var playerId = el.getAttribute('data-player');
        var status = el.getAttribute('data-status');
        return PT.api.saveAttendance({ sessionId: PT._sessionId, playerId: playerId, status: status }).then(function () {
          PT.app.render();
        });
      },
      'all-present': function () {
        var calls = Array.prototype.map.call(document.querySelectorAll('.pt-att'), function (row) {
          var btn = row.querySelector('[data-status="present"]');
          return btn ? PT.api.saveAttendance({ sessionId: PT._sessionId, playerId: btn.getAttribute('data-player'), status: 'present' }) : null;
        });
        return Promise.all(calls).then(function () { PT.app.render(); U.toast(T('تم تحضير كل اللاعبين', 'Everyone marked present')); });
      },
      'clear-all': function () {
        var calls = Array.prototype.map.call(document.querySelectorAll('.pt-att'), function (row) {
          var btn = row.querySelector('[data-status="absent"]');
          return btn ? PT.api.saveAttendance({ sessionId: PT._sessionId, playerId: btn.getAttribute('data-player'), status: null }) : null;
        });
        return Promise.all(calls).then(function () { PT.app.render(); U.toast(T('تم مسح التسجيل', 'Marks cleared')); });
      },
      done: function () { U.toast(T('الحصة اتحفظت — 12 لاعب', 'Session saved — 12 players')); }
    }
  };
})(window.PT = window.PT || {});
