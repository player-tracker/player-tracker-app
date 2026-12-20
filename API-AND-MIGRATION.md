# API — العقود الحالية والترحيل
الخادم المحلي يستخدم JSON، وAuthorization: Bearer TOKEN بعد تسجيل الدخول. أخطاء 400 و401 و403 و404 و409. لا يثق الخادم في academy_id الوارد من العميل.
## مسارات منفذة
POST /api/register {"academy":"Demo","email":"demo@example.test","password":"LongDemoPassword!"}
POST /api/login {"email":"demo@example.test","password":"LongDemoPassword!"} => {"token":"..."}
POST /api/logout {}
GET /api/me
GET /api/plans
GET /api/dashboard
GET/POST /api/teams, /players, /attendance, /evaluations, /trainings, /matches, /courts, /match_stats, /invoices, /payments.
حقول كل كيان في FIELDS داخل app.py وschema.sql. جميع عمليات الإنشاء متسلسلة تحت SQLite BEGIN IMMEDIATE. تسجيل دفعة بالقرش مثل 35000 = 350 جنيه.
مثال:
POST /api/teams {"name":"U12","age_group":"2015"}
POST /api/players {"team_id":1,"name":"لاعب تجريبي","position":"PG","jersey":7}
POST /api/attendance {"player_id":1,"date":"2026-12-20","status":"present"}
POST /api/matches {"team_id":1,"date":"2026-12-20","opponent":"فريق تجريبي","our_score":52,"their_score":47}
POST /api/match_stats {"match_id":1,"player_id":1,"minutes":22,"fgm":5,"fga":9,"three_pm":2,"three_pa":4,"ftm":3,"fta":4,"assists":4}
IDs أعلاه توضيحية؛ استخدم المعرّفات المرجعة فعليًا. أمثلة Pro تتطلب تفعيل Pro محلي.
## مسارات إنتاج مستهدفة (غير منفذة هنا)
PATCH/DELETE لكل كيان مع تحقق صلاحيات وتدقيق وأرشفة، GET /reports/player/:id، GET /reports/team/:id، POST /imports/preview، POST /imports/commit، POST /invite، POST /billing/checkout، POST /billing/webhook، GET /parent/children، POST /sync/batch.
## ترحيل النسخة المنشورة
الموقع الحالي يحتوي نسخًا احتياطية واستعادة وCSV للتقارير، لكن لم يتم الحصول على ملف المصدر أو شكل الـbackup الحقيقي. لا تحاول استيراد النسخة الأصلية مباشرة قبل تحليلها.
1. صدّر النسخة الاحتياطية من الإعدادات واحفظها في مكان خاص.
2. خذ نسخة من مستودع GitHub واعمل branch منفصل. لا تنشر بيانات لاعبين أو أسرارًا في Git.
3. افحص بنية JSON محليًا دون رفع بيانات أطفال إلى أدوات عامة. جهز mapping للأكاديمية والفرق واللاعبين والمدربين والتواريخ والحضور والتقييمات والتدريبات والمباريات.
4. حقول التقييم الحالية (التصويب/المحاورة/التمرير/الدفاع/اللياقة/السلوك): احتفظ بها، ولا تخترع درجات المتابعة واتخاذ القرار؛ استيرادها NULL في قاعدة الإنتاج، وسجل تعذر حساب التقييم الكلي حتى اكتمال القياسات أو اتفق على صيغة للتغطية.
5. اربط كل ID قديم بمعرف جديد داخل الأكاديمية. استخدم نسخة جافة تُظهر عدد السجلات والمكررات والمفقودة، ثم تحقق من التعداد والتقارير.
6. احتفظ بالتصدير الأصلي وخطة rollback؛ افتح النظام القديم للقراءة فقط في فترة الانتقال. لا تستبدل الموقع المنشور قبل قبول النتائج.
## قبل الإنتاج
PostgreSQL مع عزل tenant على مستوى الاستعلام والسياسات، HTTPS، حسابات منفصلة، rate limits، حماية XSS/CSRF حسب آلية المصادقة، إعادة تعيين كلمة المرور، تدوير الجلسات، اختبارات عزل كل دور، سجلات لا تحتوي أسرارًا، احتفاظ بالبيانات وسياسة حذف واستعادة، موافقة ولي الأمر حسب المتطلبات القانونية، مراجعة أمان مستقلة. الـstarter الحالي لا ينفذ كل ذلك.
