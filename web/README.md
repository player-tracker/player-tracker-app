# Player Tracker — الواجهة (نظام التصميم + الشاشات)

واجهة كاملة لكرة السلة، عربي أولًا (RTL) وإنجليزي (LTR)، موبايل أولًا، لايت ودارك،
مبنية على نفس هوية النسخة الحية: كحلي `#06182d` وبرتقالي `#ff7900`.

هذه الحزمة **واجهة فقط**: لا تلمس قاعدة البيانات ولا الـAPI. كل البيانات وهمية وتأتي من
ملف واحد (`assets/js/api.js`) يمكن استبداله بطلبات الـAPI الحقيقية بدون تعديل أي شاشة.

## التشغيل

لا يوجد build ولا تبعيات. افتح `index.html` في المتصفح مباشرة، أو:

```bash
python3 -m http.server 8000
# http://localhost:8000
```

روابط مفيدة أثناء المراجعة:

- `index.html?lang=en` — إنجليزي، `?lang=ar` — عربي
- `?theme=dark` / `?theme=light`
- `?role=owner|coach|accountant|parent`
- `#/design` — صفحة نظام التصميم
- `#/player/p1` — ملف اللاعب، `#/match/m1` — صندوق الإحصاء

## الهيكل

```
index.html
assets/css/tokens.css        رموز التصميم: ألوان، خط، مسافات، زوايا، ظلال، ثيمين
assets/css/base.css          reset + typography + utilities (logical properties فقط)
assets/css/components.css    الأزرار، الحقول، البطاقات، الجداول، الشارات، المودال، التوست…
assets/css/app.css           الـshell (header/sidebar/bottom nav) وتخطيطات الشاشات
assets/js/http.js            النقل: عقود API-CONTRACTS.md v1 + أخطاء {error,message}
assets/js/fixtures.js        بيانات تجريبية بشكل الجداول الحقيقية (ديمو + صفحة التصميم)
assets/js/api.js             ★ الـadapter: يحوّل صفوف الـAPI إلى نماذج الشاشات
assets/js/i18n.js            T(ar,en) + تنسيق الأرقام والتواريخ والعملة
assets/js/ui.js              أيقونات + مكونات HTML + المودال/التوست
assets/js/app.js             الراوتر (hash) + التنقل حسب الدور + الثيم واللغة
assets/js/screens/*.js       شاشة لكل ملف
```

## طبقة البيانات

- `http.js` = النقل فقط: نفس المسارات والعقود المنشورة في `API-CONTRACTS.md` v1
  (`/api/login`, `/api/teams`, `/api/attendance/bulk`, ...)، `Authorization: Bearer`،
  ولا يُرسل `academy_id` أبدًا، والأخطاء تُرفع كـ `PT.ApiError{status, code, message}`
  من `{error, message}` (`plan_limit_*`، `payment_exceeds_invoice`، `session_conflict`،
  `not_found`، `not_authorized`، `42501` …).
- `api.js` = الـadapter: يحوّل صفوف الـAPI (uuid، piasters، `three_pm`،
  `decision_making`) إلى نماذج الشاشات (نسب حضور، أرصدة من `invoice_balances`،
  مجاميع صندوق الإحصاء). الشاشات لا تعرف شيئًا عن أسماء حقول الـAPI.
- `fixtures.js` = بيانات العرض في شكل الجداول الحقيقية. تُستخدم في صفحة التصميم
  دائمًا، وفي الديمو لما مفيش `baseUrl`.

**توصيل الـAPI:** `index.html?api=https://host` أو `PT.http.setBaseUrl('https://host')`
قبل `PT.boot()`. من غير `api` بيشتغل على الـfixtures، وده اللي بيخلي البيلد يفتح
ويتراجع من غير سيرفر.

اصطلاحات متفق عليها في كل الدوال:

| الاصطلاح | التفصيل |
|---|---|
| المال | أعداد صحيحة **بالقرش** (`amountPiasters`)، لا `float` أبدًا |
| النسب | رقم من 0 إلى 100، أو `null` لما مفيش مقام |
| النقص | `null` وليس صفر؛ الشاشة تعرض `—` |
| القوائم | كل رد فيه `total` عشان «عرض N من M» |
| التعديلات | ترجع `{ok:true}` أو ترفض بـ `{code,message}` والتوست يعرض الرسالة |

الدوال الحالية: `session, dashboard, teams, players, player, attendanceSession,
saveAttendance, evaluations, saveEvaluation, trainings, saveTraining, matches, match,
invoices, recordPayment, reports, settings, parent`.

## الأدوار والتنقل

| الدور | يرى |
|---|---|
| المالك | كل الشاشات (بيانات + مالية + إعدادات) |
| المدرب | فرقه فقط: حضور، تقييم، تدريب، مباريات، تقارير — بلا مالية أو اشتراك |
| المحاسب | الرئيسية المالية، الفواتير والمدفوعات، التقارير المالية |
| ولي الأمر | بوابة ولي الأمر فقط (طفله وحده) |

شريط «نسخة تجريبية» أعلى الصفحة أداة مراجعة لتبديل الدور، وليس جزءًا من المنتج.

## الشاشات

`#/dashboard` · `#/teams` · `#/players` · `#/player/:id` · `#/attendance` ·
`#/evaluations` · `#/training` · `#/matches` · `#/match/:id` · `#/invoices` ·
`#/reports` · `#/settings` · `#/parent` · `#/design`

## ما تم التحقق منه

- لا يوجد تمرير أفقي على 320px و360px في أي شاشة (قياس `scrollWidth` لكل صفحة)،
  ولا على 1440px.
- الحالات القصوى: 99 لاعبًا (96 نشط)، أسماء عربية طويلة، رقم قميص 99، نتيجة 78–74،
  مبالغ بالقرش، وعشرات الفواتير المتأخرة في نفس الشهر.
- عربي RTL وإنجليزي LTR من نفس المكوّنات، وثيم لايت/دارك من نفس الرموز.
- كل الأيقونات SVG مضمّنة، والخط IBM Plex Sans Arabic محلي (بدون شبكة).

## خارج النطاق / الحدود

- لا تسجيل دخول حقيقي ولا جلسات؛ تبديل الدور للعرض فقط.
- لا حفظ دائم: إعادة تحميل الصفحة ترجّع بيانات الـfixtures لأصلها (مع `?api=` الحفظ على الخادم).
- تصدير PDF وCSV وطباعة التقارير: الطباعة تعمل من المتصفح؛ توليد الملفات على الخادم.
- شاشات مدير المنصة (الباقات وحالة اشتراك الأكاديميات) غير مصممة هنا.
