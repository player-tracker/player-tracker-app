/* Reports — the catalogue plus a printable player-report preview.
   Missing data shows "—", never 0, in every table the report prints. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  var period = 'month';

  PT.screens.reports = {
    render: async function () {
      var d = await PT.api.reports();
      var p = d.preview;

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('التقارير', 'Reports')) + '</h1>' +
        '<p>' + U.esc(T('فترات زمنية · PDF بالعربية · CSV · تقارير أولياء الأمور خاصة', 'Periods · Arabic PDF · CSV · parent reports stay private')) + '</p></div>' +
        '<div class="pt-pagehead__actions"><label class="pt-field" style="min-width:150px"><select class="pt-select" data-change="period">' +
          d.periods.map(function (x) { return '<option value="' + x.key + '"' + (period === x.key ? ' selected' : '') + '>' + U.esc(F.isAR() ? x.ar : x.en) + '</option>'; }).join('') +
        '</select></label></div></div>';

      var cards = '<div class="pt-grid pt-grid--cards">' + d.types.map(function (r) {
        return '<section class="pt-card" style="display:flex;flex-direction:column;gap:var(--pt-s3)">' +
          '<div class="pt-row" style="gap:var(--pt-s2)"><span class="pt-avatar pt-avatar--navy">' + U.icon(r.icon) + '</span>' +
          '<div style="min-width:0;flex:1"><h2 class="pt-truncate" style="font-size:var(--pt-fs-base)">' + U.esc(F.isAR() ? r.titleAR : r.titleEN) + '</h2>' +
          '<div class="pt-xs pt-muted">' + U.esc(T('آخر تشغيل ', 'Last run ') + F.date(d.lastRun[r.id] || PT.TODAY)) + '</div></div>' +
          U.badge(r.format, 'brand') + '</div>' +
          '<p class="pt-small pt-muted" style="margin:0">' + U.esc(F.isAR() ? r.descAR : r.descEN) + '</p>' +
          '<div class="pt-row" style="gap:var(--pt-s2)">' +
            '<button class="pt-btn pt-btn--secondary pt-btn--sm" style="flex:1" data-action="run" data-key="' + r.key + '">' + U.icon(r.format === 'CSV' ? 'download' : 'file') + U.esc(r.format === 'CSV' ? T('تنزيل CSV', 'Download CSV') : T('فتح PDF', 'Open PDF')) + '</button>' +
            '<button class="pt-btn pt-btn--ghost pt-btn--sm" data-action="print-report" data-key="' + r.key + '">' + U.icon('print') + '</button>' +
          '</div></section>';
      }).join('') + '</div>';

      var preview = '<section class="pt-card">' +
        '<header class="pt-card__head"><h2>' + U.esc(T('معاينة: تقرير لاعب', 'Preview: player report')) + '</h2><span class="pt-spacer"></span>' +
          '<span class="pt-xs pt-muted">' + U.esc(F.isAR() ? p.periodAR : p.periodEN) + '</span></header>' +
        '<div class="pt-card__body pt-stack">' +
          '<div class="pt-row" style="gap:var(--pt-s3);flex-wrap:wrap">' + U.avatar(F.isAR() ? p.playerAR : p.playerEN, 'lg') +
            '<div style="min-width:0"><div class="pt-bold" style="font-size:var(--pt-fs-lg)">' + U.esc(F.isAR() ? p.playerAR : p.playerEN) + '</div>' +
            '<div class="pt-small pt-muted">' + U.esc(T('تحت 14 سنة · كابتن كريم سامي', 'U14 · Coach Karim Samy')) + '</div></div></div>' +
          '<div class="pt-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--pt-s2)">' +
            U.kpi(T('الحضور', 'Attendance'), F.pct(p.attendance, 1), '', 'ok') +
            U.kpi(T('التقييم', 'Evaluation'), F.dec(p.evaluation, 1) + '/5', '') +
            U.kpi(T('الحصص المسجلة', 'Recorded sessions'), F.int(p.sessions), '') +
            U.kpi(T('سجلات ناقصة', 'Missing records'), F.int(p.missingRecords), U.esc(T('لا تُحسب غيابًا', 'not counted as absence')), 'warn') +
          '</div>' +
          '<div class="pt-tablewrap"><table class="pt-table"><thead><tr><th>' + U.esc(T('البند', 'Item')) + '</th><th>' + U.esc(T('الوحدة', 'Unit')) + '</th><th class="pt-num">' + U.esc(T('القيمة', 'Value')) + '</th></tr></thead><tbody>' +
            [[T('نسبة الحضور', 'Attendance rate'), '%', F.pct(p.attendance, 1)],
             [T('الدرجة الكلية', 'Overall score'), '/5', F.dec(p.evaluation, 1)],
             [T('حصص بدون تسجيل', 'Unrecorded sessions'), T('حصة', 'sessions'), F.int(p.missingRecords)],
             [T('متوسط التقييم', 'Average rating'), '/5', F.dash(null)]].map(function (row) {
              return '<tr><td>' + U.esc(row[0]) + '</td><td class="pt-muted">' + U.esc(row[1]) + '</td><td class="pt-num">' + row[2] + '</td></tr>';
            }).join('') +
          '</tbody></table></div>' +
          '<p class="pt-hint">' + U.esc(T('الأرقام الغائبة تظهر «—» ومش صفر. تقرير ولي الأمر فيه بيانات طفله فقط.', 'Missing numbers show "—", never 0. A parent report carries that child\'s data only.')) + '</p>' +
        '</div></section>';

      return head + cards + '<div class="pt-cols pt-cols--even"><div>' + preview + '</div>' +
        '<div class="pt-stack" style="gap:var(--pt-s3)">' +
          U.card(T('الخصوصية', 'Privacy'), '<p class="pt-hint" style="margin:0">' + U.esc(T('تقارير اللاعبين وأولياء الأمور خاصة: مالك الأكاديمية والمدرب المسؤول وولي الأمر صاحب الطفل فقط. مفيش تقارير عامة أو ترتيب بين الأطفال.', 'Player and parent reports are private: the academy owner, the responsible coach, and that child\'s guardian only. No public reports or rankings.')) + '</p>') +
          U.card(T('ملفات', 'Files'), '<div class="pt-stack" style="gap:6px">' +
            [['PDF', T('تقرير لاعب — 12 ديسمبر', 'Player report — 12 Dec')], ['CSV', T('سجل الحضور — نوفمبر', 'Attendance log — November')], ['PDF', T('تقرير مالي — نوفمبر', 'Financial report — November')]].map(function (f) {
              return '<div class="pt-row" style="gap:var(--pt-s2)">' + U.icon('file') + '<span class="pt-small pt-truncate" style="flex:1">' + U.esc(f[1]) + '</span>' + U.badge(f[0]) + '</div>';
            }).join('') + '</div>') +
        '</div></div>';
    },
    changes: { period: function (el) { period = el.value; } },
    actions: {
      run: function (el) { U.toast(T('بيتولد الملف على الخادم في النسخة النهائية — ', 'Files are generated on the server in the real build — ') + el.getAttribute('data-key')); },
      'print-report': function () { window.print(); }
    }
  };
})(window.PT = window.PT || {});
