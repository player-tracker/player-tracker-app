/* Dashboard — role-aware: owner sees the academy, coach sees their work,
   accountant sees money only, parent never lands here. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  PT.screens.dashboard = {
    render: async function (ctx) {
      var d = await PT.api.dashboard();
      var role = ctx.role;
      var today = F.dateLong(PT.TODAY);
      var hero = '<section class="pt-hero">' +
        '<div class="pt-hero__text">' +
          '<span class="pt-hero__eyebrow">' + U.esc(T('أهلاً كابتن عاطف', 'Welcome, Coach Atef')) + '</span>' +
          '<h1>' + U.esc(T('نظرة على الأكاديمية', 'Academy at a glance')) + '</h1>' +
          '<p>' + U.esc(today) + ' · ' + U.esc(T('4 فرق · 99 لاعب', '4 teams · 99 players')) + '</p>' +
        '</div>' +
        '<div class="pt-hero__side">' +
          '<div class="pt-hero__stat"><b class="pt-num">' + F.pct(d.attendancePct, 1) + '</b><span>' + U.esc(T('حضور الشهر', 'Attendance')) + '</span></div>' +
          '<div class="pt-hero__stat"><b class="pt-num">' + F.int(d.sessionsToday.length) + '</b><span>' + U.esc(T('حصص اليوم', "Today's sessions")) + '</span></div>' +
        '</div>' +
      '</section>';

      var kpis = '<div class="pt-grid pt-grid--kpi">' +
        U.kpi(T('الفرق', 'Teams'), F.int(d.counts.teams), U.esc(T('كل الفروع', 'All branches'))) +
        U.kpi(T('اللاعبون', 'Players'), F.int(d.counts.players), U.esc(F.int(d.counts.pending || 0) + ' ' + T('بانتظار الموافقة', 'pending'))) +
        U.kpi(T('حضور الشهر', 'Attendance'), F.pct(d.attendancePct, 1), U.esc(T('متوسط كل الفرق', 'All teams')), 'ok') +
        U.kpi(T('تدريبات اليوم', "Today's sessions"), F.int(d.sessionsToday.length), U.esc(T('2 لم تبدأ', '2 upcoming'))) +
        U.kpi(T('مباريات قادمة', 'Upcoming matches'), F.int(d.upcomingMatches.length), U.esc(T('أقربها 26 ديسمبر', 'Next 26 Dec'))) +
        (role === 'owner' || role === 'accountant'
          ? U.kpi(T('فواتير متأخرة', 'Overdue invoices'), F.int(d.money.overdueCount), '<span class="pt-num">' + F.moneyShort(d.money.overduePiasters) + '</span>', 'bad')
          : U.kpi(T('تقييمات الشهر', 'Evaluations'), F.int(d.evaluation.evaluated) + '/' + F.int(d.evaluation.total), U.esc(T('من اللاعبين', 'players')), 'warn')) +
      '</div>';

      var sessions = '<section class="pt-card pt-card--flush">' +
        '<header class="pt-card__head"><h2>' + U.esc(T('حصص اليوم', "Today's sessions")) + '</h2><span class="pt-spacer"></span>' +
          '<a class="pt-btn pt-btn--ghost pt-btn--sm" href="#/training">' + U.esc(T('الجدول', 'Schedule')) + '</a></header>' +
        d.sessionsToday.map(function (s) {
          return '<a class="pt-session" href="#/attendance" style="text-decoration:none;color:inherit">' +
            '<span class="pt-session__time">' + U.esc(F.time(s.start)) + '</span>' +
            '<div class="pt-session__main">' +
              '<div class="pt-session__title">' + U.esc((F.isAR() ? s.teamAR : s.teamEN) + ' · ' + (F.isAR() ? s.titleAR : s.titleEN)) + '</div>' +
              '<div class="pt-session__meta">' + U.esc((F.isAR() ? s.courtAR : s.courtEN) + ' · ' + (F.isAR() ? s.coachAR : s.coachEN)) + '</div>' +
            '</div>' +
            U.icon(F.isAR() ? 'chevronStart' : 'chevronEnd') +
          '</a>';
        }).join('') +
      '</section>';

      var trend = U.card(T('اتجاه الحضور — 8 أسابيع', 'Attendance trend — 8 weeks'),
        U.trendBars(d.attendanceTrend.map(function (p) { return { label: F.isAR() ? p.labelAR : p.labelEN, value: p.value }; }), { max: 100, aria: T('اتجاه الحضور', 'Attendance trend') }),
        { action: '<span class="pt-badge pt-badge--ok">+5% ' + U.esc(T('عن الشهر السابق', 'vs last month')) + '</span>' });

      var matches = U.card(T('مباريات قادمة', 'Upcoming matches'),
        d.upcomingMatches.length ? d.upcomingMatches.map(function (m) {
          return '<a class="pt-list__item" style="padding-inline:0;color:inherit" href="#/matches">' +
            '<div class="pt-list__main"><div class="pt-list__title">' + U.esc((F.isAR() ? m.teamAR : m.teamEN) + ' × ' + (F.isAR() ? m.opponentAR : m.opponentEN)) + '</div>' +
            '<div class="pt-list__meta">' + U.esc(F.dateLong(m.date) + ' · ' + F.time(m.start) + ' · ' + (F.isAR() ? m.venueAR : m.venueEN)) + '</div></div>' +
            U.icon(F.isAR() ? 'chevronStart' : 'chevronEnd') + '</a>';
        }).join('') : U.empty(T('لا مباريات قادمة', 'No upcoming matches'), T('أضف مباراة من شاشة المباريات.', 'Add one from the matches screen.')),
        { flush: true });

      var money = (role === 'owner' || role === 'accountant') ? U.card(T('مالية الشهر', 'This month'), (function () {
        var s = d.money;
        var pct = s.billedPiasters ? Math.round((s.collectedPiasters / s.billedPiasters) * 100) : 0;
        return '<div class="pt-stack">' +
          '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('محصّل', 'Collected')) + '</span>' +
            '<b class="pt-num">' + F.money(s.collectedPiasters) + '</b></div>' +
          bar(pct, 'ok', true) +
          '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('إجمالي الفواتير', 'Billed')) + '</span>' +
            '<span class="pt-num pt-small">' + F.money(s.billedPiasters) + '</span></div>' +
          '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('متأخر', 'Outstanding')) + '</span>' +
            '<span class="pt-num pt-small" style="color:var(--pt-bad-ink);font-weight:600">' + F.money(s.overduePiasters) + '</span></div>' +
          '<a class="pt-btn pt-btn--secondary pt-btn--sm pt-btn--block" href="#/invoices">' + U.esc(T('فتح الفواتير', 'Open invoices')) + '</a>' +
        '</div>';
      })(), { action: '<span class="pt-badge">' + U.esc(F.month('2026-12')) + '</span>' }) : '';

      function bar(p, tone, big) { return U.bar(p, tone, big); }

      var coverage = U.card(T('تغطية التقييم', 'Evaluation coverage'), (function () {
        var pct = Math.round((d.evaluation.evaluated / d.evaluation.total) * 100);
        return '<div class="pt-stack">' +
          '<div class="pt-row" style="justify-content:space-between"><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + U.ratio(F.int(d.evaluation.evaluated), F.int(d.evaluation.total)) + '</b>' +
            '<span class="pt-badge pt-badge--warn">' + U.esc(T('ناقص', 'Behind')) + '</span></div>' +
          U.bar(pct, 'warn', true) +
          '<p class="pt-hint">' + U.esc(T('عدد اللاعبين الذين لهم تقييم هذا الشهر. التقييم الناقص لا يُحسب صفرًا.', 'Players evaluated this month. A missing evaluation is never scored as zero.')) + '</p>' +
          '<a class="pt-btn pt-btn--secondary pt-btn--sm pt-btn--block" href="#/evaluations">' + U.esc(T('فتح التقييم', 'Open evaluations')) + '</a>' +
        '</div>';
      })());

      var plan = role === 'owner' ? U.card(T('الاشتراك', 'Subscription'), (function () {
        return '<div class="pt-stack">' +
          '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('الباقة', 'Plan')) + '</span>' + U.badge('Academy Pro', 'brand') + '</div>' +
          '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('السعر', 'Price')) + '</span><b class="pt-num">' + F.money(27900) + ' / ' + U.esc(T('شهر', 'mo')) + '</b></div>' +
          '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('التجديد', 'Renews')) + '</span><span>' + F.date('2027-01-12') + '</span></div>' +
          '<p class="pt-hint">' + U.esc(T('عرض الإطلاق 279 ج.م لأول 100 أكاديمية لمدة 12 شهرًا، ثم 399 ج.م. لا يوجد تجديد تلقائي بدون إشعار.', 'Launch offer EGP 279 for the first 100 academies for 12 months, then EGP 399. No auto-renew without notice.')) + '</p>' +
        '</div>';
      })()) : '';

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('الرئيسية', 'Dashboard')) + '</h1>' +
        '<p>' + U.esc(T('كل ما يخص الأكاديمية في شاشة واحدة', 'Everything about the academy on one screen')) + '</p></div>' +
        '<div class="pt-pagehead__actions">' +
          '<a class="pt-btn pt-btn--secondary pt-btn--sm" href="#/reports">' + U.icon('chart') + U.esc(T('التقارير', 'Reports')) + '</a>' +
          '<a class="pt-btn pt-btn--primary pt-btn--sm" href="#/attendance">' + U.icon('check') + U.esc(T('تسجيل حضور', 'Take attendance')) + '</a>' +
        '</div></div>';

      return head + hero + kpis +
        '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' + sessions + trend + matches + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + money + coverage + plan + '</div></div>';
    }
  };
})(window.PT = window.PT || {});
