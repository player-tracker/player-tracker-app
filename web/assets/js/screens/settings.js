/* Settings — academy, subscription, branches, coaches, courts, permissions,
   audit log and backup. Owner-only screen. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  function auditName(id, coaches) {
    if (id === 'system') return T('النظام', 'System');
    var c = (coaches || []).filter(function (x) { return x.id === id; })[0];
    return c ? (F.isAR() ? c.nameAR : c.nameEN) : id;
  }
  function permLabel(v) {
    return v === 'full' ? T('كامل', 'Full') : v === 'own' ? T('الخاص به', 'Own') : v === 'read' ? T('قراءة', 'Read') : v === 'limited' ? T('محدود', 'Limited') : v === 'financial' ? T('مالي', 'Financial') : T('لا شيء', 'None');
  }
  function permTone(v) {
    return v === 'full' ? 'ok' : v === 'none' ? '' : 'info';
  }

  PT.screens.settings = {
    render: async function () {
      var d = await PT.api.settings();
      var a = d.academy;

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('الإعدادات', 'Settings')) + '</h1>' +
        '<p>' + U.esc(T('الأكاديمية والصلاحيات والاشتراك', 'Academy, permissions and subscription')) + '</p></div></div>';

      var academy = U.card(T('الأكاديمية', 'Academy'), '<dl class="pt-kv">' +
        '<dt>' + U.esc(T('الاسم', 'Name')) + '</dt><dd>' + U.esc(F.isAR() ? a.nameAR : a.nameEN) + '</dd>' +
        '<dt>' + U.esc(T('اللغة', 'Language')) + '</dt><dd>' + U.esc(T('العربية (مصر) + الإنجليزية', 'Arabic (Egypt) + English')) + '</dd>' +
        '<dt>' + U.esc(T('الفروع', 'Branches')) + '</dt><dd>' + F.int(d.branches.length) + '</dd>' +
        '<dt>' + U.esc(T('الملاعب', 'Courts')) + '</dt><dd>' + F.int(d.courts.length) + '</dd>' +
        '</dl>', { action: '<button class="pt-btn pt-btn--ghost pt-btn--sm" data-action="edit-academy">' + U.esc(T('تعديل', 'Edit')) + '</button>' });

      var sub = U.card(T('الاشتراك', 'Subscription'), '<div class="pt-stack">' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('الباقة', 'Plan')) + '</span>' + U.badge('Academy Pro', 'brand') + '</div>' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('السعر الحالي', 'Current price')) + '</span><b class="pt-num">' + F.money(a.pricePiasters) + ' / ' + U.esc(T('شهر', 'mo')) + '</b></div>' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('التجديد', 'Renews')) + '</span><span>' + F.date(a.renewsOn) + '</span></div>' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('السعر بعد العرض', 'After the offer')) + '</span><span class="pt-num">' + F.money(39900) + ' / ' + U.esc(T('شهر', 'mo')) + '</span></div>' +
        '<p class="pt-hint">' + U.esc(F.isAR() ? a.trialNoteAR : a.trialNoteEN) + '</p>' +
      '</div>');

      var branches = U.card(T('الفروع', 'Branches'), '<div class="pt-list" style="margin:0 calc(var(--pt-s4) * -1) calc(var(--pt-s4) * -1)">' +
        d.branches.map(function (b) {
          return '<div class="pt-list__item"><div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.isAR() ? b.nameAR : b.nameEN) + '</div>' +
            '<div class="pt-list__meta">' + U.esc((F.isAR() ? b.addressAR : b.addressEN) + ' · ' + F.int(b.teams) + ' ' + T('فرق', 'teams') + ' · ' + F.int(b.courts) + ' ' + T('ملاعب', 'courts')) + '</div></div>' +
            U.icon('chevronEnd') + '</div>';
        }).join('') + '</div>');

      var coaches = U.card(T('المستخدمون والمدربون', 'Users & coaches'), '<div class="pt-list" style="margin:0 calc(var(--pt-s4) * -1) calc(var(--pt-s4) * -1)">' +
        d.coaches.map(function (c) {
          return '<div class="pt-list__item">' + U.avatar(F.isAR() ? c.nameAR : c.nameEN, 'sm', 'navy') +
            '<div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.isAR() ? c.nameAR : c.nameEN) + '</div>' +
            '<div class="pt-list__meta pt-num" dir="ltr">' + U.esc(c.phone) + '</div></div>' +
            U.badge(c.role === 'owner' ? T('مالك', 'Owner') : c.role === 'coach' ? T('مدرب', 'Coach') : T('محاسب', 'Accountant'), c.role === 'owner' ? 'brand' : '') + '</div>';
        }).join('') + '</div>');

      var courts = U.card(T('الملاعب', 'Courts'), '<div class="pt-stack" style="gap:6px">' +
        d.courts.map(function (c) { return '<div class="pt-row" style="gap:var(--pt-s2)">' + U.icon('pin') + '<span class="pt-small pt-truncate">' + U.esc(F.isAR() ? c.nameAR : c.nameEN) + '</span></div>'; }).join('') + '</div>');

      var roles = [['owner', T('المالك', 'Owner')], ['coach', T('المدرب', 'Coach')], ['accountant', T('المحاسب', 'Accountant')], ['parent', T('ولي الأمر', 'Parent')]];
      var perms = '<section class="pt-card pt-card--flush"><header class="pt-card__head"><h2>' + U.esc(T('الصلاحيات', 'Permissions')) + '</h2><span class="pt-spacer"></span>' +
        '<span class="pt-xs pt-muted">' + U.esc(T('المفروضة على الخادم', 'Enforced on the server')) + '</span></header>' +
        '<div class="pt-only-desktop pt-tablewrap"><table class="pt-table"><thead><tr><th>' + U.esc(T('الوحدة', 'Module')) + '</th>' +
        roles.map(function (r) { return '<th>' + U.esc(r[1]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        d.permissions.map(function (p) {
          return '<tr><td>' + U.esc(F.isAR() ? p.moduleAR : p.moduleEN) + '</td>' +
            roles.map(function (r) { return '<td><span class="pt-badge pt-badge--' + permTone(p[r[0]]) + '">' + U.esc(permLabel(p[r[0]])) + '</span></td>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="pt-only-mobile pt-stack" style="gap:var(--pt-s2);padding:var(--pt-s3)">' +
        d.permissions.map(function (p) {
          return '<div class="pt-card" style="padding:var(--pt-s3)"><div class="pt-small pt-bold" style="margin-bottom:6px">' + U.esc(F.isAR() ? p.moduleAR : p.moduleEN) + '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px">' +
            roles.map(function (r) {
              return '<div class="pt-row" style="gap:4px;min-width:0"><span class="pt-xs pt-muted" style="min-width:0;overflow:hidden;text-overflow:ellipsis">' + U.esc(r[1]) + '</span>' +
                '<span class="pt-badge pt-badge--' + permTone(p[r[0]]) + '" style="margin-inline-start:auto">' + U.esc(permLabel(p[r[0]])) + '</span></div>';
            }).join('') + '</div></div>';
        }).join('') + '</div></section>';

      var audit = U.card(T('سجل التدقيق', 'Audit log'), '<div class="pt-stack" style="gap:var(--pt-s2)">' +
        d.audit.map(function (x) {
          return '<div class="pt-row" style="gap:var(--pt-s2);align-items:flex-start">' + U.icon('shield', '') +
            '<div style="min-width:0"><div class="pt-small">' + U.esc(F.isAR() ? x.actionAR : x.actionEN) + '</div>' +
            '<div class="pt-xs pt-muted">' + U.esc(x.at + ' · ' + auditName(x.by, d.coaches)) + '</div></div></div>';
        }).join('') + '</div>');

      var backup = U.card(T('النسخ الاحتياطي', 'Backup'), '<div class="pt-stack">' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('آخر نسخة', 'Last backup')) + '</span><span class="pt-num pt-small">' + U.esc(d.backup.lastAt) + '</span></div>' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('الجدول', 'Schedule')) + '</span><span class="pt-small">' + U.esc(F.isAR() ? d.backup.scheduleAR : d.backup.scheduleEN) + '</span></div>' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-muted pt-small">' + U.esc(T('اختبار الاستعادة', 'Restore tested')) + '</span>' + U.badge(F.date(d.backup.restoreTestedAt), 'ok') + '</div>' +
        '<button class="pt-btn pt-btn--secondary pt-btn--sm pt-btn--block" data-action="backup-now">' + U.icon('database') + U.esc(T('نسخة احتياطية الآن', 'Back up now')) + '</button>' +
      '</div>');

      return head + '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' + perms + audit + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + academy + sub + branches + coaches + courts + backup + '</div></div>';
    },
    actions: {
      'edit-academy': function () { U.toast(T('تعديل بيانات الأكاديمية', 'Edit academy details')); },
      'backup-now': function () { U.toast(T('بدأت النسخة الاحتياطية', 'Backup started')); }
    }
  };
})(window.PT = window.PT || {});
