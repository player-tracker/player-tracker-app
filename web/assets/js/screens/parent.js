/* Parent portal — one child, read-only, no ranking, own invoices only. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  PT.screens.parent = {
    render: async function () {
      var d = await PT.api.parent();
      var c = d.child;

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('بوابة ولي الأمر', 'Parent portal')) + '</h1>' +
        '<p>' + U.esc(T('بيانات طفلك فقط — حضور وتقييم وفواتير', 'Your child only — attendance, evaluation and invoices')) + '</p></div></div>';

      var child = '<section class="pt-card"><div class="pt-child" style="border:0;padding:0">' + U.avatar(F.isAR() ? c.nameAR : c.nameEN, 'lg') +
        '<div class="pt-child__text"><div class="pt-child__name">' + U.esc(F.isAR() ? c.nameAR : c.nameEN) + '</div>' +
          '<div class="pt-child__meta">' + U.esc((F.isAR() ? c.teamAR : c.teamEN) + ' · #' + c.jersey + ' · ' + c.position + ' · ' + T('السن ', 'age ') + F.int(c.age)) + '</div>' +
          '<div class="pt-child__meta">' + U.esc(T('المدرب ', 'Coach ') + (F.isAR() ? c.coachAR : c.coachEN)) + '</div></div>' +
        '<div style="text-align:center"><b class="pt-num" style="font-size:var(--pt-fs-xl)">' + F.pct(c.attendancePct, 1) + '</b>' +
          '<div class="pt-xs pt-muted">' + U.esc(T('الحضور', 'Attendance')) + '</div></div>' +
      '</div></section>';

      var next = U.card(T('الحصة القادمة', 'Next session'), '<div class="pt-stack">' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-small pt-muted">' + U.esc(F.dateLong(d.nextSession.date)) + '</span>' +
          U.badge(F.time(d.nextSession.start) + ' – ' + F.time(d.nextSession.end)) + '</div>' +
        '<div class="pt-bold">' + U.esc(F.isAR() ? d.nextSession.titleAR : d.nextSession.titleEN) + '</div>' +
        '<div class="pt-xs pt-muted">' + U.esc(F.isAR() ? d.nextSession.courtAR : d.nextSession.courtEN) + '</div>' +
      '</div>');

      var att = U.card(T('الحضور هذا الموسم', 'Attendance this season'), '<div class="pt-stack">' +
        '<div class="pt-row" style="gap:var(--pt-s4);flex-wrap:wrap">' +
          [['present', d.attendance.present], ['late', d.attendance.late], ['excused', d.attendance.excused], ['absent', d.attendance.absent]].map(function (x) {
            return '<div><b class="pt-num" style="font-size:var(--pt-fs-lg)">' + F.int(x[1]) + '</b><div class="pt-xs pt-muted">' + U.esc(U.statusLabel(x[0])) + '</div></div>';
          }).join('') +
        '</div>' + U.bar(d.attendance.pct, d.attendance.pct >= 85 ? 'ok' : 'warn', true) + '</div>');

      var ev = d.evaluation;
      var evaluation = U.card(T('تقييم طفلك', 'Your child\'s evaluation'), '<div class="pt-stack">' +
        (ev ? '<div class="pt-row" style="justify-content:space-between;align-items:baseline">' +
          '<div><b class="pt-num" style="font-size:var(--pt-fs-2xl)">' + F.dec(ev.score, 1) + '</b><span class="pt-muted"> /5</span></div>' +
          '<span class="pt-xs pt-muted">' + U.esc(F.date(ev.date)) + '</span></div>' +
          U.criteriaBars(d.criteria, ev.scores) +
          '<div class="pt-alert pt-alert--info" style="margin-top:var(--pt-s2)">' + U.icon('info') + '<div>' + U.esc(F.isAR() ? ev.noteAR : ev.noteEN) + '</div></div>' +
          '<p class="pt-hint">' + U.esc(T('التقييم وصف لمهارات طفلك في تاريخه، ومش مقارنة مع أطفال تانيين ولا ترتيب.', 'This is a description of your child\'s skills on that date, not a comparison or a ranking.')) + '</p>'
          : U.empty(T('مفيش تقييم لسه', 'No evaluation yet'), T('هيظهر هنا أول ما المدرب يسجله.', 'It appears here as soon as the coach records it.'))) +
      '</div>');

      var money = U.card(T('الفواتير والمدفوعات', 'Invoices & payments'), '<div class="pt-list" style="margin:0 calc(var(--pt-s4) * -1) calc(var(--pt-s4) * -1)">' +
        d.invoices.map(function (i) {
          return '<div class="pt-list__item"><div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.month(i.month)) + '</div>' +
            '<div class="pt-list__meta pt-num">' + U.esc(i.number + ' · ' + T('مدفوع ', 'paid ') + F.money(i.paidPiasters)) + '</div></div>' +
            '<div style="text-align:end"><div class="pt-num pt-small pt-bold">' + F.money(i.amountPiasters) + '</div>' + U.statusBadge(i.status) + '</div>' +
            (i.balancePiasters > 0 ? '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="pay" data-balance="' + i.balancePiasters + '">' + U.esc(T('سداد', 'Pay')) + '</button>' : '') +
          '</div>';
        }).join('') + '</div>');

      var consent = U.card(T('الموافقات والإشعارات', 'Consent & notifications'), '<div class="pt-stack">' +
        '<label class="pt-check"><input type="checkbox" checked data-change="notify"><span>' + U.esc(T('أوافق على إشعارات الحضور والمدفوعات', 'Send me attendance and payment notifications')) + '</span></label>' +
        '<label class="pt-check"><input type="checkbox" data-change="photo"><span>' + U.esc(T('أوافق على استخدام صورة ابني داخل الأكاديمية', 'Allow my child\'s photo inside the academy')) + '</span></label>' +
        '<p class="pt-hint">' + U.esc(T('الموافقة اختيارية ويمكن سحبها في أي وقت. آخر تحديث ', 'Consent is optional and can be withdrawn at any time. Updated ') + F.date(d.consent.updatedAt)) + '</p>' +
      '</div>');

      return head + '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' + child + next + evaluation + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + att + money + consent + '</div></div>';
    },
    actions: {
      pay: function (el) {
        var balance = parseInt(el.getAttribute('data-balance'), 10);
        U.modal(T('سداد فاتورة', 'Pay invoice'),
          '<p class="pt-small">' + U.esc(T('المبلغ المستحق ', 'Amount due ') + F.money(balance)) + '</p>' +
          '<p class="pt-hint">' + U.esc(T('الدفع الإلكتروني هيتم تفعيله مع بوابة الدفع. حاليا السداد كاش أو تحويل عن طريق المحاسب.', 'Online payment arrives with the payment gateway. For now pay cash or by transfer through the accountant.')) + '</p>',
          '<button class="pt-btn pt-btn--ghost" data-action="modal-close">' + U.esc(T('إغلاق', 'Close')) + '</button>' +
          '<button class="pt-btn pt-btn--primary" data-action="modal-close">' + U.esc(T('تمام', 'Got it')) + '</button>');
      }
    }
  };
})(window.PT = window.PT || {});
