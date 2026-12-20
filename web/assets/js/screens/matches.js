/* Matches — list first, box score on its own route. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  PT.screens.matches = {
    render: async function () {
      var list = await PT.api.matches();
      var final = list.filter(function (m) { return m.status === 'final'; });
      var w = final.filter(function (m) { return m.ourScore > m.theirScore; }).length;
      var l = final.filter(function (m) { return m.ourScore < m.theirScore; }).length;

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('المباريات', 'Matches')) + '</h1>' +
        '<p>' + U.esc(F.int(list.length) + ' ' + T('مباراة', 'matches') + ' · ' + T('سجل ', 'record ') + F.int(w) + '–' + F.int(l)) + '</p></div>' +
        '<div class="pt-pagehead__actions"><button class="pt-btn pt-btn--primary pt-btn--sm" data-action="new-match">' + U.icon('plus') + U.esc(T('مباراة جديدة', 'New match')) + '</button></div></div>';

      var rows = list.map(function (m) {
        var isFinal = m.status === 'final';
        var res = isFinal ? (m.ourScore > m.theirScore ? 'W' : m.ourScore < m.theirScore ? 'L' : 'D') : null;
        var scoreCell = isFinal
          ? '<span class="pt-num pt-bold" dir="ltr" style="direction:ltr;font-size:var(--pt-fs-base)">' + F.int(m.ourScore) + ' – ' + F.int(m.theirScore) + '</span>'
          : '<span class="pt-muted">—</span>';
        return '<a class="pt-rtable__row" href="' + (isFinal ? '#/match/' + m.id : '#/matches') + '">' +
          '<div class="pt-rtable__cell pt-rtable__cell--main"><div class="pt-row" style="gap:8px;min-width:0">' +
            '<div style="min-width:0;flex:1"><div class="pt-bold pt-truncate">' + U.esc((F.isAR() ? m.teamAR : m.teamEN) + ' × ' + (F.isAR() ? m.opponentAR : m.opponentEN)) + '</div>' +
            '<div class="pt-xs pt-muted pt-truncate">' + U.esc(F.dateLong(m.date) + ' · ' + F.time(m.start) + ' · ' + (F.isAR() ? m.venueAR : m.venueEN)) + '</div></div>' +
          '</div></div>' +
          '<div class="pt-rtable__cell"><span class="pt-rtable__label">' + U.esc(T('الفئة', 'Category')) + '</span>' + U.esc(F.isAR() ? m.categoryAR : m.categoryEN) + '</div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num"><span class="pt-rtable__label">' + U.esc(T('النتيجة', 'Score')) + '</span>' + scoreCell + '</div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num"><span class="pt-rtable__label">' + U.esc(T('الحالة', 'Status')) + '</span>' +
            (res ? '<span class="pt-badge pt-badge--' + (res === 'W' ? 'ok' : res === 'L' ? 'bad' : 'warn') + '">' + U.esc(res === 'W' ? T('فوز', 'Win') : res === 'L' ? T('خسارة', 'Loss') : T('تعادل', 'Draw')) + '</span> ' : '') +
            U.statusBadge(m.status) + '</div>' +
        '</a>';
      }).join('');

      var table = '<section class="pt-card pt-card--flush"><div class="pt-rtable" style="--cols:minmax(0,2.4fr) 1fr .8fr 1fr">' +
        '<div class="pt-rtable__head"><span>' + U.esc(T('المباراة', 'Match')) + '</span><span>' + U.esc(T('الفئة', 'Category')) + '</span>' +
        '<span style="text-align:end">' + U.esc(T('النتيجة', 'Score')) + '</span><span style="text-align:end">' + U.esc(T('الحالة', 'Status')) + '</span></div>' +
        rows + '</div></section>';

      var next = list.filter(function (m) { return m.status === 'scheduled'; })[0];
      var nextCard = next ? U.card(T('المباراة القادمة', 'Next match'), '<div class="pt-stack">' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-small pt-muted">' + U.esc(F.dateLong(next.date)) + '</span>' + U.badge(F.time(next.start)) + '</div>' +
        '<div class="pt-bold">' + U.esc((F.isAR() ? next.teamAR : next.teamEN) + ' × ' + (F.isAR() ? next.opponentAR : next.opponentEN)) + '</div>' +
        '<div class="pt-xs pt-muted">' + U.esc(F.isAR() ? next.venueAR : next.venueEN) + '</div>' +
        '<a class="pt-btn pt-btn--secondary pt-btn--sm pt-btn--block" href="#/training">' + U.esc(T('تحضير الحصة', 'Prepare the session')) + '</a></div>') : '';

      var record = U.card(T('سجل الموسم', 'Season record'), '<div class="pt-row" style="gap:var(--pt-s4);justify-content:space-between">' +
        '<div style="text-align:center"><b class="pt-num" style="font-size:var(--pt-fs-xl);color:var(--pt-ok-ink)">' + F.int(w) + '</b><div class="pt-xs pt-muted">' + U.esc(T('فوز', 'Wins')) + '</div></div>' +
        '<div style="text-align:center"><b class="pt-num" style="font-size:var(--pt-fs-xl);color:var(--pt-bad-ink)">' + F.int(l) + '</b><div class="pt-xs pt-muted">' + U.esc(T('خسارة', 'Losses')) + '</div></div>' +
        '<div style="text-align:center"><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + F.int(final.length - w - l) + '</b><div class="pt-xs pt-muted">' + U.esc(T('تعادل', 'Draws')) + '</div></div>' +
        '</div>');

      return head + '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' + table + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + nextCard + record +
        U.card(T('قواعد المباراة', 'Match rules'), '<p class="pt-hint" style="margin:0">' + U.esc(T('أرباع ووقت إضافي حسب قواعد المسابقة. صندوق الإحصاء بيطابق مجموع نقاط اللاعبين مع النتيجة الرسمية قبل الاعتماد.', 'Quarters and overtime follow the competition rules. The box score must match the official team score before the result is confirmed.')) + '</p>') +
        '</div></div>';
    },
    actions: {
      'new-match': function () {
        U.modal(T('مباراة جديدة', 'New match'),
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('الفريق', 'Team')) + '</span><select class="pt-select"><option>' + U.esc(T('تحت 14 سنة', 'U14')) + '</option><option>' + U.esc(T('تحت 16 سنة', 'U16')) + '</option></select></label>' +
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('المنافس', 'Opponent')) + '</span><input class="pt-input" placeholder="' + U.esc(T('اسم الفريق المنافس', 'Opponent name')) + '"></label>' +
          '<div class="pt-row" style="gap:var(--pt-s2)"><label class="pt-field" style="flex:1"><span class="pt-label">' + U.esc(T('التاريخ', 'Date')) + '</span><input class="pt-input" type="date"></label>' +
          '<label class="pt-field" style="flex:1"><span class="pt-label">' + U.esc(T('الوقت', 'Time')) + '</span><input class="pt-input" type="time" value="18:00"></label></div>' +
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('الملعب', 'Venue')) + '</span><input class="pt-input" placeholder="' + U.esc(T('اسم الصالة', 'Hall name')) + '"></label>',
          '<button class="pt-btn pt-btn--ghost" data-action="modal-close">' + U.esc(T('إلغاء', 'Cancel')) + '</button>' +
          '<button class="pt-btn pt-btn--primary" data-action="modal-close">' + U.esc(T('حفظ', 'Save')) + '</button>');
      }
    }
  };
})(window.PT = window.PT || {});
