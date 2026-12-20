/* Training — the week, the plan builder (segments in minutes), conflicts. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  var plan = null; // set on first render from the API

  PT.screens.training = {
    render: async function () {
      var d = await PT.api.trainings();
      if (!plan) plan = JSON.parse(JSON.stringify(d.plan));
      var total = plan.segments.reduce(function (a, s) { return a + (parseInt(s.minutes, 10) || 0); }, 0);
      var target = 90;

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('التدريب', 'Training')) + '</h1>' +
        '<p>' + U.esc(T('جدول الحصص وبناء خطة الحصة بالدقائق', 'The week and the session plan in minutes')) + '</p></div>' +
        '<div class="pt-pagehead__actions">' +
          '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="new-from-template">' + U.icon('layers') + U.esc(T('من قالب', 'From template')) + '</button>' +
          '<button class="pt-btn pt-btn--primary pt-btn--sm" data-action="new-session">' + U.icon('plus') + U.esc(T('حصة جديدة', 'New session')) + '</button>' +
        '</div></div>';

      var conflict = d.conflicts.length ? '<div class="pt-alert pt-alert--warn">' + U.icon('alert') +
        '<div><b>' + U.esc(T('تعارض في الحجز', 'Booking conflict')) + '</b><br>' +
        U.esc((F.isAR() ? d.conflicts[0].noteAR : d.conflicts[0].noteEN) + ' — ' + F.dateLong(d.conflicts[0].date) + ' · ' + F.time(d.conflicts[0].start)) + '</div></div>' : '';

      var groups = {};
      d.week.forEach(function (s) { (groups[s.date] = groups[s.date] || []).push(s); });
      var week = '<section class="pt-card pt-card--flush"><header class="pt-card__head"><h2>' + U.esc(T('جدول الأسبوع', 'This week')) + '</h2><span class="pt-spacer"></span>' +
        '<span class="pt-xs pt-muted">' + U.esc(F.int(d.week.length) + ' ' + T('حصة', 'sessions')) + '</span></header>' +
        Object.keys(groups).map(function (date) {
          return '<div style="padding:var(--pt-s2) var(--pt-s4);background:var(--pt-surface-2);font-size:var(--pt-fs-xs);font-weight:600;color:var(--pt-muted)">' + U.esc(F.dateLong(date)) + '</div>' +
            groups[date].map(function (s) {
              return '<div class="pt-session">' +
                '<span class="pt-session__time">' + U.esc(F.time(s.start)) + '</span>' +
                '<div class="pt-session__main"><div class="pt-session__title">' + U.esc((F.isAR() ? s.teamAR : s.teamEN) + ' · ' + (F.isAR() ? s.titleAR : s.titleEN)) + '</div>' +
                '<div class="pt-session__meta">' + U.esc((F.isAR() ? s.courtAR : s.courtEN) + ' · ' + (F.isAR() ? s.coachAR : s.coachEN) + ' · ' + F.int(s.minutes) + ' ' + T('دقيقة', 'min')) + '</div></div>' +
                U.statusBadge(s.status) +
              '</div>';
            }).join('');
        }).join('') + '</section>';

      var builder = '<section class="pt-card"><header class="pt-card__head"><h2>' + U.esc(T('خطة الحصة', 'Session plan')) + '</h2><span class="pt-spacer"></span>' +
        '<span class="pt-xs pt-muted">' + U.esc(T('هدف ', 'target ') + F.int(target) + ' ' + T('دقيقة', 'min')) + '</span></header>' +
        '<div class="pt-card__body pt-stack">' +
          '<div class="pt-row" style="gap:var(--pt-s2);flex-wrap:wrap">' + U.badge(T('تحت 14 سنة', 'U14')) + U.badge(T('ملعب A', 'Court A')) + U.badge(T('كابتن كريم سامي', 'Coach Karim Samy')) + U.badge(F.dateLong(PT.TODAY)) + '</div>' +
          '<div class="pt-plan">' +
            plan.segments.map(function (s, i) {
              return '<div class="pt-plan__seg">' +
                '<span class="pt-att__num">' + F.int(i + 1) + '</span>' +
                '<b>' + U.esc(F.isAR() ? s.ar : s.en) + '</b>' +
                '<input class="pt-input pt-plan__mins" type="number" min="0" max="90" step="5" value="' + s.minutes + '" data-change="seg-min" data-index="' + i + '" aria-label="' + U.esc((F.isAR() ? s.ar : s.en) + ' ' + T('دقائق', 'minutes')) + '">' +
                '<span class="pt-xs pt-muted">' + U.esc(T('د', 'min')) + '</span>' +
              '</div>';
            }).join('') +
          '</div>' +
          '<div class="pt-plan__total"><span>' + U.esc(T('الإجمالي', 'Total')) + '</span><b class="pt-num">' + U.ratio(F.int(total), F.int(target)) + '</b>' +
            '<span class="pt-spacer"></span>' + (total === target ? U.badge(T('مطابق', 'Matches'), 'ok') : U.badge(T('مش مطابق', 'Off by ') + F.int(Math.abs(total - target)), 'warn')) + '</div>' +
          '<div class="pt-row" style="gap:var(--pt-s2);flex-wrap:wrap">' +
            '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="add-segment">' + U.icon('plus') + U.esc(T('فقرة', 'Segment')) + '</button>' +
            '<span class="pt-spacer"></span>' +
            '<button class="pt-btn pt-btn--primary pt-btn--sm" data-action="save-plan">' + U.esc(T('حفظ الخطة', 'Save plan')) + '</button>' +
          '</div>' +
          '<p class="pt-hint">' + U.esc(T('الفقرة والزمن يحددهما المدرب بحرية — مفيش هيكل مفروض. في رمضان يمكن استخدام ملعبين في نفس الوقت.', 'Segments and minutes are the coach\'s call — no imposed structure. In Ramadan two courts can run at once.')) + '</p>' +
        '</div></section>';

      var templates = U.card(T('قوالب متكررة', 'Reusable templates'), '<div class="pt-stack">' +
        d.templates.map(function (t) {
          return '<div class="pt-row" style="gap:var(--pt-s2)"><div style="min-width:0;flex:1"><div class="pt-small pt-bold pt-truncate">' + U.esc(F.isAR() ? t.nameAR : t.nameEN) + '</div>' +
            '<div class="pt-xs pt-muted">' + U.esc(F.int(t.minutes) + ' ' + T('دقيقة', 'min')) + '</div></div>' +
            '<button class="pt-btn pt-btn--ghost pt-btn--sm" data-action="use-template">' + U.esc(T('استخدام', 'Use')) + '</button></div>';
        }).join('') + '</div>');

      var courts = U.card(T('الملاعب', 'Courts'), '<div class="pt-stack" style="gap:6px">' +
        d.courts.map(function (c) {
          return '<div class="pt-row" style="gap:var(--pt-s2)">' + U.icon('pin') + '<span class="pt-small pt-truncate">' + U.esc(F.isAR() ? c.nameAR : c.nameEN) + '</span></div>';
        }).join('') + '</div>');

      return head + conflict + '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' + week + builder + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + templates + courts + '</div></div>';
    },
    changes: {
      'seg-min': function (el) {
        var i = parseInt(el.getAttribute('data-index'), 10);
        plan.segments[i].minutes = Math.max(0, parseInt(el.value, 10) || 0);
        PT.app.render();
      }
    },
    actions: {
      'add-segment': function () {
        plan.segments.push({ key: 'custom', ar: 'فقرة جديدة', en: 'New segment', minutes: 10 });
        PT.app.render();
      },
      'save-plan': function () { U.toast(T('الخطة اتحفظت', 'Plan saved')); },
      'use-template': function () { U.toast(T('تم تحميل القالب — عدّل الدقائق', 'Template loaded — adjust the minutes')); },
      'new-from-template': function () { U.toast(T('اختار قالب من القائمة', 'Pick a template on the side')); },
      'new-session': function () {
        U.modal(T('حصة جديدة', 'New session'),
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('الفريق', 'Team')) + '</span><select class="pt-select"><option>' + U.esc(T('تحت 14 سنة', 'U14')) + '</option><option>' + U.esc(T('تحت 12 سنة', 'U12')) + '</option></select></label>' +
          '<div class="pt-row" style="gap:var(--pt-s2)"><label class="pt-field" style="flex:1"><span class="pt-label">' + U.esc(T('البداية', 'Start')) + '</span><input class="pt-input" type="time" value="18:00"></label>' +
          '<label class="pt-field" style="flex:1"><span class="pt-label">' + U.esc(T('النهاية', 'End')) + '</span><input class="pt-input" type="time" value="19:30"></label></div>' +
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('الملعب', 'Court')) + '</span><select class="pt-select"><option>' + U.esc(T('ملعب A', 'Court A')) + '</option><option>' + U.esc(T('ملعب B', 'Court B')) + '</option></select></label>' +
          '<p class="pt-hint">' + U.esc(T('الحفظ بيتحقق من تعارض الملعب والمدرب — نهاية حصة = بداية حصة تانية مسموحة.', 'Saving checks court and coach conflicts — one session ending as another starts is allowed.')) + '</p>',
          '<button class="pt-btn pt-btn--ghost" data-action="modal-close">' + U.esc(T('إلغاء', 'Cancel')) + '</button>' +
          '<button class="pt-btn pt-btn--primary" data-action="modal-close">' + U.esc(T('حفظ', 'Save')) + '</button>');
      }
    }
  };
})(window.PT = window.PT || {});
