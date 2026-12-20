/* ==========================================================================
   API ADAPTER — the ONLY file that knows where data comes from.
   --------------------------------------------------------------------------
   Every screen calls PT.api.* and renders the result. To run the UI against
   the real backend, replace the bodies below with fetch() calls to the
   contracts the lead agent is defining; nothing else in the app changes.

   Conventions already aligned with docs/PRODUCT-AR.md:
   - money is integer piasters (never floats)
   - percentages are 0..100 numbers, null when there is no denominator
   - missing data is null, and null renders as "—" (distinct from 0)
   - every list response carries `total` so the UI can show "N of M"
   - mutations return {ok:true} or throw {code,message} for the UI to toast
   ========================================================================== */
(function (PT) {
  'use strict';

  PT.TODAY = '2026-12-20';

  /* ------------------------------ seeded rng ------------------------------ */
  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  var R = rng(20261220);
  function pick(a) { return a[Math.floor(R() * a.length)]; }
  function between(a, b) { return a + Math.floor(R() * (b - a + 1)); }

  /* -------------------------------- names --------------------------------- */
  var AR_FIRST = ['أحمد','محمود','عمر','يوسف','علي','حسن','كريم','طارق','سيف','زياد','مروان','أنس','بلال','خالد','رامي','شريف','عمرو','هشام','إياد','فؤاد','مصطفى','يحيى','آدم','مالك','نور'];
  var EN_FIRST = ['Ahmed','Mahmoud','Omar','Youssef','Ali','Hassan','Karim','Tarek','Seif','Ziad','Marwan','Anas','Bilal','Khaled','Ramy','Sherif','Amr','Hisham','Iyad','Fouad','Mostafa','Yehia','Adam','Malek','Nour'];
  var AR_LAST = ['عبد الرحمن','السيد','عبد العال','مصطفى','الشاذلي','النجار','الجندي','الفولي','شاكر','عبد العزيز','منصور','رفعت','درويش','القاضي','حجازي','سليم','عوض','بدوي','الطنطاوي','زكي'];
  var EN_LAST = ['Abdelrahman','Elsayed','Abdel-Aal','Mostafa','Elshazly','El-Naggar','Elgindy','Elfouly','Shaker','Abdelaziz','Mansour','Refaat','Darwish','Elkady','Hegazy','Selim','Awad','Badawy','Eltantawy','Zaki'];
  var POSITIONS = ['PG','SG','SF','PF','C'];
  var GUARDIAN_REL = ['والده','والدته'];

  /* ------------------------------- academy -------------------------------- */
  var academy = {
    id: 'ac_1',
    nameAR: 'أكاديمية كابتن عاطف',
    nameEN: 'Coach Atef Academy',
    plan: 'pro',
    planLabelAR: 'Academy Pro',
    planLabelEN: 'Academy Pro',
    pricePiasters: 27900,
    renewsOn: '2027-01-12',
    trialNoteAR: 'عرض الإطلاق — 279 ج.م/شهر لأول 100 أكاديمية، 12 شهرًا ثم 399 ج.م',
    trialNoteEN: 'Launch offer — EGP 279/month for the first 100 academies, 12 months, then EGP 399',
    branchesAR: ['الفرع الرئيسي — التجمع الخامس', 'فرع الشيخ زايد'],
    branchesEN: ['Main branch — Fifth Settlement', 'Sheikh Zayed branch'],
    lang: 'ar',
    theme: 'light'
  };

  var coaches = [
    { id: 'c1', nameAR: 'كابتن عاطف غريب', nameEN: 'Coach Atef Ghareeb', role: 'owner', phone: '+20 100 000 0001', teams: ['t1','t2','t3','t4'] },
    { id: 'c2', nameAR: 'كابتن كريم سامي', nameEN: 'Coach Karim Samy', role: 'coach', phone: '+20 100 000 0002', teams: ['t2','t4'] },
    { id: 'c3', nameAR: 'كابتن نهى مجدي', nameEN: 'Coach Noha Magdy', role: 'coach', phone: '+20 100 000 0003', teams: ['t1'] },
    { id: 'c4', nameAR: 'أستاذ حسام الدين', nameEN: 'Hossam Eldin', role: 'accountant', phone: '+20 100 000 0004', teams: [] }
  ];

  var courts = [
    { id: 'k1', nameAR: 'ملعب A — صالة رئيسية', nameEN: 'Court A — main hall' },
    { id: 'k2', nameAR: 'ملعب B — صالة تدريب', nameEN: 'Court B — training hall' },
    { id: 'k3', nameAR: 'ملعب خارجي', nameEN: 'Outdoor court' }
  ];

  var teams = [
    { id: 't1', nameAR: 'تحت 12 سنة', nameEN: 'U12', ageGroup: '2014–2015', coachId: 'c3', branch: 0, color: '#ff7900' },
    { id: 't2', nameAR: 'تحت 14 سنة', nameEN: 'U14', ageGroup: '2012–2013', coachId: 'c2', branch: 0, color: '#3b82f6' },
    { id: 't3', nameAR: 'تحت 16 سنة', nameEN: 'U16', ageGroup: '2010–2011', coachId: 'c1', branch: 0, color: '#34d399' },
    { id: 't4', nameAR: 'تحت 18 سنة', nameEN: 'U18', ageGroup: '2008–2009', coachId: 'c2', branch: 1, color: '#a855f7' }
  ];

  /* -------------------------------- players -------------------------------- */
  var LONG_NAMES = [
    { ar: 'عبد الرحمن محمد السيد عبد العال', en: 'Abdulrahman Mohamed Elsayed Abdel-Aal' },
    { ar: 'يوسف عبد الرحمن الشاذلي الطنطاوي', en: 'Youssef Abdelrahman Elshazly Eltantawy' },
    { ar: 'مصطفى كمال الدين حسين درويش', en: 'Mostafa Kamal Eldin Hussein Darwish' }
  ];

  var players = [];
  (function buildPlayers() {
    var sizes = [25, 24, 25, 25]; // 99 players total
    var pid = 0;
    teams.forEach(function (team, ti) {
      for (var i = 0; i < sizes[ti]; i++) {
        pid++;
        var fi = Math.floor(R() * AR_FIRST.length);
        var li = Math.floor(R() * AR_LAST.length);
        var nameAR = AR_FIRST[fi] + ' ' + AR_LAST[li];
        var nameEN = EN_FIRST[fi] + ' ' + EN_LAST[li];
        if (pid === 1 || pid === 37 || pid === 74) {
          var ln = LONG_NAMES[pid === 1 ? 0 : pid === 37 ? 1 : 2];
          nameAR = ln.ar; nameEN = ln.en;
        }
        var birthYear = 2014 - ti + (R() > .5 ? 0 : 1);
        var birth = birthYear + '-' + String(between(1, 12)).padStart(2, '0') + '-' + String(between(1, 28)).padStart(2, '0');
        players.push({
          id: 'p' + pid,
          nameAR: nameAR,
          nameEN: nameEN,
          teamId: team.id,
          jersey: pid === 1 ? 99 : ((i * 3 + ti) % 40),
          position: POSITIONS[(i + ti) % 5],
          birthDate: birth,
          guardianAR: (R() > .25 ? 'والد ' : 'والدة ') + nameAR.split(' ')[0],
          guardianNameAR: 'محمد ' + AR_LAST[li],
          guardianNameEN: 'Mohamed ' + EN_LAST[li],
          guardianPhone: '+20 100 000 ' + String(1000 + pid).slice(-4),
          channel: R() > .5 ? 'whatsapp' : 'call',
          status: pid % 17 === 0 ? 'pending' : (pid % 29 === 0 ? 'inactive' : 'active'),
          joinedAt: '2026-0' + between(6, 9) + '-' + String(between(1, 28)).padStart(2, '0'),
          attendancePct: pid === 1 ? 91.7 : Math.round(between(64, 100) * 10) / 10,
          evalAvg: Math.round((2.6 + R() * 2.3) * 10) / 10,
          coverage: R() > .35
        });
      }
    });
  })();

  function teamById(id) { return teams.filter(function (t) { return t.id === id; })[0]; }
  function coachById(id) { return coaches.filter(function (c) { return c.id === id; })[0]; }
  function playerById(id) { return players.filter(function (p) { return p.id === id; })[0]; }
  function teamName(team) { return PT.i18n.isAR() ? team.nameAR : team.nameEN; }
  function pName(p) { return PT.i18n.isAR() ? p.nameAR : p.nameEN; }
  function cName(c) { return c ? (PT.i18n.isAR() ? c.nameAR : c.nameEN) : '—'; }

  /* ------------------------- evaluations + attendance ---------------------- */
  var CRITERIA = [
    { key: 'shooting', ar: 'التصويب', en: 'Shooting', weight: 18 },
    { key: 'dribbling', ar: 'المحاورة', en: 'Dribbling', weight: 14 },
    { key: 'passing', ar: 'التمرير', en: 'Passing', weight: 12 },
    { key: 'defense', ar: 'الدفاع', en: 'Defense', weight: 16 },
    { key: 'rebounding', ar: 'المتابعة', en: 'Rebounding', weight: 10 },
    { key: 'fitness', ar: 'اللياقة', en: 'Fitness', weight: 10 },
    { key: 'decision', ar: 'اتخاذ القرار', en: 'Decision making', weight: 12 },
    { key: 'discipline', ar: 'الالتزام', en: 'Discipline', weight: 8 }
  ];

  // Six dated evaluations for p1, newest last (trend data).
  var EVAL_DATES = ['2026-07-12', '2026-08-09', '2026-09-13', '2026-10-11', '2026-11-15', '2026-12-14'];
  var evaluations = {};
  (function buildEvaluations() {
    var base = [3, 2, 3, 3, 2, 4, 3, 4];
    EVAL_DATES.forEach(function (d, i) {
      var scores = {};
      CRITERIA.forEach(function (c, ci) {
        scores[c.key] = Math.max(1, Math.min(5, base[ci] + (i > 2 ? 1 : 0) + (R() > .6 ? 1 : 0) - (R() > .8 ? 1 : 0)));
      });
      evaluations['p1'] = evaluations['p1'] || [];
      evaluations['p1'].push({ id: 'e' + (i + 1), playerId: 'p1', date: d, coachId: 'c2', scores: scores, note: '' });
    });
    // Everyone else: 0-2 evaluations, some with no evaluation this month (coverage story)
    players.forEach(function (p) {
      if (p.id === 'p1') return;
      var n = p.coverage ? between(1, 3) : 0;
      evaluations[p.id] = [];
      for (var i = 0; i < n; i++) {
        var scores = {};
        CRITERIA.forEach(function (c) { scores[c.key] = between(2, 5); });
        evaluations[p.id].push({ id: 'e-' + p.id + '-' + i, playerId: p.id, date: EVAL_DATES[between(0, 5)], coachId: pick(['c1','c2','c3']), scores: scores, note: '' });
      }
      evaluations[p.id].sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    });
  })();

  function evalScore(e) {
    var total = 0, wsum = 0;
    CRITERIA.forEach(function (c) { var v = e.scores[c.key]; if (v != null) { total += v * c.weight; wsum += c.weight; } });
    return wsum ? Math.round((total / wsum) * 100) / 100 : null;
  }
  function coveragePct(pid) {
    var n = (evaluations[pid] || []).filter(function (e) { return e.date >= '2026-12-01'; }).length;
    return n ? 100 : 0;
  }

  // Attendance: 8 weekly team sessions in the past, aggregated per player.
  var ATT_STATUS = ['present','present','present','late','present','absent','excused','present'];

  // Today's session for U14 (t2) with a full roster, editable in the demo.
  var session = {
    id: 's-2026-12-20-t2',
    teamId: 't2',
    date: PT.TODAY,
    start: '18:00',
    end: '19:30',
    courtId: 'k1',
    coachId: 'c2',
    titleAR: 'حصة مهارات وتصويب',
    titleEN: 'Skills & shooting session'
  };
  var sessionMarks = {};
  (function buildSession() {
    var roster = players.filter(function (p) { return p.teamId === 't2' && p.status !== 'inactive'; }).slice(0, 12);
    roster.forEach(function (p, i) {
      sessionMarks[p.id] = i < 9 ? 'present' : (i === 9 ? 'late' : (i === 10 ? 'excused' : 'absent'));
    });
  })();
  var sessionEdits = [
    { by: 'c2', at: '18:42', playerId: 'p26', from: 'absent', to: 'present' }
  ];

  /* -------------------------------- trainings ------------------------------ */
  var PLAN_TEMPLATE = [
    { key: 'warmup', ar: 'إحماء', en: 'Warm-up', minutes: 10 },
    { key: 'ball', ar: 'تحكم بالكرة', en: 'Ball handling', minutes: 15 },
    { key: 'pass', ar: 'تمرير', en: 'Passing', minutes: 10 },
    { key: 'feet', ar: 'مهارات القدمين', en: 'Footwork', minutes: 10 },
    { key: 'shoot', ar: 'تصويب', en: 'Shooting', minutes: 20 },
    { key: 'ssg', ar: 'تنافس مصغر', en: 'Small-sided game', minutes: 20 },
    { key: 'stretch', ar: 'إطالة', en: 'Cool-down', minutes: 5 }
  ];

  var trainings = [
    { id: 'tr1', teamId: 't2', date: PT.TODAY, start: '18:00', end: '19:30', courtId: 'k1', coachId: 'c2', titleAR: 'مهارات وتصويب', titleEN: 'Skills & shooting', plan: PLAN_TEMPLATE, status: 'today' },
    { id: 'tr2', teamId: 't1', date: PT.TODAY, start: '16:30', end: '17:45', courtId: 'k2', coachId: 'c3', titleAR: 'أساسيات المحاورة', titleEN: 'Dribbling basics', plan: PLAN_TEMPLATE, status: 'done' },
    { id: 'tr3', teamId: 't3', date: PT.TODAY, start: '19:30', end: '21:00', courtId: 'k1', coachId: 'c1', titleAR: 'تحضير المباراة', titleEN: 'Match preparation', plan: PLAN_TEMPLATE, status: 'today' },
    { id: 'tr4', teamId: 't4', date: '2026-12-21', start: '20:00', end: '21:30', courtId: 'k2', coachId: 'c2', titleAR: 'دفاع جماعي', titleEN: 'Team defense', plan: PLAN_TEMPLATE, status: 'upcoming' },
    { id: 'tr5', teamId: 't2', date: '2026-12-22', start: '18:00', end: '19:30', courtId: 'k1', coachId: 'c2', titleAR: 'تصويب من الحركة', titleEN: 'Shooting off the move', plan: PLAN_TEMPLATE, status: 'upcoming' },
    { id: 'tr6', teamId: 't1', date: '2026-12-23', start: '16:30', end: '17:45', courtId: 'k2', coachId: 'c3', titleAR: 'تمرير وحركة', titleEN: 'Passing & movement', plan: PLAN_TEMPLATE, status: 'upcoming' },
    { id: 'tr7', teamId: 't3', date: '2026-12-24', start: '19:30', end: '21:00', courtId: 'k1', coachId: 'c1', titleAR: 'مباراة تجريبية', titleEN: 'Scrimmage', plan: PLAN_TEMPLATE, status: 'upcoming' }
  ];

  var conflicts = [
    { id: 'cf1', kind: 'court', date: '2026-12-24', start: '19:30', end: '21:00', courtId: 'k1', aTeam: 't3', bTeam: 't4', aCoach: 'c1', bCoach: 'c2',
      noteAR: 'ملعب A محجوز في نفس الوقت لحصتين', noteEN: 'Court A is booked for two sessions at the same time' }
  ];

  /* --------------------------------- matches ------------------------------- */
  var matchLines = [
    { minutes: 30, fgm: 7, fga: 14, tpm: 2, tpa: 5, ftm: 3, fta: 4, oreb: 1, dreb: 4, ast: 6, stl: 2, blk: 0, to: 3, pf: 2 },
    { minutes: 27, fgm: 5, fga: 11, tpm: 1, tpa: 4, ftm: 4, fta: 6, oreb: 2, dreb: 5, ast: 3, stl: 1, blk: 1, to: 2, pf: 3 },
    { minutes: 24, fgm: 6, fga: 10, tpm: 0, tpa: 2, ftm: 2, fta: 2, oreb: 3, dreb: 6, ast: 1, stl: 0, blk: 2, to: 1, pf: 4 },
    { minutes: 22, fgm: 4, fga: 9, tpm: 1, tpa: 3, ftm: 2, fta: 3, oreb: 0, dreb: 3, ast: 4, stl: 3, blk: 0, to: 2, pf: 1 },
    { minutes: 20, fgm: 3, fga: 8, tpm: 2, tpa: 5, ftm: 1, fta: 2, oreb: 1, dreb: 2, ast: 2, stl: 1, blk: 0, to: 1, pf: 2 },
    { minutes: 18, fgm: 3, fga: 6, tpm: 0, tpa: 1, ftm: 2, fta: 2, oreb: 2, dreb: 4, ast: 1, stl: 0, blk: 1, to: 0, pf: 3 },
    { minutes: 16, fgm: 2, fga: 5, tpm: 1, tpa: 2, ftm: 2, fta: 2, oreb: 0, dreb: 2, ast: 3, stl: 1, blk: 0, to: 1, pf: 1 },
    { minutes: 14, fgm: 2, fga: 6, tpm: 0, tpa: 2, ftm: 1, fta: 2, oreb: 1, dreb: 1, ast: 0, stl: 0, blk: 0, to: 2, pf: 2 },
    { minutes: 12, fgm: 1, fga: 4, tpm: 0, tpa: 1, ftm: 2, fta: 2, oreb: 2, dreb: 2, ast: 1, stl: 1, blk: 0, to: 1, pf: 0 },
    { minutes: 9, fgm: 1, fga: 3, tpm: 0, tpa: 1, ftm: 0, fta: 0, oreb: 0, dreb: 1, ast: 0, stl: 0, blk: 0, to: 0, pf: 1 },
    { minutes: 6, fgm: 0, fga: 2, tpm: 0, tpa: 1, ftm: 0, fta: 0, oreb: 1, dreb: 0, ast: 0, stl: 0, blk: 0, to: 1, pf: 0 },
    { minutes: 4, fgm: 0, fga: 1, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 1, ast: 1, stl: 0, blk: 0, to: 0, pf: 1 }
  ];

  var matches = [
    { id: 'm1', teamId: 't2', date: '2026-12-19', start: '18:00', opponentAR: 'أكاديمية الشمس', opponentEN: 'Sun Academy', venueAR: 'صالة الاتحاد — التجمع', venueEN: 'Union Hall — Fifth Settlement', categoryAR: 'دوري الناشئين', categoryEN: 'Junior League', status: 'final', ourScore: 78, theirScore: 74, quarters: [{ us: 18, them: 16 }, { us: 21, them: 19 }, { us: 19, them: 20 }, { us: 20, them: 19 }], ot: 0 },
    { id: 'm2', teamId: 't1', date: '2026-12-17', start: '17:00', opponentAR: 'نادي المعادي', opponentEN: 'Maadi Club', venueAR: 'ملعب المعادي', venueEN: 'Maadi court', categoryAR: 'ودية', categoryEN: 'Friendly', status: 'final', ourScore: 41, theirScore: 45, quarters: [{ us: 12, them: 10 }, { us: 9, them: 13 }, { us: 10, them: 11 }, { us: 10, them: 11 }], ot: 0 },
    { id: 'm3', teamId: 't3', date: '2026-12-26', start: '19:00', opponentAR: 'أكاديمية النصر', opponentEN: 'Nasr Academy', venueAR: 'صالة الأكاديمية — ملعب A', venueEN: 'Academy hall — Court A', categoryAR: 'دوري الناشئين', categoryEN: 'Junior League', status: 'scheduled', ourScore: null, theirScore: null, quarters: [], ot: 0 },
    { id: 'm4', teamId: 't4', date: '2026-12-29', start: '20:30', opponentAR: 'فريق الزهور', opponentEN: 'Zohour Team', venueAR: 'صالة الزهور', venueEN: 'Zohour hall', categoryAR: 'كأس المنطقة', categoryEN: 'District Cup', status: 'scheduled', ourScore: null, theirScore: null, quarters: [], ot: 0 },
    { id: 'm5', teamId: 't2', date: '2026-12-11', start: '18:00', opponentAR: 'أكاديمية المستقبل', opponentEN: 'Future Academy', venueAR: 'صالة الأكاديمية — ملعب A', venueEN: 'Academy hall — Court A', categoryAR: 'ودية', categoryEN: 'Friendly', status: 'canceled', ourScore: null, theirScore: null, quarters: [], ot: 0 }
  ];

  function boxScore(matchId) {
    var m = matches.filter(function (x) { return x.id === matchId; })[0];
    if (!m) return null;
    var roster = players.filter(function (p) { return p.teamId === m.teamId; }).slice(0, 12);
    var rows = roster.map(function (p, i) {
      var l = matchLines[i];
      return {
        playerId: p.id, nameAR: p.nameAR, nameEN: p.nameEN, jersey: p.jersey, position: p.position,
        minutes: l.minutes, fgm: l.fgm, fga: l.fga, tpm: l.tpm, tpa: l.tpa, ftm: l.ftm, fta: l.fta,
        oreb: l.oreb, dreb: l.dreb, ast: l.ast, stl: l.stl, blk: l.blk, to: l.to, pf: l.pf
      };
    });
    // PTS = 2*FGM + 3PM + FTM  (FGM includes threes)
    var sum = rows.reduce(function (a, r) { return a + 2 * r.fgm + r.tpm + r.ftm; }, 0);
    var diff = m.ourScore - sum; // keep the team total identical to the official score
    if (diff) { rows[0].ftm += diff; rows[0].fta += diff; }
    var totals = { minutes: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, pts: 0 };
    rows.forEach(function (r) {
      ['minutes','fgm','fga','tpm','tpa','ftm','fta','oreb','dreb','ast','stl','blk','to','pf'].forEach(function (k) { totals[k] += r[k]; });
      totals.pts += 2 * r.fgm + r.tpm + r.ftm;
    });
    totals.reb = totals.oreb + totals.dreb;
    totals.fgp = totals.fga ? Math.round((totals.fgm / totals.fga) * 1000) / 10 : null;
    totals.tpp = totals.tpa ? Math.round((totals.tpm / totals.tpa) * 1000) / 10 : null;
    totals.ftp = totals.fta ? Math.round((totals.ftm / totals.fta) * 1000) / 10 : null;
    return { match: m, rows: rows, totals: totals };
  }

  /* --------------------------------- money -------------------------------- */
  var FEE = { t1: 75000, t2: 90000, t3: 100000, t4: 110000 }; // piasters per month
  var invoices = [];
  var payments = [];
  (function buildMoney() {
    var seq = 0, pseq = 0;
    players.forEach(function (p) {
      if (p.status === 'inactive') return;
      seq++;
      var amount = FEE[p.teamId];
      var inv = {
        id: 'inv' + seq, number: 'INV-2026-12-' + String(1000 + seq),
        playerId: p.id, month: '2026-12', amountPiasters: amount,
        issuedAt: '2026-12-01', dueAt: '2026-12-10', paidPiasters: 0
      };
      var pattern = R();
      if (pattern > .28) {
        var paid = pattern > .42 ? amount : Math.round(amount * (0.3 + R() * 0.5) / 1000) * 1000;
        inv.paidPiasters = paid;
        pseq++;
        payments.push({
          id: 'pay' + pseq, number: 'RCPT-' + String(5000 + pseq), invoiceId: inv.id, playerId: p.id,
          date: '2026-12-' + String(between(2, 19)).padStart(2, '0'), amountPiasters: paid,
          method: pick(['cash','cash','transfer','card']), reference: R > .5 ? 'TRX' + between(100000, 999999) : ''
        });
      }
      invoices.push(inv);
    });
    // older months for the parent portal history
    ['p1','p13','p14','p26'].forEach(function (pid) {
      var base = invoices.filter(function (i) { return i.playerId === pid && i.month === '2026-12'; })[0];
      if (!base) return;
      ['2026-10','2026-11'].forEach(function (m) {
        invoices.push({ id: base.id + '-' + m, number: 'INV-' + m + '-' + base.number.slice(-4), playerId: pid, month: m, amountPiasters: base.amountPiasters, issuedAt: m + '-01', dueAt: m + '-10', paidPiasters: base.amountPiasters });
      });
    });
  })();

  function invoiceStatus(inv) {
    if (inv.paidPiasters >= inv.amountPiasters) return 'paid';
    if (inv.paidPiasters > 0) return 'partial';
    return inv.dueAt < PT.TODAY ? 'overdue' : 'unpaid';
  }

  /* -------------------------------- reports -------------------------------- */
  var reports = [
    { id: 'r1', key: 'player', titleAR: 'تقرير لاعب', titleEN: 'Player report', descAR: 'حضور، تقييم، أهداف وتطور — PDF بالعربية', descEN: 'Attendance, evaluation, goals and progress — Arabic PDF', icon: 'user', format: 'PDF' },
    { id: 'r2', key: 'team', titleAR: 'تقرير فريق', titleEN: 'Team report', descAR: 'حضور الفريق ونتائج المباريات والتقييمات', descEN: 'Team attendance, match results and evaluations', icon: 'users', format: 'PDF' },
    { id: 'r3', key: 'attendance', titleAR: 'سجل الحضور', titleEN: 'Attendance log', descAR: 'كل الحصص في فترة محددة، لاعب لكل صف', descEN: 'Every session in a period, one row per player', icon: 'check', format: 'CSV' },
    { id: 'r4', key: 'progress', titleAR: 'تقرير التطور', titleEN: 'Progress report', descAR: 'اتجاه درجات اللاعبين عبر الزمن مع نسبة التغطية', descEN: 'Score trends over time with coverage', icon: 'chart', format: 'PDF' },
    { id: 'r5', key: 'matches', titleAR: 'إحصاءات المباريات', titleEN: 'Match statistics', descAR: 'صندوق إحصاء لكل مباراة وكل لاعب', descEN: 'Box score per match and per player', icon: 'trophy', format: 'CSV' },
    { id: 'r6', key: 'finance', titleAR: 'تقرير مالي', titleEN: 'Financial report', descAR: 'إيراد مقابل مصروف، فواتير ومدفوعات', descEN: 'Revenue vs expense, invoices and payments', icon: 'wallet', format: 'PDF' }
  ];

  /* -------------------------------- settings ------------------------------- */
  var settings = {
    academy: academy,
    branches: [
      { id: 'b1', nameAR: 'الفرع الرئيسي — التجمع الخامس', nameEN: 'Main branch — Fifth Settlement', teams: 3, courts: 2, addressAR: 'التجمع الخامس، القاهرة الجديدة', addressEN: 'Fifth Settlement, New Cairo' },
      { id: 'b2', nameAR: 'فرع الشيخ زايد', nameEN: 'Sheikh Zayed branch', teams: 1, courts: 1, addressAR: 'الشيخ زايد، الجيزة', addressEN: 'Sheikh Zayed, Giza' }
    ],
    coaches: coaches,
    courts: courts,
    permissions: [
      { moduleAR: 'الفرق واللاعبون', moduleEN: 'Teams & players', owner: 'full', coach: 'own', accountant: 'read', parent: 'none' },
      { moduleAR: 'الحضور', moduleEN: 'Attendance', owner: 'full', coach: 'own', accountant: 'none', parent: 'read' },
      { moduleAR: 'التقييم', moduleEN: 'Evaluations', owner: 'full', coach: 'own', accountant: 'none', parent: 'read' },
      { moduleAR: 'التدريب', moduleEN: 'Training', owner: 'full', coach: 'own', accountant: 'none', parent: 'read' },
      { moduleAR: 'المباريات', moduleEN: 'Matches', owner: 'full', coach: 'own', accountant: 'none', parent: 'read' },
      { moduleAR: 'الفواتير والمدفوعات', moduleEN: 'Invoices & payments', owner: 'full', coach: 'none', accountant: 'full', parent: 'own' },
      { moduleAR: 'التقارير', moduleEN: 'Reports', owner: 'full', coach: 'limited', accountant: 'financial', parent: 'own' },
      { moduleAR: 'الإعدادات والاشتراك', moduleEN: 'Settings & subscription', owner: 'full', coach: 'none', accountant: 'none', parent: 'none' }
    ],
    audit: [
      { at: '2026-12-20 18:42', by: 'c2', actionAR: 'عدّل حضور لاعب من غائب إلى حاضر', actionEN: 'Changed a player from absent to present', entity: 'p26' },
      { at: '2026-12-20 16:30', by: 'c3', actionAR: 'سجّل حضور حصة U12', actionEN: 'Recorded U12 attendance', entity: 's-2026-12-20-t1' },
      { at: '2026-12-19 22:10', by: 'c1', actionAR: 'اعتمد نتيجة مباراة U14 ضد أكاديمية الشمس', actionEN: 'Confirmed the U14 result vs Sun Academy', entity: 'm1' },
      { at: '2026-12-18 11:05', by: 'c4', actionAR: 'سجّل دفعة 900 ج.م نقدًا', actionEN: 'Recorded a EGP 900 cash payment', entity: 'pay1' },
      { at: '2026-12-17 09:00', by: 'system', actionAR: 'نسخة احتياطية مجدولة — تم اختبار الاستعادة', actionEN: 'Scheduled backup — restore tested', entity: 'backup' }
    ],
    backup: { lastAt: '2026-12-20 03:00', sizeMB: 4.2, restoreTestedAt: '2026-12-14', scheduleAR: 'يوميًا 3:00 ص', scheduleEN: 'Daily 03:00' }
  };

  /* --------------------------------- parent -------------------------------- */
  var parentChildId = 'p1';

  /* ================================ PT.api ================================ */
  function ok(v) { return Promise.resolve(v); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function minutesBetween(a, b) {
    var p1 = a.split(':'), p2 = b.split(':');
    return (parseInt(p2[0], 10) * 60 + parseInt(p2[1], 10)) - (parseInt(p1[0], 10) * 60 + parseInt(p1[1], 10));
  }

  PT.api = {
    /** GET /me */
    session: function () {
      return ok({
        user: { id: 'c1', nameAR: coaches[0].nameAR, nameEN: coaches[0].nameEN, role: PT.state.role || 'owner' },
        academy: academy
      });
    },

    /** GET /dashboard */
    dashboard: function () {
      var today = trainings.filter(function (t) { return t.date === PT.TODAY; });
      var upcoming = matches.filter(function (m) { return m.status === 'scheduled'; });
      var monthInv = invoices.filter(function (i) { return i.month === '2026-12'; });
      var overdue = monthInv.filter(function (i) { return invoiceStatus(i) !== 'paid'; });
      var overduePiasters = overdue.reduce(function (a, i) { return a + (i.amountPiasters - i.paidPiasters); }, 0);
      var collected = monthInv.reduce(function (a, i) { return a + i.paidPiasters; }, 0);
      var billed = monthInv.reduce(function (a, i) { return a + i.amountPiasters; }, 0);
      var evaluated = players.filter(function (p) { return coveragePct(p.id) > 0; }).length;
      var avgAtt = Math.round(players.reduce(function (a, p) { return a + p.attendancePct; }, 0) / players.length * 10) / 10;
      return ok({
        counts: { teams: teams.length, players: players.length, coaches: coaches.length },
        attendancePct: avgAtt,
        sessionsToday: today.map(function (t) {
          var team = teamById(t.teamId), court = courts.filter(function (c) { return c.id === t.courtId; })[0], coach = coachById(t.coachId);
          return { id: t.id, teamId: t.teamId, teamAR: team.nameAR, teamEN: team.nameEN, start: t.start, end: t.end,
            courtAR: court.nameAR, courtEN: court.nameEN, coachAR: coach.nameAR, coachEN: coach.nameEN,
            titleAR: t.titleAR, titleEN: t.titleEN, status: t.status };
        }),
        upcomingMatches: upcoming.map(function (m) {
          var team = teamById(m.teamId);
          return { id: m.id, date: m.date, start: m.start, opponentAR: m.opponentAR, opponentEN: m.opponentEN,
            teamAR: team.nameAR, teamEN: team.nameEN, venueAR: m.venueAR, venueEN: m.venueEN };
        }),
        money: { billedPiasters: billed, collectedPiasters: collected, overduePiasters: overduePiasters, overdueCount: overdue.length },
        evaluation: { evaluated: evaluated, total: players.length },
        attendanceTrend: [
          { labelAR: '1 نوف', labelEN: '1 Nov', value: 82 }, { labelAR: '8 نوف', labelEN: '8 Nov', value: 86 },
          { labelAR: '15 نوف', labelEN: '15 Nov', value: 79 }, { labelAR: '22 نوف', labelEN: '22 Nov', value: 88 },
          { labelAR: '29 نوف', labelEN: '29 Nov', value: 91 }, { labelAR: '6 ديس', labelEN: '6 Dec', value: 84 },
          { labelAR: '13 ديس', labelEN: '13 Dec', value: 89 }, { labelAR: '20 ديس', labelEN: '20 Dec', value: 87 }
        ],
        plan: { plan: academy.plan, label: 'Academy Pro', pricePiasters: academy.pricePiasters, renewsOn: academy.renewsOn }
      });
    },

    /** GET /teams */
    teams: function () {
      return ok(teams.map(function (t) {
        var roster = players.filter(function (p) { return p.teamId === t.id && p.status !== 'inactive'; });
        var avg = roster.length ? Math.round(roster.reduce(function (a, p) { return a + p.attendancePct; }, 0) / roster.length * 10) / 10 : null;
        var played = matches.filter(function (m) { return m.teamId === t.id && m.status === 'final'; });
        var w = played.filter(function (m) { return m.ourScore > m.theirScore; }).length;
        var l = played.filter(function (m) { return m.ourScore < m.theirScore; }).length;
        var next = trainings.filter(function (x) { return x.teamId === t.id && x.date >= PT.TODAY; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
        return {
          id: t.id, nameAR: t.nameAR, nameEN: t.nameEN, ageGroup: t.ageGroup,
          coachAR: coachById(t.coachId).nameAR, coachEN: coachById(t.coachId).nameEN,
          players: roster.length, attendancePct: avg, record: { w: w, l: l, d: played.length - w - l },
          nextDate: next ? next.date : null, nextStart: next ? next.start : null,
          nextAR: next ? next.titleAR : null, nextEN: next ? next.titleEN : null, branch: t.branch
        };
      }));
    },

    /** GET /players?team=&position=&status=&q=&page= */
    players: function (q) {
      q = q || {};
      var list = players.slice();
      if (q.teamId) list = list.filter(function (p) { return p.teamId === q.teamId; });
      if (q.position) list = list.filter(function (p) { return p.position === q.position; });
      if (q.status) list = list.filter(function (p) { return p.status === q.status; });
      if (q.search) {
        var s = q.search.toLowerCase();
        list = list.filter(function (p) { return (p.nameAR + ' ' + p.nameEN).toLowerCase().indexOf(s) >= 0; });
      }
      var total = list.length;
      var pageSize = q.pageSize || 25;
      var page = q.page || 1;
      var items = list.slice((page - 1) * pageSize, page * pageSize).map(function (p) {
        return {
          id: p.id, nameAR: p.nameAR, nameEN: p.nameEN, jersey: p.jersey, position: p.position,
          teamId: p.teamId, teamAR: teamById(p.teamId).nameAR, teamEN: teamById(p.teamId).nameEN,
          age: PT.fmt.age(p.birthDate), attendancePct: p.attendancePct, status: p.status,
          guardianAR: p.guardianNameAR, guardianEN: p.guardianNameEN, guardianPhone: p.guardianPhone
        };
      });
      return ok({ items: items, total: total, page: page, pageSize: pageSize });
    },

    /** GET /players/:id */
    player: function (id) {
      var p = playerById(id);
      if (!p) return Promise.reject({ code: 'not_found', message: 'Player not found' });
      var evs = (evaluations[id] || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var latest = evs[evs.length - 1];
      var team = teamById(p.teamId);
      return ok({
        player: {
          id: p.id, nameAR: p.nameAR, nameEN: p.nameEN, jersey: p.jersey, position: p.position,
          birthDate: p.birthDate, age: PT.fmt.age(p.birthDate), status: p.status,
          teamId: p.teamId, teamAR: team.nameAR, teamEN: team.nameEN,
          coachAR: coachById(team.coachId).nameAR, coachEN: coachById(team.coachId).nameEN,
          joinedAt: p.joinedAt, attendancePct: p.attendancePct,
          guardianAR: p.guardianNameAR, guardianEN: p.guardianNameEN, guardianPhone: p.guardianPhone, channel: p.channel
        },
        attendance: {
          pct: p.attendancePct,
          present: 44, late: 3, absent: 4, excused: 2, recorded: 53, missing: 2,
          recent: [
            { date: '2026-12-18', status: 'present' }, { date: '2026-12-16', status: 'late' },
            { date: '2026-12-14', status: 'present' }, { date: '2026-12-11', status: 'excused' },
            { date: '2026-12-09', status: 'present' }, { date: '2026-12-07', status: 'absent' }
          ]
        },
        evaluation: {
          criteria: CRITERIA,
          latest: latest ? { date: latest.date, coachAR: coachById(latest.coachId).nameAR, coachEN: coachById(latest.coachId).nameEN, scores: latest.scores, score: evalScore(latest), noteAR: 'تحسن واضح في التصويب من الحركة. محتاج شغل على القرار تحت الضغط.', noteEN: 'Clear progress shooting off the move. Decision making under pressure still needs work.' } : null,
          trend: evs.map(function (e) { return { date: e.date, score: evalScore(e) }; }),
          coverage: evs.length ? 100 : 0
        },
        goals: [
          { ar: 'تحسين نسبة الرمية الحرة إلى 70%', en: 'Raise free-throw rate to 70%', progress: 62 },
          { ar: 'تمارين محاورة باليد الضعيفة 3 مرات أسبوعيًا', en: 'Weak-hand dribbling 3x a week', progress: 40 },
          { ar: 'المشاركة في 90% من الحصص', en: 'Attend 90% of sessions', progress: 92 }
        ],
        teamHistory: [
          { teamAR: 'تحت 14 سنة', teamEN: 'U14', from: '2026-06-01', to: null },
          { teamAR: 'تحت 12 سنة', teamEN: 'U12', from: '2025-09-01', to: '2026-05-31' }
        ],
        invoices: invoices.filter(function (i) { return i.playerId === p.id; }).map(function (i) {
          return { id: i.id, number: i.number, month: i.month, amountPiasters: i.amountPiasters, paidPiasters: i.paidPiasters, status: invoiceStatus(i) };
        })
      });
    },

    /** GET /attendance/sessions/:id */
    attendanceSession: function (q) {
      q = q || {};
      var teamId = q.teamId || session.teamId;
      var roster = players.filter(function (p) { return p.teamId === teamId && p.status !== 'inactive'; }).slice(0, 12);
      var rows = roster.map(function (p) {
        return { playerId: p.id, nameAR: p.nameAR, nameEN: p.nameEN, jersey: p.jersey, position: p.position, status: sessionMarks[p.id] || null };
      });
      var s = { present: 0, late: 0, excused: 0, absent: 0, unmarked: 0 };
      rows.forEach(function (r) { if (!r.status) s.unmarked++; else s[r.status]++; });
      var recorded = rows.length - s.unmarked;
      var team = teamById(teamId);
      return ok({
        session: { id: session.id, teamId: teamId, teamAR: team.nameAR, teamEN: team.nameEN, date: session.date,
          start: session.start, end: session.end, courtAR: courts[0].nameAR, courtEN: courts[0].nameEN,
          coachAR: coachById(session.coachId).nameAR, coachEN: coachById(session.coachId).nameEN,
          titleAR: session.titleAR, titleEN: session.titleEN },
        rows: rows,
        summary: { present: s.present, late: s.late, excused: s.excused, absent: s.absent, unmarked: s.unmarked, recorded: recorded, total: rows.length,
          pct: recorded ? Math.round(((s.present + s.late) / recorded) * 1000) / 10 : null },
        edits: sessionEdits.map(function (e) {
          return { byAR: coachById(e.by).nameAR, byEN: coachById(e.by).nameEN, at: e.at,
            playerAR: playerById(e.playerId).nameAR, playerEN: playerById(e.playerId).nameEN, from: e.from, to: e.to };
        })
      });
    },

    /** POST /attendance {sessionId, playerId, status} */
    saveAttendance: function (m) {
      if (!m || !m.playerId) return Promise.reject({ code: 'invalid', message: 'playerId required' });
      sessionMarks[m.playerId] = m.status;
      return ok({ ok: true });
    },

    /** GET /evaluations?team= */
    evaluations: function (q) {
      q = q || {};
      var teamId = q.teamId || 't2';
      var roster = players.filter(function (p) { return p.teamId === teamId && p.status !== 'inactive'; }).slice(0, 12).map(function (p) {
        var evs = evaluations[p.id] || [];
        var last = evs[evs.length - 1];
        return { playerId: p.id, nameAR: p.nameAR, nameEN: p.nameEN, jersey: p.jersey, position: p.position,
          lastDate: last ? last.date : null, lastScore: last ? evalScore(last) : null,
          doneThisMonth: !!(last && last.date >= '2026-12-01') };
      });
      var done = roster.filter(function (r) { return r.doneThisMonth; }).length;
      return ok({
        criteria: CRITERIA, roster: roster,
        coverage: { done: done, total: roster.length, pct: Math.round((done / roster.length) * 100) },
        scale: [
          { v: 1, ar: 'ضعيف', en: 'Weak' }, { v: 2, ar: 'أساسي', en: 'Basic' }, { v: 3, ar: 'جيد', en: 'Good' },
          { v: 4, ar: 'قوي', en: 'Strong' }, { v: 5, ar: 'ممتاز', en: 'Excellent' }
        ]
      });
    },

    /** POST /evaluations */
    saveEvaluation: function () { return ok({ ok: true }); },

    /** GET /trainings */
    trainings: function () {
      return ok({
        week: trainings.filter(function (t) { return t.date >= PT.TODAY; })
          .sort(function (a, b) { return (a.date + a.start) < (b.date + b.start) ? -1 : 1; })
          .map(function (t) {
            var team = teamById(t.teamId), court = courts.filter(function (c) { return c.id === t.courtId; })[0], coach = coachById(t.coachId);
            return { id: t.id, date: t.date, start: t.start, end: t.end, status: t.status,
              teamAR: team.nameAR, teamEN: team.nameEN, coachAR: coach.nameAR, coachEN: coach.nameEN,
              courtAR: court.nameAR, courtEN: court.nameEN, titleAR: t.titleAR, titleEN: t.titleEN,
              minutes: minutesBetween(t.start, t.end) };
          }),
        templates: [
          { id: 'tp1', nameAR: 'حصة تصويب 90 دقيقة', nameEN: 'Shooting session, 90 min', minutes: 90 },
          { id: 'tp2', nameAR: 'حصة أساسيات 75 دقيقة', nameEN: 'Fundamentals, 75 min', minutes: 75 },
          { id: 'tp3', nameAR: 'حصة دفاع 90 دقيقة', nameEN: 'Defense session, 90 min', minutes: 90 }
        ],
        plan: { titleAR: 'مهارات وتصويب', titleEN: 'Skills & shooting', segments: PLAN_TEMPLATE,
          total: PLAN_TEMPLATE.reduce(function (a, s) { return a + s.minutes; }, 0) },
        conflicts: conflicts, courts: courts,
        coaches: coaches.filter(function (c) { return c.role !== 'accountant'; })
      });
    },

    saveTraining: function () { return ok({ ok: true }); },

    /** GET /matches */
    matches: function () {
      return ok(matches.map(function (m) {
        var team = teamById(m.teamId);
        return { id: m.id, date: m.date, start: m.start, status: m.status,
          teamAR: team.nameAR, teamEN: team.nameEN, opponentAR: m.opponentAR, opponentEN: m.opponentEN,
          venueAR: m.venueAR, venueEN: m.venueEN, categoryAR: m.categoryAR, categoryEN: m.categoryEN,
          ourScore: m.ourScore, theirScore: m.theirScore };
      }));
    },

    /** GET /matches/:id */
    match: function (id) {
      var b = boxScore(id);
      if (!b) return Promise.reject({ code: 'not_found', message: 'Match not found' });
      var m = b.match;
      return ok({
        match: { id: m.id, date: m.date, start: m.start, status: m.status, opponentAR: m.opponentAR, opponentEN: m.opponentEN,
          venueAR: m.venueAR, venueEN: m.venueEN, categoryAR: m.categoryAR, categoryEN: m.categoryEN,
          teamAR: teamById(m.teamId).nameAR, teamEN: teamById(m.teamId).nameEN,
          ourScore: m.ourScore, theirScore: m.theirScore, quarters: m.quarters, ot: m.ot },
        rows: b.rows, totals: b.totals
      });
    },

    /** GET /invoices?month= */
    invoices: function (q) {
      q = q || {};
      var month = q.month || '2026-12';
      var list = invoices.filter(function (i) { return i.month === month; });
      var billed = list.reduce(function (a, i) { return a + i.amountPiasters; }, 0);
      var paid = list.reduce(function (a, i) { return a + i.paidPiasters; }, 0);
      var rows = list.map(function (i) {
        var p = playerById(i.playerId);
        return { id: i.id, number: i.number, month: i.month, dueAt: i.dueAt,
          playerId: p.id, nameAR: p.nameAR, nameEN: p.nameEN, jersey: p.jersey,
          teamAR: teamById(p.teamId).nameAR, teamEN: teamById(p.teamId).nameEN,
          amountPiasters: i.amountPiasters, paidPiasters: i.paidPiasters,
          balancePiasters: i.amountPiasters - i.paidPiasters, status: invoiceStatus(i) };
      }).sort(function (a, b) { return b.balancePiasters - a.balancePiasters; });
      var statusCount = { paid: 0, partial: 0, overdue: 0, unpaid: 0 };
      rows.forEach(function (r) { statusCount[r.status]++; });
      var ledger = payments.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 12).map(function (pm) {
        var p = playerById(pm.playerId);
        return { id: pm.id, number: pm.number, date: pm.date, amountPiasters: pm.amountPiasters,
          method: pm.method, reference: pm.reference, nameAR: p.nameAR, nameEN: p.nameEN, invoiceId: pm.invoiceId };
      });
      return ok({
        month: month,
        summary: { billedPiasters: billed, collectedPiasters: paid, outstandingPiasters: billed - paid,
          count: list.length, statusCount: statusCount },
        rows: rows, total: rows.length, ledger: ledger
      });
    },

    /** POST /payments {invoiceId, amountPiasters, method, reference, date} */
    recordPayment: function (m) {
      if (!m || !m.invoiceId) return Promise.reject({ code: 'invalid', message: 'invoiceId required' });
      var inv = invoices.filter(function (i) { return i.id === m.invoiceId; })[0];
      if (!inv) return Promise.reject({ code: 'not_found', message: 'Invoice not found' });
      var amount = parseInt(m.amountPiasters, 10);
      if (!amount || amount <= 0) return Promise.reject({ code: 'invalid', message: 'Amount must be greater than zero' });
      if (amount > inv.amountPiasters - inv.paidPiasters) return Promise.reject({ code: 'over_payment', message: 'Amount exceeds the remaining balance' });
      inv.paidPiasters += amount;
      payments.push({ id: 'pay-new-' + payments.length, number: 'RCPT-' + (6000 + payments.length),
        invoiceId: inv.id, playerId: inv.playerId, date: PT.TODAY, amountPiasters: amount,
        method: m.method || 'cash', reference: m.reference || '' });
      return ok({ ok: true, paidPiasters: inv.paidPiasters, balancePiasters: inv.amountPiasters - inv.paidPiasters });
    },

    /** GET /reports */
    reports: function () {
      return ok({
        types: reports,
        lastRun: { r1: '2026-12-19', r2: '2026-12-18', r3: '2026-12-20', r4: '2026-12-14', r5: '2026-12-19', r6: '2026-12-15' },
        periods: [
          { key: 'month', ar: 'هذا الشهر', en: 'This month' },
          { key: 'q', ar: 'آخر 3 أشهر', en: 'Last 3 months' },
          { key: 'season', ar: 'الموسم 2026/27', en: 'Season 2026/27' },
          { key: 'custom', ar: 'فترة مخصصة', en: 'Custom range' }
        ],
        preview: {
          playerAR: 'عبد الرحمن محمد السيد عبد العال', playerEN: 'Abdulrahman Mohamed Elsayed Abdel-Aal',
          periodAR: '1 سبتمبر – 20 ديسمبر 2026', periodEN: '1 Sep – 20 Dec 2026',
          attendance: 91.7, evaluation: 3.6, sessions: 53, missingRecords: 2
        }
      });
    },

    /** GET /settings */
    settings: function () { return ok(clone(settings)); },

    /** GET /parent */
    parent: function () {
      var p = playerById(parentChildId);
      var team = teamById(p.teamId);
      var evs = (evaluations[p.id] || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var latest = evs[evs.length - 1];
      var myInvoices = invoices.filter(function (i) { return i.playerId === p.id; }).sort(function (a, b) { return a.month < b.month ? 1 : -1; });
      return ok({
        child: { id: p.id, nameAR: p.nameAR, nameEN: p.nameEN, jersey: p.jersey, position: p.position,
          age: PT.fmt.age(p.birthDate), teamAR: team.nameAR, teamEN: team.nameEN,
          coachAR: coachById(team.coachId).nameAR, coachEN: coachById(team.coachId).nameEN, attendancePct: p.attendancePct },
        nextSession: { date: '2026-12-22', start: '18:00', end: '19:30',
          titleAR: 'تصويب من الحركة', titleEN: 'Shooting off the move',
          courtAR: 'ملعب A — صالة رئيسية', courtEN: 'Court A — main hall' },
        evaluation: latest ? { date: latest.date, score: evalScore(latest), scores: latest.scores,
          noteAR: 'تحسن واضح في التصويب من الحركة. محتاج شغل على القرار تحت الضغط.',
          noteEN: 'Clear progress shooting off the move. Decision making under pressure still needs work.' } : null,
        criteria: CRITERIA,
        attendance: { present: 44, late: 3, absent: 4, excused: 2, pct: p.attendancePct },
        invoices: myInvoices.map(function (i) {
          return { id: i.id, number: i.number, month: i.month, amountPiasters: i.amountPiasters,
            paidPiasters: i.paidPiasters, balancePiasters: i.amountPiasters - i.paidPiasters, status: invoiceStatus(i) };
        }),
        consent: { notifications: true, photo: false, updatedAt: '2026-11-02' }
      });
    },

    setRole: function (role) { PT.state.role = role; return ok({ ok: true }); }
  };

  PT.api._lookups = { teamById: teamById, coachById: coachById, playerById: playerById, CRITERIA: CRITERIA };
})(window.PT = window.PT || {});
