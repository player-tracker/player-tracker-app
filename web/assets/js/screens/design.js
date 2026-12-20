/* Design system — the reference page the dev team builds against. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  function swatch(name, v, cssVar) {
    return '<div class="pt-swatch"><div class="pt-swatch__chip" style="background:' + v + '"></div>' +
      '<div class="pt-swatch__meta"><b>' + U.esc(name) + '</b>' + U.esc(v) + '<br>' + U.esc(cssVar) + '</div></div>';
  }

  PT.screens.design = {
    render: async function () {
      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('نظام التصميم', 'Design system')) + '</h1>' +
        '<p>' + U.esc(T('نفس الرموز والمكونات في كل شاشة · عربي وإنجليزي · لايت ودارك', 'The same tokens and components on every screen · AR & EN · light and dark')) + '</p></div>' +
        '<div class="pt-pagehead__actions"><button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="toggle-theme-here">' + U.icon('moon') + U.esc(T('بدّل الثيم', 'Toggle theme')) + '</button></div></div>';

      var brand = U.card(T('هوية اللون', 'Brand colour'), '<div class="pt-stack">' +
        '<p class="pt-hint">' + U.esc(T('الألوان الأساسية هي نفس قيم النسخة الحية: كحلي #06182d وبرتقالي #ff7900. الباقي سلالم مشتقة.', 'The core values are the live app\'s own: navy #06182d and orange #ff7900. The rest are derived scales.')) + '</p>' +
        '<div class="pt-ds-label">' + U.esc(T('كحلي', 'Navy')) + '</div><div class="pt-ds-swatches">' +
          [['950','#04101d','--pt-navy-950'],['900','#06182d','--pt-navy-900'],['800','#0b2542','--pt-navy-800'],['700','#153854','--pt-navy-700'],['600','#24425e','--pt-navy-600'],['400','#5b6b7f','--pt-navy-400'],['200','#dde5ee','--pt-navy-200'],['50','#f5f7fa','--pt-navy-50']].map(function (c) { return swatch(c[0], c[1], c[2]); }).join('') +
        '</div>' +
        '<div class="pt-ds-label">' + U.esc(T('برتقالي', 'Orange')) + '</div><div class="pt-ds-swatches">' +
          [['700','#b85400','--pt-orange-700'],['500','#ff7900','--pt-orange-500'],['300','#ffb066','--pt-orange-300'],['100','#ffe9d6','--pt-orange-100']].map(function (c) { return swatch(c[0], c[1], c[2]); }).join('') +
        '</div>' +
        '<div class="pt-ds-label">' + U.esc(T('دلالات', 'Semantic')) + '</div><div class="pt-ds-swatches">' +
          [['success','#34d399','--pt-green-500'],['warning','#fbbf24','--pt-amber-500'],['danger','#f87171','--pt-red-500'],['info','#3b82f6','--pt-blue-500']].map(function (c) { return swatch(T(c[0] === 'success' ? 'نجاح' : c[0] === 'warning' ? 'تحذير' : c[0] === 'danger' ? 'خطأ' : 'معلومة', c[0].charAt(0).toUpperCase() + c[0].slice(1)), c[1], c[2]); }).join('') +
        '</div>' +
        '<p class="pt-hint">' + U.esc(T('كل عنصر بياخد لونه من رموز الثيم (--pt-bg, --pt-surface, --pt-ink, --pt-line). مفيش لون مكتوب مباشرة في الشاشات.', 'Every element takes its colour from theme tokens (--pt-bg, --pt-surface, --pt-ink, --pt-line). Screens never hard-code a colour.')) + '</p>' +
      '</div>');

      var type = U.card(T('الخط والمقاسات', 'Type scale'), '<div class="pt-stack" style="gap:var(--pt-s2)">' +
        [['4xl','44','عنوان كبير','Display'],['3xl','36','نتيجة مباراة','Score'],['2xl','28','رقم مؤشر','KPI'],['xl','22','عنوان صفحة','Page title'],['lg','18','عنوان قسم','Section'],['base','16','نص أساسي','Body'],['md','14','جداول','Table'],['sm','13','مساعدة','Helper'],['xs','12','شارات','Badges'],['2xs','11','تسميات صغيرة','Micro']].map(function (r) {
          return '<div class="pt-type-row"><span style="font-size:' + r[1] + 'px;line-height:1.2;font-weight:600">' + U.esc(r[2]) + '</span>' +
            '<span class="pt-muted">' + U.esc(r[3]) + '</span><span class="pt-num">' + r[1] + 'px · --pt-fs-' + r[0] + '</span></div>';
        }).join('') +
        '<p class="pt-hint">' + U.esc(T('الخط IBM Plex Sans Arabic — عربي ولاتيني في نفس العائلة، أوزان 400/500/600/700. الأرقام دائمًا لاتينية وجدولية في الجداول.', 'IBM Plex Sans Arabic — Arabic and Latin in one family, weights 400/500/600/700. Numbers are always Latin and tabular inside tables.')) + '</p>' +
      '</div>');

      var space = U.card(T('المسافات والزوايا', 'Spacing & radius'), '<div class="pt-stack">' +
        '<div class="pt-ds-row">' + [4,8,12,16,20,24,32,40,48,64].map(function (n) {
          return '<div style="text-align:center"><div style="width:' + n + 'px;height:16px;background:var(--pt-brand);border-radius:2px"></div><span class="pt-xs pt-muted pt-num">' + n + '</span></div>';
        }).join('') + '</div>' +
        '<div class="pt-ds-row">' + [['8','sm'],['10','md'],['14','lg'],['20','xl'],['999','pill']].map(function (r) {
          return '<div style="width:64px;height:44px;background:var(--pt-surface-2);border:1px solid var(--pt-line);border-radius:' + r[0] + 'px;display:flex;align-items:center;justify-content:center;font-size:11px" class="pt-muted">' + r[1] + '</div>';
        }).join('') + '</div>' +
        '<p class="pt-hint">' + U.esc(T('شبكة 4 بكسل. أهداف اللمس 44 بكسل على الأقل في الموبايل.', '4px grid. Touch targets are at least 44px on phones.')) + '</p>' +
      '</div>');

      var buttons = U.card(T('الأزرار', 'Buttons'), '<div class="pt-stack">' +
        '<div class="pt-ds-row"><button class="pt-btn pt-btn--primary">' + U.esc(T('أساسي', 'Primary')) + '</button>' +
        '<button class="pt-btn pt-btn--secondary">' + U.esc(T('ثانوي', 'Secondary')) + '</button>' +
        '<button class="pt-btn pt-btn--ghost">' + U.esc(T('شفاف', 'Ghost')) + '</button>' +
        '<button class="pt-btn pt-btn--danger">' + U.esc(T('خطر', 'Danger')) + '</button>' +
        '<button class="pt-btn pt-btn--primary" disabled>' + U.esc(T('معطل', 'Disabled')) + '</button></div>' +
        '<div class="pt-ds-row"><button class="pt-btn pt-btn--primary pt-btn--sm">' + U.icon('plus') + U.esc(T('صغير', 'Small')) + '</button>' +
        '<button class="pt-btn pt-btn--primary">' + U.icon('check') + U.esc(T('افتراضي', 'Default')) + '</button>' +
        '<button class="pt-btn pt-btn--secondary pt-btn--icon" aria-label="icon">' + U.icon('edit') + '</button>' +
        '<a class="pt-btn pt-btn--link" href="#/design">' + U.esc(T('رابط', 'Link button')) + '</a></div>' +
      '</div>');

      var inputs = U.card(T('الحقول', 'Inputs'), '<div class="pt-stack">' +
        '<label class="pt-field"><span class="pt-label">' + U.esc(T('اسم اللاعب', 'Player name')) + '</span><input class="pt-input" value="' + U.esc(T('عبد الرحمن محمد السيد عبد العال', 'Abdulrahman Mohamed Elsayed Abdel-Aal')) + '"></label>' +
        '<div class="pt-row" style="gap:var(--pt-s2)"><label class="pt-field" style="flex:1"><span class="pt-label">' + U.esc(T('الفريق', 'Team')) + '</span><select class="pt-select"><option>' + U.esc(T('تحت 14 سنة', 'U14')) + '</option></select></label>' +
        '<label class="pt-field" style="width:120px"><span class="pt-label">' + U.esc(T('الرقم', 'No.')) + '</span><input class="pt-input pt-num" value="99"></label></div>' +
        '<div class="pt-search">' + U.icon('search') + '<input class="pt-input" placeholder="' + U.esc(T('ابحث بالاسم', 'Search by name')) + '"></div>' +
        '<label class="pt-field"><span class="pt-label">' + U.esc(T('ملاحظة', 'Note')) + '</span><textarea class="pt-textarea" placeholder="' + U.esc(T('ملاحظة المدرب', 'Coach note')) + '"></textarea></label>' +
        '<label class="pt-field"><span class="pt-label">' + U.esc(T('خطأ', 'Error state')) + '</span><input class="pt-input" style="border-color:var(--pt-bad-ink)" value="0100"><span class="pt-error">' + U.esc(T('رقم غير صحيح', 'Invalid number')) + '</span></label>' +
        '<label class="pt-check"><input type="checkbox" checked><span>' + U.esc(T('خيار محدد', 'Checked option')) + '</span></label>' +
        '<div class="pt-seg pt-seg--ok"><button aria-pressed="true">' + U.esc(T('حاضر', 'Present')) + '</button><button>' + U.esc(T('متأخر', 'Late')) + '</button><button>' + U.esc(T('بعذر', 'Excused')) + '</button><button>' + U.esc(T('غائب', 'Absent')) + '</button></div>' +
      '</div>');

      var badges = U.card(T('الشارات والحالات', 'Badges & states'), '<div class="pt-stack">' +
        '<div class="pt-ds-row">' + ['present','late','excused','absent'].map(function (k) { return U.statusBadge(k); }).join('') + '</div>' +
        '<div class="pt-ds-row">' + ['paid','partial','overdue','unpaid'].map(function (k) { return U.statusBadge(k); }).join('') + '</div>' +
        '<div class="pt-ds-row">' + ['scheduled','final','canceled'].map(function (k) { return U.statusBadge(k); }).join('') + '</div>' +
        '<div class="pt-ds-row">' + ['active','pending','inactive'].map(function (k) { return U.statusBadge(k); }).join('') + U.badge('Academy Pro', 'brand') + '</div>' +
        '<p class="pt-hint">' + U.esc(T('الشارة تحمل كلمة الحالة + نقطة لون. اللون لوحده مش كفاية لضعاف النظر.', 'A badge carries the state word plus a colour dot. Colour alone is never the signal.')) + '</p>' +
      '</div>');

      var kpis = U.card(T('المؤشرات والبطاقات', 'KPI cards'), '<div class="pt-grid pt-grid--kpi">' +
        U.kpi(T('اللاعبون', 'Players'), F.int(99), U.esc(T('3 بانتظار الموافقة', '3 pending'))) +
        U.kpi(T('الحضور', 'Attendance'), F.pct(87.4, 1), '', 'ok') +
        U.kpi(T('متأخرات', 'Outstanding'), F.moneyShort(4510000), '', 'bad') +
      '</div>');

      var table = U.card(T('الجدول', 'Table'), '<div class="pt-tablewrap"><table class="pt-table">' +
        '<thead><tr><th>' + U.esc(T('اللاعب', 'Player')) + '</th><th class="pt-num">' + U.esc(T('الحضور', 'Attendance')) + '</th><th class="pt-num">' + U.esc(T('التقييم', 'Score')) + '</th><th class="pt-num">' + U.esc(T('رصيد', 'Balance')) + '</th></tr></thead><tbody>' +
        '<tr><td>' + U.esc(T('عبد الرحمن محمد السيد عبد العال', 'Abdulrahman Mohamed Elsayed Abdel-Aal')) + '</td><td class="pt-num">91.7%</td><td class="pt-num">3.6</td><td class="pt-num">—</td></tr>' +
        '<tr><td>' + U.esc(T('يوسف عبد الرحمن الشاذلي', 'Youssef Abdelrahman Elshazly')) + '</td><td class="pt-num">84.0%</td><td class="pt-num">4.1</td><td class="pt-num">450.00</td></tr>' +
        '</tbody></table></div>');

      var states = U.card(T('الحالات الفارغة والمودال والتوست', 'Empty, modal & toast'), '<div class="pt-stack">' +
        U.empty(T('مفيش مباريات قادمة', 'No upcoming matches'), T('أضف مباراة من شاشة المباريات وهتظهر هنا.', 'Add one from the matches screen and it shows here.')) +
        '<div class="pt-ds-row"><button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="demo-modal">' + U.esc(T('افتح مودال', 'Open modal')) + '</button>' +
        '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="demo-toast">' + U.esc(T('توست نجاح', 'Success toast')) + '</button>' +
        '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="demo-toast-bad">' + U.esc(T('توست خطأ', 'Error toast')) + '</button></div>' +
      '</div>');

      var formats = U.card(T('الأرقام والتواريخ', 'Numbers & dates'), '<div class="pt-tablewrap"><table class="pt-table">' +
        '<thead><tr><th>' + U.esc(T('النوع', 'Kind')) + '</th><th>' + U.esc(T('عربي', 'Arabic')) + '</th><th>' + U.esc(T('إنجليزي', 'English')) + '</th></tr></thead><tbody>' +
        [
          [T('عدد صحيح', 'Integer'), new Intl.NumberFormat('ar-EG-u-nu-latn').format(1234567), new Intl.NumberFormat('en-GB').format(1234567)],
          [T('نسبة', 'Percentage'), '87.4%', '87.4%'],
          [T('مبلغ', 'Money'), '1,250.50 ج.م', 'EGP 1,250.50'],
          [T('تاريخ طويل', 'Long date'), 'الأحد 20 ديسمبر 2026', 'Sun 20 Dec 2026'],
          [T('شهر', 'Month'), 'ديسمبر 2026', 'December 2026'],
          [T('وقت', 'Time'), '6:00 م', '6:00 PM'],
          [T('بيانات ناقصة', 'Missing value'), '—', '—']
        ].map(function (r) { return '<tr><td>' + U.esc(r[0]) + '</td><td class="pt-num">' + U.esc(r[1]) + '</td><td class="pt-num">' + U.esc(r[2]) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' +
        '<p class="pt-hint" style="margin-top:var(--pt-s2)">' + U.esc(T('الأرقام لاتينية في اللغتين (العُرف المصري)، مع فواصل الآلاف. المبالغ بالقرش في البيانات وبتظهر بمنزلتين. الصفر والبيانات الناقصة مختلفين دائمًا.', 'Latin digits in both languages (Egyptian convention) with thousands separators. Money is piasters in data and shows two decimals. Zero and missing are always different.')) + '</p>');

      var rtl = U.card(T('الاتجاه RTL / LTR', 'RTL / LTR'), '<div class="pt-stack">' +
        '<ul class="pt-stack" style="gap:6px">' +
          [T('الاتجاه بيتحدد على <html dir> مرة واحدة، وكل المسافات بـ margin-inline-start / padding-inline.', 'Direction is set once on <html dir>; all spacing uses margin-inline-start / padding-inline.'),
           T('الأيقونات الاتجاهية (سهم الرجوع، chevrons) بتنعكس مع اللغة؛ أيقونات الكرة والتقييم لأ.', 'Directional icons (back arrow, chevrons) flip with the language; ball and rating icons do not.'),
           T('الجداول: العمود الأول (الاسم) دائمًا في بداية السطر، والأرقام في نهاية السطر.', 'Tables: the name column always sits at the line start and numbers at the line end.'),
           T('الرسوم البيانية الزمنية تفضل من الشمال لليمين في اللغتين لأن الزمن مقروء كده.', 'Time-series charts stay left-to-right in both languages because time reads that way.'),
           T('الأسماء والأرقام اللاتينية بتتعزل داخل النص العربي عشان ما تتكسرش.', 'Latin names and numbers are isolated inside Arabic text so they never break.')].map(function (li) {
            return '<li class="pt-small" style="display:flex;gap:8px"><span style="color:var(--pt-brand)">•</span><span>' + U.esc(li) + '</span></li>';
          }).join('') +
        '</ul>' +
        '<div class="pt-ds-row"><span class="pt-badge">RTL: ٣٦٠px · عربي</span><span class="pt-badge">LTR: 1440px · English</span></div>' +
      '</div>');

      var guesses = U.card(T('افتراضات محتاجة مراجعتك', 'Assumptions to check'), '<ul class="pt-stack" style="gap:8px">' +
        [T('اللوجو مرسوم من جديد (كرة + كحلي/برتقالي) — مش ملف اللوجو الأصلي اللي وافقت عليه.', 'The logo is redrawn (ball + navy/orange) — not your approved logo file.'),
         T('الحضور بنظام الحصة (session) زي ما المواصفات طلبت، مش لاعب/تاريخ زي النسخة الحالية.', 'Attendance is session-based as the spec asks, not player/date like the live app.'),
         T('أوزان التقييم (18/14/12/16/10/10/12/8) مقترحة مني، قابلة للتعديل.', 'The evaluation weights are my proposal, adjustable.'),
         T('المدفوعات: كاش/تحويل/بطاقة بدون بوابة دفع — السداد الإلكتروني لسه مش متبني.', 'Payments: cash/transfer/card with no gateway — online payment is not built yet.'),
         T('شريط «نسخة تجريبية» وتبديل الدور أداة عرض، مش جزء من التطبيق النهائي.', 'The demo bar and role switch are a review tool, not part of the product.'),
         T('شاشات مدير المنصة مش متصممة هنا (خارج نطاق الواجهة دي).', 'Platform-admin screens are not designed here (outside this UI scope).'),
         T('القالب والفقرة في خطة الحصة محتوى تجريبي.', 'Session-plan segments and templates are demo content.')].map(function (li) {
          return '<li class="pt-small" style="display:flex;gap:8px"><span style="color:var(--pt-brand)">•</span><span>' + U.esc(li) + '</span></li>';
        }).join('') + '</ul>');

      return head +
        '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' + brand + type + space + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + formats + rtl + '</div></div>' +
        '<div class="pt-cols pt-cols--even"><div class="pt-stack" style="gap:var(--pt-s3)">' + buttons + inputs + '</div><div class="pt-stack" style="gap:var(--pt-s3)">' + badges + kpis + '</div></div>' +
        '<div class="pt-cols pt-cols--even"><div class="pt-stack" style="gap:var(--pt-s3)">' + table + states + '</div><div class="pt-stack" style="gap:var(--pt-s3)">' + guesses + '</div></div>';
    },
    actions: {
      'toggle-theme-here': function () { PT.app.toggleTheme(); },
      'demo-modal': function () {
        U.modal(T('تأكيد', 'Confirm'), '<p class="pt-small">' + U.esc(T('ده مودال قياسي: عنوان، محتوى، وأزرار في الأسفل.', 'This is the standard modal: title, body, actions at the bottom.')) + '</p>',
          '<button class="pt-btn pt-btn--ghost" data-action="modal-close">' + U.esc(T('إلغاء', 'Cancel')) + '</button>' +
          '<button class="pt-btn pt-btn--primary" data-action="modal-close">' + U.esc(T('تأكيد', 'Confirm')) + '</button>');
      },
      'demo-toast': function () { U.toast(T('تم الحفظ', 'Saved')); },
      'demo-toast-bad': function () { U.toast(T('حصل خطأ — جرّب تاني', 'Something failed — try again'), 'bad'); }
    }
  };
})(window.PT = window.PT || {});
