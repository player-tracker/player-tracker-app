/* ==========================================================================
   FIXTURES — demo data in the shape of the real database (SCHEMA-AND-CONTRACTS.md)
   Used in exactly two places:
     1. the design-system page, which always shows sample data;
     2. the offline demo (no API base URL configured), through the mock backend
        below, so the screens stay reviewable without a server.
   Field names here are the contract's, not the UI's: ids are UUID strings,
   money is piasters, dates are YYYY-MM-DD, evaluations carry
   shooting..discipline + behaviour, box scores carry three_pm/three_pa.
   ========================================================================== */
(function (PT) {
  'use strict';

  function uuid(n) { return '00000000-0000-4000-8000-' + String(n).padStart(12, '0'); }
  function rng(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  var R = rng(20261220);
  function between(a, b) { return a + Math.floor(R() * (b - a + 1)); }
  function pick(a) { return a[Math.floor(R() * a.length)]; }

  var TODAY = '2026-12-20';

  var AR_FIRST = ['أحمد','محمود','عمر','يوسف','علي','حسن','كريم','طارق','سيف','زياد','مروان','أنس','بلال','خالد','رامي','شريف','عمرو','هشام','إياد','فؤاد','مصطفى','يحيى','آدم','مالك','نور'];
  var EN_FIRST = ['Ahmed','Mahmoud','Omar','Youssef','Ali','Hassan','Karim','Tarek','Seif','Ziad','Marwan','Anas','Bilal','Khaled','Ramy','Sherif','Amr','Hisham','Iyad','Fouad','Mostafa','Yehia','Adam','Malek','Nour'];
  var AR_LAST = ['عبد الرحمن','السيد','عبد العال','مصطفى','الشاذلي','النجار','الجندي','الفولي','شاكر','عبد العزيز','منصور','رفعت','درويش','القاضي','حجازي','سليم','عوض','بدوي','الطنطاوي','زكي'];
  var EN_LAST = ['Abdelrahman','Elsayed','Abdel-Aal','Mostafa','Elshazly','El-Naggar','Elgindy','Elfouly','Shaker','Abdelaziz','Mansour','Refaat','Darwish','Elkady','Hegazy','Selim','Awad','Badawy','Eltantawy','Zaki'];
  var POSITIONS = ['PG','SG','SF','PF','C'];

  /* ------------------------------- tables --------------------------------- */
  var academies = [{
    id: uuid(900), name: 'أكاديمية كابتن عاطف', name_en: 'Coach Atef Academy',
    plan: 'pro', status: 'active', data_region: 'eu-west-1', created_by: uuid(501),
    launch_offer_until: '2027-12-20'
  }];

  var plans = [
    { code: 'free', name_ar: 'مجاني', name_en: 'Free', price_piasters: 0, launch_price_piasters: 0, max_teams: 1, max_active_players: 25, max_users: 1,
      features: ['teams','players','attendance','evaluations','trainings','matches','reports'] },
    { code: 'pro', name_ar: 'Academy Pro', name_en: 'Academy Pro', price_piasters: 39900, launch_price_piasters: 27900, max_teams: null, max_active_players: null, max_users: null,
      features: ['teams','players','attendance','evaluations','trainings','matches','reports','courts','match_stats','invoices','payments','multi_user','cloud_sync','parent_portal','automated_backup'] }
  ];

  var members = [
    { id: uuid(501), user_id: uuid(501), email: 'atef@academy.test', role: 'owner', display_name: 'كابتن عاطف غريب', display_name_en: 'Coach Atef Ghareeb' },
    { id: uuid(502), user_id: uuid(502), email: 'karim@academy.test', role: 'coach', display_name: 'كابتن كريم سامي', display_name_en: 'Coach Karim Samy' },
    { id: uuid(503), user_id: uuid(503), email: 'noha@academy.test', role: 'coach', display_name: 'كابتن نهى مجدي', display_name_en: 'Coach Noha Magdy' },
    { id: uuid(504), user_id: uuid(504), email: 'hossam@academy.test', role: 'accountant', display_name: 'أستاذ حسام الدين', display_name_en: 'Hossam Eldin' },
    { id: uuid(505), user_id: uuid(505), email: 'parent@academy.test', role: 'parent', display_name: 'محمد السيد', display_name_en: 'Mohamed Elsayed' }
  ];

  var teams = [
    { id: uuid(1), name: 'تحت 12 سنة', name_en: 'U12', age_group: '2014–2015', legacy_id: null },
    { id: uuid(2), name: 'تحت 14 سنة', name_en: 'U14', age_group: '2012–2013', legacy_id: null },
    { id: uuid(3), name: 'تحت 16 سنة', name_en: 'U16', age_group: '2010–2011', legacy_id: null },
    { id: uuid(4), name: 'تحت 18 سنة', name_en: 'U18', age_group: '2008–2009', legacy_id: null }
  ];

  var team_coaches = [
    { team_id: uuid(1), user_id: uuid(503) }, { team_id: uuid(2), user_id: uuid(502) },
    { team_id: uuid(3), user_id: uuid(501) }, { team_id: uuid(4), user_id: uuid(502) }
  ];

  var courts = [
    { id: uuid(11), name: 'ملعب A — صالة رئيسية', name_en: 'Court A — main hall' },
    { id: uuid(12), name: 'ملعب B — صالة تدريب', name_en: 'Court B — training hall' },
    { id: uuid(13), name: 'ملعب خارجي', name_en: 'Outdoor court' }
  ];

  var LONG = [
    { ar: 'عبد الرحمن محمد السيد عبد العال', en: 'Abdulrahman Mohamed Elsayed Abdel-Aal' },
    { ar: 'يوسف عبد الرحمن الشاذلي الطنطاوي', en: 'Youssef Abdelrahman Elshazly Eltantawy' },
    { ar: 'مصطفى كمال الدين حسين درويش', en: 'Mostafa Kamal Eldin Hussein Darwish' }
  ];

  var players = [];
  (function () {
    var sizes = [25, 24, 25, 25], n = 0;
    teams.forEach(function (team, ti) {
      for (var i = 0; i < sizes[ti]; i++) {
        n++;
        var fi = Math.floor(R() * AR_FIRST.length), li = Math.floor(R() * AR_LAST.length);
        var name = AR_FIRST[fi] + ' ' + AR_LAST[li];
        var nameEn = EN_FIRST[fi] + ' ' + EN_LAST[li];
        if (n === 1 || n === 37 || n === 74) { var L = LONG[n === 1 ? 0 : n === 37 ? 1 : 2]; name = L.ar; nameEn = L.en; }
        var year = 2014 - ti + (R() > .5 ? 0 : 1);
        players.push({
          id: uuid(1000 + n), team_id: team.id,
          name: name, name_en: nameEn,
          birth_date: year + '-' + String(between(1, 12)).padStart(2, '0') + '-' + String(between(1, 28)).padStart(2, '0'),
          position: POSITIONS[(i + ti) % 5],
          jersey: n === 1 ? 99 : ((i * 3 + ti) % 40),
          guardian_name: 'محمد ' + AR_LAST[li], guardian_name_en: 'Mohamed ' + EN_LAST[li],
          guardian_phone: '+20 100 000 ' + String(1000 + n).slice(-4),
          active: !(n % 29 === 0),
          status: n % 17 === 0 ? 'pending' : (n % 29 === 0 ? 'inactive' : 'active'),
          joined_at: '2026-0' + between(6, 9) + '-' + String(between(1, 28)).padStart(2, '0')
        });
      }
    });
  })();

  var player_guardians = [{ player_id: uuid(1001), user_id: uuid(505) }];
  var guardian_consents = [
    { id: uuid(700), player_id: uuid(1001), scope: 'core', granted_at: '2026-11-02', revoked_at: null, policy_version: '1.0', evidence: 'signed form' },
    { id: uuid(701), player_id: uuid(1001), scope: 'media', granted_at: null, revoked_at: null, policy_version: '1.0', evidence: null }
  ];

  /* sessions: one row per training (the attendance unit) */
  var sessions = [
    { id: uuid(201), team_id: uuid(2), court_id: uuid(11), coach_id: uuid(502), date: TODAY, start_at: '18:00', end_at: '19:30', title: 'مهارات وتصويب', title_en: 'Skills & shooting', kind: 'training' },
    { id: uuid(202), team_id: uuid(1), court_id: uuid(12), coach_id: uuid(503), date: TODAY, start_at: '16:30', end_at: '17:45', title: 'أساسيات المحاورة', title_en: 'Dribbling basics', kind: 'training' },
    { id: uuid(203), team_id: uuid(3), court_id: uuid(11), coach_id: uuid(501), date: TODAY, start_at: '19:30', end_at: '21:00', title: 'تحضير المباراة', title_en: 'Match preparation', kind: 'training' },
    { id: uuid(204), team_id: uuid(4), court_id: uuid(12), coach_id: uuid(502), date: '2026-12-21', start_at: '20:00', end_at: '21:30', title: 'دفاع جماعي', title_en: 'Team defense', kind: 'training' },
    { id: uuid(205), team_id: uuid(2), court_id: uuid(11), coach_id: uuid(502), date: '2026-12-22', start_at: '18:00', end_at: '19:30', title: 'تصويب من الحركة', title_en: 'Shooting off the move', kind: 'training' },
    { id: uuid(206), team_id: uuid(1), court_id: uuid(12), coach_id: uuid(503), date: '2026-12-23', start_at: '16:30', end_at: '17:45', title: 'تمرير وحركة', title_en: 'Passing & movement', kind: 'training' },
    { id: uuid(207), team_id: uuid(3), court_id: uuid(11), coach_id: uuid(501), date: '2026-12-24', start_at: '19:30', end_at: '21:00', title: 'مباراة تجريبية', title_en: 'Scrimmage', kind: 'training' }
  ];

  var PLAN_PARTS = [
    ['إحماء', 'Warm-up', 10], ['تحكم بالكرة', 'Ball handling', 15], ['تمرير', 'Passing', 10],
    ['مهارات القدمين', 'Footwork', 10], ['تصويب', 'Shooting', 20], ['تنافس مصغر', 'Small-sided game', 20], ['إطالة', 'Cool-down', 5]
  ];
  var session_parts = [];
  (function () {
    var n = 0;
    sessions.forEach(function (s, si) {
      if (si > 2) return; // only the three sessions that have a plan built
      PLAN_PARTS.forEach(function (p, pi) {
        n++;
        session_parts.push({ id: uuid(3000 + n), session_id: s.id, name: p[0], name_en: p[1], minutes: p[2], position: pi });
      });
    });
  })();

  /* six past weekly sessions per team, so attendance rates are real numbers */
  (function () {
    var n = 0;
    var back = [7, 14, 21, 28, 35, 42];
    teams.forEach(function (t, ti) {
      back.forEach(function (days, w) {
        n++;
        var d = new Date(TODAY + 'T00:00:00'); d.setDate(d.getDate() - days);
        sessions.push({
          id: uuid(210 + ti * 10 + w), team_id: t.id, court_id: courts[ti % 3].id, coach_id: team_coaches[ti].user_id,
          date: d.toISOString().slice(0, 10), start_at: '18:00', end_at: '19:30',
          title: 'حصة أسبوعية', title_en: 'Weekly session', kind: 'training'
        });
      });
    });
  })();

  /* attendance: the U14 session today is fully marked; earlier sessions feed the rate */
  var attendance = [];
  (function () {
    var n = 0;
    var u14 = players.filter(function (p) { return p.team_id === uuid(2) && p.active; }).slice(0, 12);
    u14.forEach(function (p, i) {
      n++;
      attendance.push({ id: uuid(4000 + n), session_id: uuid(201), player_id: p.id, status: i < 9 ? 'present' : i === 9 ? 'late' : i === 10 ? 'excused' : 'absent' });
    });
    // 8 past weeks per team so attendance rates are real numbers
    var statuses = ['present','present','present','late','present','absent','excused','present'];
    sessions.forEach(function (s, si) {
      if (si === 0) return;
      players.filter(function (p) { return p.team_id === s.team_id && p.active; }).forEach(function (p, i) {
        n++;
        attendance.push({ id: uuid(4000 + n), session_id: s.id, player_id: p.id, status: statuses[(i + si) % statuses.length] });
      });
    });
  })();

  var EVAL_DATES = ['2026-07-12', '2026-08-09', '2026-09-13', '2026-10-11', '2026-11-15', '2026-12-14'];
  var evaluations = [];
  (function () {
    var n = 0;
    var base = { shooting: 3, dribbling: 2, passing: 3, defense: 3, rebounding: 2, fitness: 4, decision_making: 3, discipline: 4 };
    EVAL_DATES.forEach(function (d, i) {
      n++;
      var row = { id: uuid(5000 + n), player_id: uuid(1001), team_id: uuid(2), coach_id: uuid(502), date: d, behaviour: 4, note: '' };
      Object.keys(base).forEach(function (k) { row[k] = Math.max(1, Math.min(5, base[k] + (i > 2 ? 1 : 0) + (R() > .6 ? 1 : 0) - (R() > .85 ? 1 : 0))); });
      evaluations.push(row);
    });
    players.forEach(function (p, pi) {
      if (p.id === uuid(1001)) return;
      var k = pi % 3; // a third of the squad has no evaluation this month
      for (var i = 0; i < k; i++) {
        n++;
        var row = { id: uuid(5000 + n), player_id: p.id, team_id: p.team_id, coach_id: pick([uuid(501), uuid(502), uuid(503)]), date: EVAL_DATES[between(0, 5)], behaviour: between(3, 5), note: '' };
        Object.keys(base).forEach(function (key) { row[key] = between(2, 5); });
        evaluations.push(row);
      }
    });
  })();

  var games = [
    { id: uuid(301), team_id: uuid(2), date: '2026-12-19', start_at: '18:00', opponent: 'أكاديمية الشمس', opponent_en: 'Sun Academy', venue: 'صالة الاتحاد — التجمع', venue_en: 'Union Hall — Fifth Settlement', category: 'دوري الناشئين', category_en: 'Junior League', status: 'final', our_score: 78, their_score: 74, quarters: [{ us: 18, them: 16 }, { us: 21, them: 19 }, { us: 19, them: 20 }, { us: 20, them: 19 }], overtime: 0 },
    { id: uuid(302), team_id: uuid(1), date: '2026-12-17', start_at: '17:00', opponent: 'نادي المعادي', opponent_en: 'Maadi Club', venue: 'ملعب المعادي', venue_en: 'Maadi court', category: 'ودية', category_en: 'Friendly', status: 'final', our_score: 41, their_score: 45, quarters: [{ us: 12, them: 10 }, { us: 9, them: 13 }, { us: 10, them: 11 }, { us: 10, them: 11 }], overtime: 0 },
    { id: uuid(303), team_id: uuid(3), date: '2026-12-26', start_at: '19:00', opponent: 'أكاديمية النصر', opponent_en: 'Nasr Academy', venue: 'صالة الأكاديمية — ملعب A', venue_en: 'Academy hall — Court A', category: 'دوري الناشئين', category_en: 'Junior League', status: 'scheduled', our_score: null, their_score: null, quarters: [], overtime: 0 },
    { id: uuid(304), team_id: uuid(4), date: '2026-12-29', start_at: '20:30', opponent: 'فريق الزهور', opponent_en: 'Zohour Team', venue: 'صالة الزهور', venue_en: 'Zohour hall', category: 'كأس المنطقة', category_en: 'District Cup', status: 'scheduled', our_score: null, their_score: null, quarters: [], overtime: 0 },
    { id: uuid(305), team_id: uuid(2), date: '2026-12-11', start_at: '18:00', opponent: 'أكاديمية المستقبل', opponent_en: 'Future Academy', venue: 'صالة الأكاديمية — ملعب A', venue_en: 'Academy hall — Court A', category: 'ودية', category_en: 'Friendly', status: 'canceled', our_score: null, their_score: null, quarters: [], overtime: 0 }
  ];

  var game_stats = [];
  (function () {
    var lines = [
      [30,7,14,2,5,3,4,1,4,6,2,0,3,2], [27,5,11,1,4,4,6,2,5,3,1,1,2,3], [24,6,10,0,2,2,2,3,6,1,0,2,1,4],
      [22,4,9,1,3,2,3,0,3,4,3,0,2,1], [20,3,8,2,5,1,2,1,2,2,1,0,1,2], [18,3,6,0,1,2,2,2,4,1,0,1,0,3],
      [16,2,5,1,2,2,2,0,2,3,1,0,1,1], [14,2,6,0,2,1,2,1,1,0,0,0,2,2], [12,1,4,0,1,2,2,2,2,1,1,0,1,0],
      [9,1,3,0,1,0,0,0,1,0,0,0,0,1], [6,0,2,0,1,0,0,1,0,0,0,0,1,0], [4,0,1,0,0,0,0,0,1,1,0,0,0,1]
    ];
    var roster = players.filter(function (p) { return p.team_id === uuid(2); }).slice(0, 12);
    var sum = 0;
    roster.forEach(function (p, i) {
      var l = lines[i];
      sum += 2 * l[1] + l[3] + l[5];
      game_stats.push({
        id: uuid(6000 + i), game_id: uuid(301), player_id: p.id,
        minutes: l[0], fgm: l[1], fga: l[2], three_pm: l[3], three_pa: l[4], ftm: l[5], fta: l[6],
        off_reb: l[7], def_reb: l[8], assists: l[9], steals: l[10], blocks: l[11], turnovers: l[12], fouls: l[13]
      });
    });
    var diff = 78 - sum; // the team total must equal the official score
    if (diff) { game_stats[0].ftm += diff; game_stats[0].fta += diff; }
    // second final game, simpler lines
    players.filter(function (p) { return p.team_id === uuid(1); }).slice(0, 10).forEach(function (p, i) {
      game_stats.push({
        id: uuid(6100 + i), game_id: uuid(302), player_id: p.id,
        minutes: 24 - i, fgm: 3, fga: 8, three_pm: 0, three_pa: 2, ftm: 1, fta: 2,
        off_reb: 1, def_reb: 3, assists: 1, steals: 0, blocks: 0, turnovers: 1, fouls: 1
      });
    });
  })();

  var FEE = {};
  FEE[uuid(1)] = 75000; FEE[uuid(2)] = 90000; FEE[uuid(3)] = 100000; FEE[uuid(4)] = 110000;

  var invoices = [];
  var payments = [];
  var invoice_balances = [];
  (function () {
    var n = 0, pn = 0;
    players.forEach(function (p) {
      if (!p.active) return;
      n++;
      var inv = { id: uuid(7000 + n), number: 'INV-2026-12-' + String(1000 + n), player_id: p.id, month: '2026-12', amount_piasters: FEE[p.team_id], due_date: '2026-12-10', issued_at: '2026-12-01' };
      invoices.push(inv);
      var r = R(), paid = 0;
      if (r > .28) {
        paid = r > .42 ? inv.amount_piasters : Math.round(inv.amount_piasters * (0.3 + R() * 0.5) / 1000) * 1000;
        pn++;
        payments.push({ id: uuid(8000 + pn), number: 'RCPT-' + String(5000 + pn), invoice_id: inv.id, date: '2026-12-' + String(between(2, 19)).padStart(2, '0'), amount_piasters: paid, method: pick(['cash','cash','transfer','card']), reference: R() > .5 ? 'TRX' + between(100000, 999999) : '' });
      }
      invoice_balances.push({ invoice_id: inv.id, amount: inv.amount_piasters, paid: paid, balance: inv.amount_piasters - paid });
    });
    ['1001','1013','1014','1026'].forEach(function (pid) {
      var base = invoices.filter(function (i) { return i.player_id === uuid(parseInt(pid, 10)); })[0];
      if (!base) return;
      ['2026-10','2026-11'].forEach(function (m) {
        var id = uuid(7500 + parseInt(pid, 10) + (m === '2026-11' ? 1 : 0));
        invoices.push({ id: id, number: 'INV-' + m + '-' + base.number.slice(-4), player_id: base.player_id, month: m, amount_piasters: base.amount_piasters, due_date: m + '-10', issued_at: m + '-01' });
        invoice_balances.push({ invoice_id: id, amount: base.amount_piasters, paid: base.amount_piasters, balance: 0 });
      });
    });
  })();

  var audit_log = [
    { id: uuid(9001), user_id: uuid(502), action: 'attendance.update', entity: 'attendance', entity_id: uuid(4001), created_at: '2026-12-20T18:42:00+02:00' },
    { id: uuid(9002), user_id: uuid(503), action: 'attendance.bulk', entity: 'attendance', entity_id: uuid(202), created_at: '2026-12-20T16:30:00+02:00' },
    { id: uuid(9003), user_id: uuid(501), action: 'match.finalize', entity: 'games', entity_id: uuid(301), created_at: '2026-12-19T22:10:00+02:00' },
    { id: uuid(9004), user_id: uuid(504), action: 'payment.create', entity: 'payments', entity_id: uuid(8001), created_at: '2026-12-18T11:05:00+02:00' },
    { id: uuid(9005), user_id: null, action: 'backup.scheduled', entity: 'academy', entity_id: uuid(900), created_at: '2026-12-17T09:00:00+02:00' }
  ];

  var trend = [
    { label_ar: '1 نوف', label_en: '1 Nov', value: 82 }, { label_ar: '8 نوف', label_en: '8 Nov', value: 86 },
    { label_ar: '15 نوف', label_en: '15 Nov', value: 79 }, { label_ar: '22 نوف', label_en: '22 Nov', value: 88 },
    { label_ar: '29 نوف', label_en: '29 Nov', value: 91 }, { label_ar: '6 ديس', label_en: '6 Dec', value: 84 },
    { label_ar: '13 ديس', label_en: '13 Dec', value: 89 }, { label_ar: '20 ديس', label_en: '20 Dec', value: 87 }
  ];

  PT.fixtures = {
    trend: trend,
    today: TODAY,
    academy: academies[0], academies: academies, plans: plans, members: members, teams: teams,
    team_coaches: team_coaches, courts: courts, players: players, player_guardians: player_guardians,
    guardian_consents: guardian_consents, sessions: sessions, session_parts: session_parts,
    attendance: attendance, evaluations: evaluations, games: games, game_stats: game_stats,
    invoices: invoices, payments: payments, invoice_balances: invoice_balances, audit_log: audit_log,
    uuid: uuid
  };
})(window.PT = window.PT || {});
