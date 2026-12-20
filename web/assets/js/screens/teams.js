/* Teams — roster size, attendance, record and the next session per team. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  PT.screens.teams = {
    render: async function (ctx) {
      var teams = await PT.api.teams();
      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('الفرق', 'Teams')) + '</h1>' +
        '<p>' + U.esc(T('4 فرق · 99 لاعبًا في 2 فرع', '4 teams · 99 players across 2 branches')) + '</p></div>' +
        '<div class="pt-pagehead__actions">' +
          (ctx.role === 'owner' ? '<button class="pt-btn pt-btn--primary pt-btn--sm" data-action="new-team">' + U.icon('plus') + U.esc(T('فريق جديد', 'New team')) + '</button>' : '') +
        '</div></div>';

      var cards = teams.map(function (t) {
        var record = t.record.w + '–' + t.record.l + (t.record.d ? '–' + t.record.d : '');
        return '<a class="pt-card" href="#/players" style="text-decoration:none;color:inherit;display:flex;flex-direction:column;gap:var(--pt-s3)">' +
          '<div class="pt-row">' +
            '<div style="min-width:0;flex:1">' +
              '<div class="pt-row" style="gap:8px"><h2 class="pt-truncate">' + U.esc(F.isAR() ? t.nameAR : t.nameEN) + '</h2>' +
              '<span class="pt-badge">' + U.esc(t.ageGroup) + '</span></div>' +
              '<div class="pt-muted pt-small pt-truncate">' + U.esc((F.isAR() ? t.coachAR : t.coachEN) + ' · ' + (F.isAR() ? 'الفرع ' + (t.branch + 1) : 'Branch ' + (t.branch + 1))) + '</div>' +
            '</div>' +
            U.avatar(F.isAR() ? t.nameAR : t.nameEN, 'sm', 'navy') +
          '</div>' +
          '<div class="pt-row" style="gap:var(--pt-s4)">' +
            '<div><b class="pt-num" style="font-size:var(--pt-fs-lg)">' + F.int(t.players) + '</b><div class="pt-xs pt-muted">' + U.esc(T('لاعب', 'players')) + '</div></div>' +
            '<div><b class="pt-num" style="font-size:var(--pt-fs-lg)">' + (t.attendancePct == null ? '—' : F.pct(t.attendancePct, 1)) + '</b><div class="pt-xs pt-muted">' + U.esc(T('الحضور', 'attendance')) + '</div></div>' +
            '<div><b class="pt-num" dir="ltr" style="direction:ltr;display:inline-block;font-size:var(--pt-fs-lg)">' + U.esc(record) + '</b><div class="pt-xs pt-muted">' + U.esc(T('ف–خ–ت', 'W–L–D')) + '</div></div>' +
          '</div>' +
          U.bar(t.attendancePct || 0, (t.attendancePct || 0) >= 85 ? 'ok' : (t.attendancePct || 0) >= 75 ? '' : 'warn') +
          '<div class="pt-row pt-small pt-muted" style="gap:6px;min-width:0">' + U.icon('calendar') +
            '<span class="pt-truncate">' + U.esc(t.nextDate ? F.dateLong(t.nextDate) + ' · ' + F.time(t.nextStart) + ' · ' + (F.isAR() ? t.nextAR : t.nextEN) : T('لا حصص قادمة', 'No upcoming sessions')) + '</span>' +
          '</div>' +
        '</a>';
      }).join('');

      var planNote = '<div class="pt-alert pt-alert--info">' + U.icon('info') +
        '<div>' + U.esc(T('الباقة الحالية Academy Pro: فرق ولاعبون بلا حد. الباقة المجانية تسمح بفريق واحد و25 لاعبًا وحضور فقط.',
          'Current plan Academy Pro: unlimited teams and players. Free allows one team, 25 players and attendance only.')) + '</div></div>';

      return head + planNote + '<div class="pt-grid pt-grid--cards">' + cards + '</div>';
    },
    actions: {
      'new-team': function () {
        U.modal(T('فريق جديد', 'New team'),
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('اسم الفريق', 'Team name')) + '</span><input class="pt-input" placeholder="' + U.esc(T('مثال: تحت 14 سنة', 'e.g. U14')) + '"></label>' +
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('الفئة العمرية', 'Age group')) + '</span><input class="pt-input" placeholder="2012–2013"></label>' +
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('المدرب', 'Coach')) + '</span><select class="pt-select"><option>' + U.esc(T('كابتن كريم سامي', 'Coach Karim Samy')) + '</option><option>' + U.esc(T('كابتن نهى مجدي', 'Coach Noha Magdy')) + '</option></select></label>' +
          '<p class="pt-hint">' + U.esc(T('شاشة تجريبية — الحفظ الحقيقي هيتم على الخادم.', 'Demo screen — real saving happens on the server.')) + '</p>',
          '<button class="pt-btn pt-btn--ghost" data-action="modal-close">' + U.esc(T('إلغاء', 'Cancel')) + '</button>' +
          '<button class="pt-btn pt-btn--primary" data-action="modal-close">' + U.esc(T('حفظ', 'Save')) + '</button>');
      }
    }
  };
})(window.PT = window.PT || {});
