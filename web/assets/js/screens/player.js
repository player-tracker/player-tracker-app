/* Player profile — the long-name + jersey 99 case the layout must survive. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  PT.screens.player = {
    render: async function (ctx) {
      var id = ctx.param;
      if (!id) { var list = await PT.api.players({ page: 1, pageSize: 1 }); id = list.items[0].id; }
      var d = await PT.api.player(id);
      var p = d.player;
      var name = F.isAR() ? p.nameAR : p.nameEN;

      var head = '<div class="pt-row" style="gap:var(--pt-s2);flex-wrap:wrap">' +
        '<a class="pt-btn pt-btn--ghost pt-btn--sm" href="#/players">' + U.icon(F.isAR() ? 'chevronEnd' : 'chevronStart') + U.esc(T('كل اللاعبين', 'All players')) + '</a>' +
        '<span class="pt-spacer"></span>' +
        '<a class="pt-btn pt-btn--secondary pt-btn--sm" href="#/reports">' + U.icon('file') + U.esc(T('تقرير اللاعب', 'Player report')) + '</a>' +
        '<button class="pt-btn pt-btn--primary pt-btn--sm" data-action="edit-player">' + U.icon('edit') + U.esc(T('تعديل', 'Edit')) + '</button>' +
      '</div>';

      var profile = '<section class="pt-card"><div class="pt-profile">' +
        U.avatar(name, 'lg') +
        '<div class="pt-profile__text">' +
          '<h1>' + U.esc(name) + '</h1>' +
          '<div class="pt-profile__meta">' +
            U.badge(F.isAR() ? p.teamAR : p.teamEN) +
            U.badge('#' + F.int(p.jersey)) +
            U.badge(p.position) +
            U.badge(T('السن ', 'Age ') + F.int(p.age)) +
            U.statusBadge(p.status) +
          '</div>' +
        '</div>' +
        '<div class="pt-profile__stats">' +
          '<div class="pt-kpi"><span class="pt-kpi__label">' + U.esc(T('الحضور', 'Attendance')) + '</span><span class="pt-kpi__value">' + F.pct(d.attendance.pct, 1) + '</span></div>' +
          '<div class="pt-kpi' + (d.evaluation.latest ? '' : ' pt-kpi--warn') + '"><span class="pt-kpi__label">' + U.esc(T('التقييم', 'Evaluation')) + '</span><span class="pt-kpi__value">' + (d.evaluation.latest ? F.dec(d.evaluation.latest.score, 1) + '<small style="font-size:12px;color:var(--pt-muted)">/5</small>' : '—') + '</span></div>' +
          '<div class="pt-kpi pt-kpi--ok"><span class="pt-kpi__label">' + U.esc(T('الحصص', 'Sessions')) + '</span><span class="pt-kpi__value">' + F.int(d.attendance.recorded) + '</span></div>' +
        '</div>' +
      '</div></section>';

      var attendance = U.card(T('الحضور', 'Attendance'), '<div class="pt-stack">' +
        '<div class="pt-row" style="gap:var(--pt-s4);flex-wrap:wrap">' +
          '<div><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + F.pct(d.attendance.pct, 1) + '</b><div class="pt-xs pt-muted">' + U.esc(T('نسبة الحضور', 'Attendance rate')) + '</div></div>' +
          '<div><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + F.int(d.attendance.present) + '</b><div class="pt-xs pt-muted">' + U.esc(T('حاضر', 'Present')) + '</div></div>' +
          '<div><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + F.int(d.attendance.late) + '</b><div class="pt-xs pt-muted">' + U.esc(T('متأخر', 'Late')) + '</div></div>' +
          '<div><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + F.int(d.attendance.absent) + '</b><div class="pt-xs pt-muted">' + U.esc(T('غائب', 'Absent')) + '</div></div>' +
          '<div><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + F.int(d.attendance.excused) + '</b><div class="pt-xs pt-muted">' + U.esc(T('بعذر', 'Excused')) + '</div></div>' +
        '</div>' +
        U.bar(d.attendance.pct, d.attendance.pct >= 85 ? 'ok' : d.attendance.pct >= 75 ? '' : 'warn', true) +
        '<p class="pt-hint">' + U.esc(T('النسبة = (حاضر + متأخر) ÷ السجلات المكتملة. ' + F.int(d.attendance.missing) + ' حصة بدون تسجيل لا تُحسب غيابًا.',
          'Rate = (present + late) / completed records. ' + F.int(d.attendance.missing) + ' unrecorded sessions are not counted as absence.')) + '</p>' +
        '<div class="pt-list" style="margin:0 calc(var(--pt-s4) * -1) calc(var(--pt-s4) * -1)">' +
          d.attendance.recent.map(function (r) {
            return '<div class="pt-list__item"><div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.dateLong(r.date)) + '</div></div>' + U.statusBadge(r.status) + '</div>';
          }).join('') +
        '</div></div>');

      var ev = d.evaluation.latest;
      var evaluation = U.card(T('التقييم الفني', 'Skill evaluation'), '<div class="pt-stack">' +
        (ev ? '<div class="pt-row" style="justify-content:space-between;flex-wrap:wrap;gap:6px">' +
          '<div><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + F.dec(ev.score, 1) + '</b><span class="pt-muted"> /5</span>' +
          '<div class="pt-xs pt-muted">' + U.esc(F.date(ev.date) + ' · ' + (F.isAR() ? ev.coachAR : ev.coachEN)) + '</div></div>' +
          '<a class="pt-btn pt-btn--secondary pt-btn--sm" href="#/evaluations">' + U.esc(T('تقييم جديد', 'New evaluation')) + '</a></div>' +
          U.criteriaBars(d.evaluation.criteria, ev.scores) +
          '<p class="pt-hint" style="margin-top:var(--pt-s2)">' + U.esc(F.isAR() ? ev.noteAR : ev.noteEN) + '</p>'
          : U.empty(T('مفيش تقييم مسجل', 'No evaluation yet'), T('أول تقييم يظهر هنا مع الاتجاه الزمني.', 'The first evaluation shows here with its trend.'))) +
        (d.evaluation.trend.length > 1 ? '<div style="margin-top:var(--pt-s3)">' + U.sparkline(d.evaluation.trend.map(function (t) { return { label: F.dateShort(t.date), value: t.score }; }), 5) +
          '<p class="pt-hint">' + U.esc(T('الأعمدة = الدرجة الكلية من 5 لكل تقييم بالترتيب الزمني، وآخر عمود هو الأحدث.', 'Bars = the overall score out of 5 per evaluation in date order; the last bar is the latest.')) + '</p></div>' : '') +
      '</div>');

      var goals = U.card(T('أهداف فردية', 'Individual goals'), '<div class="pt-stack">' +
        d.goals.map(function (g) {
          return '<div class="pt-stack" style="gap:4px"><div class="pt-row" style="justify-content:space-between;gap:8px">' +
            '<span class="pt-small">' + U.esc(F.isAR() ? g.ar : g.en) + '</span>' +
            '<b class="pt-num pt-small">' + F.pct(g.progress) + '</b></div>' + U.bar(g.progress, g.progress >= 80 ? 'ok' : g.progress >= 50 ? '' : 'warn') + '</div>';
        }).join('') + '</div>');

      var info = U.card(T('بيانات اللاعب', 'Player details'), '<dl class="pt-kv">' +
        '<dt>' + U.esc(T('تاريخ الميلاد', 'Date of birth')) + '</dt><dd>' + U.esc(F.date(p.birthDate)) + '</dd>' +
        '<dt>' + U.esc(T('الفريق', 'Team')) + '</dt><dd>' + U.esc(F.isAR() ? p.teamAR : p.teamEN) + '</dd>' +
        '<dt>' + U.esc(T('المدرب', 'Coach')) + '</dt><dd>' + U.esc(F.isAR() ? p.coachAR : p.coachEN) + '</dd>' +
        '<dt>' + U.esc(T('الانضمام', 'Joined')) + '</dt><dd>' + U.esc(F.date(p.joinedAt)) + '</dd>' +
        '<dt>' + U.esc(T('الحالة', 'Status')) + '</dt><dd>' + U.statusBadge(p.status) + '</dd>' +
        '</dl>');

      var guardian = U.card(T('ولي الأمر', 'Guardian'), '<div class="pt-stack">' +
        '<div class="pt-row">' + U.avatar(F.isAR() ? p.guardianAR : p.guardianEN, 'sm', 'navy') +
          '<div style="min-width:0"><div class="pt-bold pt-truncate">' + U.esc(F.isAR() ? p.guardianAR : p.guardianEN) + '</div>' +
          '<div class="pt-xs pt-muted pt-num" dir="ltr">' + U.esc(p.guardianPhone) + '</div></div></div>' +
        '<div class="pt-row" style="gap:var(--pt-s2)">' +
          '<a class="pt-btn pt-btn--secondary pt-btn--sm" style="flex:1" href="tel:' + U.esc(p.guardianPhone.replace(/\s/g, '')) + '">' + U.icon('phone') + U.esc(T('اتصال', 'Call')) + '</a>' +
          '<a class="pt-btn pt-btn--secondary pt-btn--sm" style="flex:1" href="#/parent">' + U.icon('message') + U.esc(T('بوابة ولي الأمر', 'Parent portal')) + '</a>' +
        '</div>' +
        '<p class="pt-hint">' + U.esc(T('بيانات الاتصال تظهر للمالك والمدرب المسؤول عن الفريق فقط.', 'Contact details are visible to the owner and the team coach only.')) + '</p>' +
      '</div>');

      var history = U.card(T('سجل الفرق', 'Team history'), '<div class="pt-stack">' +
        d.teamHistory.map(function (h, i) {
          return '<div class="pt-row" style="gap:var(--pt-s2);align-items:flex-start">' +
            '<span style="width:8px;height:8px;border-radius:50%;background:' + (i === 0 ? 'var(--pt-brand)' : 'var(--pt-line-strong)') + ';margin-top:7px;flex:0 0 auto"></span>' +
            '<div style="min-width:0"><div class="pt-bold pt-small">' + U.esc(F.isAR() ? h.teamAR : h.teamEN) + '</div>' +
            '<div class="pt-xs pt-muted">' + U.esc(F.date(h.from) + ' — ' + (h.to ? F.date(h.to) : T('حتى الآن', 'present'))) + '</div></div></div>';
        }).join('') + '</div>');

      var money = d.invoices.length ? U.card(T('الفواتير', 'Invoices'), '<div class="pt-list" style="margin:0 calc(var(--pt-s4) * -1) calc(var(--pt-s4) * -1)">' +
        d.invoices.map(function (i) {
          return '<div class="pt-list__item"><div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.month(i.month)) + '</div>' +
            '<div class="pt-list__meta pt-num">' + U.esc(i.number) + '</div></div>' +
            '<div style="text-align:end"><div class="pt-num pt-small pt-bold">' + F.money(i.amountPiasters) + '</div>' + U.statusBadge(i.status) + '</div></div>';
        }).join('') + '</div>') : '';

      return head + profile +
        '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' + evaluation + attendance + goals + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + info + guardian + history + money + '</div></div>';
    },
    actions: {
      'edit-player': function () {
        U.modal(T('تعديل بيانات اللاعب', 'Edit player'),
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('الاسم', 'Name')) + '</span><input class="pt-input" value="' + U.esc(F.isAR() ? 'عبد الرحمن محمد السيد عبد العال' : 'Abdulrahman Mohamed Elsayed Abdel-Aal') + '"></label>' +
          '<div class="pt-row" style="gap:var(--pt-s2)"><label class="pt-field" style="flex:1"><span class="pt-label">' + U.esc(T('المركز', 'Position')) + '</span><select class="pt-select"><option>PG</option><option>SG</option><option>SF</option><option>PF</option><option>C</option></select></label>' +
          '<label class="pt-field" style="width:96px"><span class="pt-label">' + U.esc(T('الرقم', 'No.')) + '</span><input class="pt-input" type="number" value="99"></label></div>' +
          '<p class="pt-hint">' + U.esc(T('نموذج تجريبي — التعديل الحقيقي على الخادم.', 'Demo form — real edits go to the server.')) + '</p>',
          '<button class="pt-btn pt-btn--ghost" data-action="modal-close">' + U.esc(T('إلغاء', 'Cancel')) + '</button>' +
          '<button class="pt-btn pt-btn--primary" data-action="modal-close">' + U.esc(T('حفظ', 'Save')) + '</button>');
      }
    }
  };
})(window.PT = window.PT || {});
