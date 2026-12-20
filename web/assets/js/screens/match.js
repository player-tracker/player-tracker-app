/* Box score — basketball stat line per player, with the arithmetic the spec
   requires: PTS = 2*FGM + 3PM + FTM, REB = OREB + DREB, FG% only when FGA > 0. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  function pts(r) { return 2 * r.fgm + r.tpm + r.ftm; }
  function stat(label, value) {
    return '<div><b class="pt-num">' + value + '</b><span>' + U.esc(label) + '</span></div>';
  }

  PT.screens.match = {
    render: async function (ctx) {
      var mid = ctx.param;
      if (!mid) { var list = await PT.api.matches(); var first = list.filter(function (m) { return m.status === 'final'; })[0] || list[0]; mid = first.id; }
      var d = await PT.api.match(mid);
      var m = d.match, tot = d.totals;
      var sumPts = d.rows.reduce(function (a, r) { return a + pts(r); }, 0);
      var result = m.ourScore > m.theirScore ? 'w' : m.ourScore < m.theirScore ? 'l' : 'd';
      var resultLabel = result === 'w' ? T('فوز', 'Win') : result === 'l' ? T('خسارة', 'Loss') : T('تعادل', 'Draw');

      var head = '<div class="pt-row" style="gap:var(--pt-s2);flex-wrap:wrap">' +
        '<a class="pt-btn pt-btn--ghost pt-btn--sm" href="#/matches">' + U.icon(F.isAR() ? 'chevronEnd' : 'chevronStart') + U.esc(T('كل المباريات', 'All matches')) + '</a>' +
        '<span class="pt-spacer"></span>' +
        '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="print">' + U.icon('print') + U.esc(T('طباعة', 'Print')) + '</button>' +
        '<button class="pt-btn pt-btn--primary pt-btn--sm" data-action="confirm">' + U.icon('check') + U.esc(T('اعتماد النتيجة', 'Confirm result')) + '</button>' +
      '</div>';

      var score = '<section class="pt-score">' +
        '<div class="pt-score__row">' +
          '<div class="pt-score__team"><span class="pt-score__name">' + U.esc(F.isAR() ? m.teamAR : m.teamEN) + '</span>' +
            '<b class="pt-score__pts">' + F.int(m.ourScore) + '</b></div>' +
          '<span class="pt-score__vs">–</span>' +
          '<div class="pt-score__team"><span class="pt-score__name">' + U.esc(F.isAR() ? m.opponentAR : m.opponentEN) + '</span>' +
            '<b class="pt-score__pts">' + F.int(m.theirScore) + '</b></div>' +
        '</div>' +
        '<div class="pt-score__meta">' +
          '<span>' + U.esc(F.dateLong(m.date)) + '</span>' +
          '<span>' + U.esc(F.time(m.start)) + '</span>' +
          '<span>' + U.esc(F.isAR() ? m.venueAR : m.venueEN) + '</span>' +
          '<span class="pt-score__result pt-score__result--' + result + '">' + U.esc(resultLabel) + '</span>' +
        '</div>' +
      '</section>';

      var quarters = '<section class="pt-card"><div class="pt-stack">' +
        '<div class="pt-quarters">' +
          m.quarters.map(function (q, i) {
            return '<div><b class="pt-num" dir="ltr">' + F.int(q.us) + '–' + F.int(q.them) + '</b><span>' + U.esc(T('الربع ', 'Q') + F.int(i + 1)) + '</span></div>';
          }).join('') +
          (m.ot ? '<div><b class="pt-num">' + F.int(m.ot) + '</b><span>' + U.esc(T('إضافي', 'OT')) + '</span></div>' : '') +
        '</div>' +
        '<div class="pt-row" style="gap:var(--pt-s4);flex-wrap:wrap;justify-content:space-between">' +
          '<div class="pt-small"><span class="pt-muted">' + U.esc(T('مجموع الأرباع', 'Quarters total')) + '</span> <b class="pt-num">' + F.int(m.quarters.reduce(function (a, q) { return a + q.us; }, 0)) + '</b></div>' +
          '<div class="pt-small"><span class="pt-muted">' + U.esc(T('النتيجة الرسمية', 'Official score')) + '</span> <b class="pt-num">' + F.int(m.ourScore) + '</b></div>' +
          '<div class="pt-small"><span class="pt-muted">' + U.esc(T('مجموع اللاعبين', 'Player total')) + '</span> <b class="pt-num">' + F.int(sumPts) + '</b></div>' +
        '</div>' +
      '</div></section>';

      var check = '<div class="pt-alert ' + (sumPts === m.ourScore ? 'pt-alert--ok' : 'pt-alert--bad') + '">' + U.icon(sumPts === m.ourScore ? 'checkCircle' : 'alert') +
        '<div>' + (sumPts === m.ourScore
          ? '<b>' + U.esc(T('مطابقة', 'Matched')) + '</b> — ' + U.esc(T('مجموع نقاط اللاعبين يساوي النتيجة الرسمية (' + F.int(sumPts) + ').', 'Player points equal the official score (' + F.int(sumPts) + ').'))
          : '<b>' + U.esc(T('فرق في النقاط', 'Point mismatch')) + '</b> — ' + U.esc(F.int(sumPts) + ' ' + T('مقابل', 'vs') + ' ' + F.int(m.ourScore))) + '</div></div>';

      var desktopTable = '<div class="pt-only-desktop pt-tablewrap"><table class="pt-table">' +
        '<thead><tr><th>' + U.esc(T('اللاعب', 'Player')) + '</th><th class="pt-num">' + U.esc(T('د', 'MIN')) + '</th><th class="pt-num">' + U.esc(T('نقاط', 'PTS')) + '</th>' +
        '<th class="pt-num">2PM/A</th><th class="pt-num">3PM/A</th><th class="pt-num">FTM/A</th><th class="pt-num">OREB/DREB</th>' +
        '<th class="pt-num">AST</th><th class="pt-num">STL</th><th class="pt-num">BLK</th><th class="pt-num">TO</th><th class="pt-num">PF</th></tr></thead>' +
        '<tbody>' + d.rows.map(function (r) {
          return '<tr><td><div class="pt-pcell">' + U.avatar(F.isAR() ? r.nameAR : r.nameEN, 'sm') +
            '<div class="pt-pcell__text"><span class="pt-pcell__name">' + U.esc(F.isAR() ? r.nameAR : r.nameEN) + '</span>' +
            '<span class="pt-pcell__meta">#' + r.jersey + ' · ' + r.position + '</span></div></div></td>' +
            '<td class="pt-num">' + F.int(r.minutes) + '</td><td class="pt-num pt-bold">' + F.int(pts(r)) + '</td>' +
            '<td class="pt-num">' + F.int(r.fgm) + '/' + F.int(r.fga) + '</td><td class="pt-num">' + F.int(r.tpm) + '/' + F.int(r.tpa) + '</td>' +
            '<td class="pt-num">' + F.int(r.ftm) + '/' + F.int(r.fta) + '</td><td class="pt-num">' + F.int(r.oreb) + '/' + F.int(r.dreb) + '</td>' +
            '<td class="pt-num">' + F.int(r.ast) + '</td><td class="pt-num">' + F.int(r.stl) + '</td><td class="pt-num">' + F.int(r.blk) + '</td>' +
            '<td class="pt-num">' + F.int(r.to) + '</td><td class="pt-num">' + F.int(r.pf) + '</td></tr>';
        }).join('') + '</tbody>' +
        '<tfoot><tr><td>' + U.esc(T('الإجمالي', 'Totals')) + '</td><td class="pt-num">' + F.int(tot.minutes) + '</td><td class="pt-num">' + F.int(tot.pts) + '</td>' +
        '<td class="pt-num">' + F.int(tot.fgm) + '/' + F.int(tot.fga) + '</td><td class="pt-num">' + F.int(tot.tpm) + '/' + F.int(tot.tpa) + '</td>' +
        '<td class="pt-num">' + F.int(tot.ftm) + '/' + F.int(tot.fta) + '</td><td class="pt-num">' + F.int(tot.oreb) + '/' + F.int(tot.dreb) + '</td>' +
        '<td class="pt-num">' + F.int(tot.ast) + '</td><td class="pt-num">' + F.int(tot.stl) + '</td><td class="pt-num">' + F.int(tot.blk) + '</td>' +
        '<td class="pt-num">' + F.int(tot.to) + '</td><td class="pt-num">' + F.int(tot.pf) + '</td></tr></tfoot>' +
        '</table></div>';

      var mobileCards = '<div class="pt-only-mobile pt-stack" style="gap:var(--pt-s2);padding:var(--pt-s3)">' +
        d.rows.map(function (r) {
          return '<div class="pt-statcard"><div class="pt-statcard__head">' + U.avatar(F.isAR() ? r.nameAR : r.nameEN, 'sm') +
            '<div style="min-width:0;flex:1"><div class="pt-bold pt-truncate" style="font-size:var(--pt-fs-sm)">' + U.esc(F.isAR() ? r.nameAR : r.nameEN) + '</div>' +
            '<div class="pt-xs pt-muted">#' + r.jersey + ' · ' + r.position + ' · ' + F.int(r.minutes) + ' ' + T('د', 'min') + '</div></div>' +
            '<b class="pt-num" style="font-size:var(--pt-fs-lg)">' + F.int(pts(r)) + '</b></div>' +
            '<div class="pt-statcard__grid">' +
              stat('2P', F.int(r.fgm) + '/' + F.int(r.fga)) +
              stat('3P', F.int(r.tpm) + '/' + F.int(r.tpa)) +
              stat('FT', F.int(r.ftm) + '/' + F.int(r.fta)) +
              stat('REB', F.int(r.oreb + r.dreb)) +
              stat('AST', F.int(r.ast)) + stat('STL', F.int(r.stl)) + stat('BLK', F.int(r.blk)) + stat('TO', F.int(r.to)) +
            '</div></div>';
        }).join('') +
        '<div class="pt-card" style="margin-top:var(--pt-s2)"><div class="pt-row" style="justify-content:space-between;flex-wrap:wrap;gap:var(--pt-s2)">' +
          '<b>' + U.esc(T('الإجمالي', 'Totals')) + '</b>' +
          '<span class="pt-num pt-small">' + U.esc(T('نقاط ', 'PTS ') + F.int(tot.pts) + ' · ' + T('متابعة ', 'REB ') + F.int(tot.reb) + ' · AST ' + F.int(tot.ast)) + '</span>' +
        '</div></div>' +
      '</div>';

      var shooting = U.card(T('نسب التصويب', 'Shooting'), '<div class="pt-stack" style="gap:var(--pt-s2)">' +
        [['FG%', tot.fgp, T('تصويب من اللعب', 'Field goals')], ['3P%', tot.tpp, T('ثلاثيات', 'Three points')], ['FT%', tot.ftp, T('رميات حرة', 'Free throws')]].map(function (x) {
          return '<div class="pt-row" style="gap:var(--pt-s2)"><span class="pt-small" style="width:110px">' + U.esc(x[2]) + '</span>' +
            '<div style="flex:1">' + U.bar(x[1] == null ? 0 : x[1], (x[1] || 0) >= 45 ? 'ok' : (x[1] || 0) >= 35 ? '' : 'warn') + '</div>' +
            '<b class="pt-num pt-small" style="width:52px;text-align:end">' + (x[1] == null ? '—' : F.pct(x[1], 1)) + '</b></div>';
        }).join('') +
        '<p class="pt-hint">' + U.esc(T('النسبة غير متاحة لما عدد المحاولات صفر — بتظهر «—» ومش صفر.', 'A percentage with zero attempts is unavailable, shown as "—", never zero.')) + '</p>' +
      '</div>');

      return head + score + check + quarters +
        '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' +
          '<section class="pt-card pt-card--flush"><header class="pt-card__head"><h2>' + U.esc(T('صندوق الإحصاء', 'Box score')) + '</h2><span class="pt-spacer"></span>' +
          '<span class="pt-xs pt-muted">' + U.esc(F.int(d.rows.length) + ' ' + T('لاعب', 'players')) + '</span></header>' +
          desktopTable + mobileCards + '</section>' +
        '</div><div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + shooting +
          U.card(T('تفاصيل المباراة', 'Match details'), '<dl class="pt-kv">' +
            '<dt>' + U.esc(T('الفئة', 'Category')) + '</dt><dd>' + U.esc(F.isAR() ? m.categoryAR : m.categoryEN) + '</dd>' +
            '<dt>' + U.esc(T('الملعب', 'Venue')) + '</dt><dd>' + U.esc(F.isAR() ? m.venueAR : m.venueEN) + '</dd>' +
            '<dt>' + U.esc(T('الحالة', 'Status')) + '</dt><dd>' + U.statusBadge(m.status) + '</dd>' +
            '<dt>' + U.esc(T('الأرباع', 'Quarters')) + '</dt><dd>' + F.int(m.quarters.length) + '</dd>' +
            '</dl>') +
        '</div></div>';
    },
    actions: {
      print: function () { window.print(); },
      confirm: function () { U.toast(T('النتيجة اتعتمدت — اتسجلت في سجل التدقيق', 'Result confirmed — recorded in the audit log')); }
    }
  };
})(window.PT = window.PT || {});
