/* Evaluations — 1..5 on eight basketball criteria, weights, coverage.
   Guardrails from the spec: no cross-age comparison, no public ranking,
   and a missing evaluation is never a zero. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  var sel = { teamId: null, playerId: null, scores: { shooting: 4, dribbling: 3, passing: 3, defense: 4, rebounding: 2, fitness: 4, decision: 3, discipline: 5 }, note: '' };

  function weightedScore(criteria, scores) {
    var total = 0, w = 0;
    criteria.forEach(function (c) { if (scores[c.key] != null) { total += scores[c.key] * c.weight; w += c.weight; } });
    return w ? total / w : null;
  }
  function scaleLabel(scale, v) {
    var s = scale.filter(function (x) { return x.v === v; })[0];
    return s ? (F.isAR() ? s.ar : s.en) : '';
  }

  PT.screens.evaluations = {
    render: async function () {
      var teams = await PT.api.teams();
      if (!sel.teamId) sel.teamId = teams[0].id;
      var d = await PT.api.evaluations({ teamId: sel.teamId });
      var chosen = d.roster.filter(function (r) { return r.playerId === sel.playerId; })[0] || d.roster[0];
      if (chosen) sel.playerId = chosen.playerId;
      var score = weightedScore(d.criteria, sel.scores);

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('التقييم', 'Evaluations')) + '</h1>' +
        '<p>' + U.esc(T('ثمانية معايير من 1 إلى 5 · كل تقييم مرتبط بمدرب وتاريخ', 'Eight criteria from 1 to 5 · every evaluation carries a coach and a date')) + '</p></div>' +
        '<div class="pt-pagehead__actions"><label class="pt-field" style="min-width:150px"><select class="pt-select" data-change="team">' +
          teams.map(function (t) { return '<option value="' + t.id + '"' + (sel.teamId === t.id ? ' selected' : '') + '>' + U.esc(F.isAR() ? t.nameAR : t.nameEN) + '</option>'; }).join('') +
        '</select></label></div></div>';

      var coverage = '<section class="pt-card"><div class="pt-row" style="gap:var(--pt-s3);flex-wrap:wrap">' +
        '<div style="flex:1 1 180px;min-width:0">' +
          '<div class="pt-row" style="justify-content:space-between"><span class="pt-small pt-muted">' + U.esc(T('تغطية التقييم هذا الشهر', 'Coverage this month')) + '</span>' +
          '<b class="pt-num pt-small">' + U.ratio(F.int(d.coverage.done), F.int(d.coverage.total)) + '</b></div>' +
          '<div style="margin-top:6px">' + U.bar(d.coverage.pct, d.coverage.pct >= 80 ? 'ok' : d.coverage.pct >= 50 ? 'warn' : 'bad', true) + '</div>' +
        '</div>' +
        '<div style="text-align:center"><b class="pt-num" style="font-size:var(--pt-fs-2xl);line-height:1">' + F.pct(d.coverage.pct) + '</b>' +
        '<div class="pt-xs pt-muted">' + U.esc(T('مكتمل', 'complete')) + '</div></div>' +
      '</div></section>';

      var roster = '<section class="pt-card pt-card--flush">' +
        '<header class="pt-card__head"><h2>' + U.esc(T('لاعبو الفريق', 'Team roster')) + '</h2><span class="pt-spacer"></span>' +
        '<span class="pt-xs pt-muted">' + U.esc(T('اضغط لاعب للتقييم', 'Tap a player')) + '</span></header>' +
        d.roster.map(function (r) {
          return '<button class="pt-list__item" style="width:100%;text-align:start" data-action="select-player" data-player="' + r.playerId + '">' +
            U.avatar(F.isAR() ? r.nameAR : r.nameEN, 'sm') +
            '<div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.isAR() ? r.nameAR : r.nameEN) + '</div>' +
            '<div class="pt-list__meta">' + U.esc('#' + r.jersey + ' · ' + r.position + ' · ' + (r.lastDate ? T('آخر تقييم ', 'Last ') + F.dateShort(r.lastDate) : T('بدون تقييم', 'No evaluation'))) + '</div></div>' +
            (r.doneThisMonth ? U.badge(T('هذا الشهر', 'This month'), 'ok') : U.badge(T('ناقص', 'Due'), 'warn')) +
          '</button>';
        }).join('') + '</section>';

      var form = '<section class="pt-card">' +
        '<header class="pt-card__head"><h2>' + U.esc(T('تقييم ', 'Evaluation: ') + (F.isAR() ? chosen.nameAR : chosen.nameEN)) + '</h2></header>' +
        '<div class="pt-card__body pt-stack">' +
          '<div class="pt-row" style="gap:var(--pt-s2);flex-wrap:wrap">' + U.badge('#' + chosen.jersey) + U.badge(chosen.position) + U.badge(T('المدرب: كريم سامي', 'Coach: Karim Samy')) + U.badge(F.dateLong(PT.TODAY)) + '</div>' +
          '<div class="pt-stack" style="gap:var(--pt-s3)">' +
            d.criteria.map(function (c) {
              var dots = [1,2,3,4,5].map(function (n) {
                return '<button data-action="score" data-key="' + c.key + '" data-value="' + n + '" aria-pressed="' + (sel.scores[c.key] === n) + '" aria-label="' + U.esc((F.isAR() ? c.ar : c.en) + ' ' + n) + '">' + n + '</button>';
              }).join('');
              return '<div class="pt-stack" style="gap:4px">' +
                '<div class="pt-row" style="justify-content:space-between;gap:8px">' +
                  '<span class="pt-small pt-bold">' + U.esc(F.isAR() ? c.ar : c.en) + '</span>' +
                  '<span class="pt-xs pt-muted">' + U.esc(c.weight ? T('وزن ', 'weight ') + F.pct(c.weight) : T('الوزن غير محدد', 'weight not set')) + '</span>' +
                '</div>' +
                '<div class="pt-row" style="gap:var(--pt-s2)"><div class="pt-rate" role="group">' + dots + '</div>' +
                '<span class="pt-xs pt-muted">' + U.esc(scaleLabel(d.scale, sel.scores[c.key])) + '</span></div>' +
              '</div>';
            }).join('') +
          '</div>' +
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('ملاحظات المدرب', 'Coach note')) + '</span>' +
            '<textarea class="pt-textarea" data-change="note" placeholder="' + U.esc(T('نقطة قوة وهدف واحد للفترة القادمة', 'One strength and one goal for the next period')) + '">' + U.esc(sel.note) + '</textarea></label>' +
          '<div class="pt-row" style="gap:var(--pt-s3);background:var(--pt-surface-2);padding:var(--pt-s3);border-radius:var(--pt-r-md);flex-wrap:wrap">' +
            '<div><div class="pt-xs pt-muted">' + U.esc(T('الدرجة الكلية', 'Overall')) + '</div>' +
            '<b class="pt-num" style="font-size:var(--pt-fs-xl)">' + (score == null ? '—' : F.dec(score, 1)) + '</b><span class="pt-muted pt-small"> /5</span></div>' +
            '<span class="pt-spacer"></span>' +
            '<button class="pt-btn pt-btn--primary" data-action="save-eval">' + U.icon('check') + U.esc(T('حفظ التقييم', 'Save evaluation')) + '</button>' +
          '</div>' +
          '<p class="pt-hint">' + U.esc(T('الدرجة الكلية هنا متوسط متساوٍ للمعايير الثمانية لأن الأوزان لسه ما اتحددتش من إدارة الأكاديمية — مش معتمدة. ', 'The overall here is a flat average of the eight criteria because the academy has not set weights yet — not settled. ')) +
          U.esc(T('التقييم للمدرب فقط — مفيش ترتيب عام للأطفال، ومفيش مقارنة بين أعمار مختلفة. ولي الأمر يشوف تقييم طفله فقط.', 'Evaluations are for coaches — no public ranking of children and no comparison across age groups. A parent sees their own child only.')) + '</p>' +
        '</div></section>';

      var scale = U.card(T('سلم التقييم', 'Rating scale'), '<div class="pt-stack" style="gap:6px">' +
        d.scale.map(function (s) {
          return '<div class="pt-row" style="gap:var(--pt-s2)"><b class="pt-num" style="width:20px">' + s.v + '</b>' +
            '<span class="pt-small">' + U.esc(F.isAR() ? s.ar : s.en) + '</span><span class="pt-spacer"></span>' +
            '<div style="width:80px">' + U.bar(s.v * 20, s.v >= 4 ? 'ok' : s.v >= 3 ? '' : s.v >= 2 ? 'warn' : 'bad') + '</div></div>';
        }).join('') + '</div>');

      return head + coverage + '<div class="pt-cols"><div class="pt-stack" style="gap:var(--pt-s3)">' + form + '</div>' +
        '<div class="pt-stack pt-sticky-side" style="gap:var(--pt-s3)">' + roster + scale + '</div></div>';
    },
    changes: {
      team: function (el) { sel.teamId = el.value; PT.app.render(); },
      note: function (el) { sel.note = el.value; }
    },
    actions: {
      'select-player': function (el) { sel.playerId = el.getAttribute('data-player'); PT.app.render(); },
      score: function (el) {
        sel.scores[el.getAttribute('data-key')] = parseInt(el.getAttribute('data-value'), 10);
        PT.app.render();
      },
      'save-eval': function () {
        return PT.api.saveEvaluation({ playerId: sel.playerId, scores: sel.scores, note: sel.note }).then(function () {
          U.toast(T('التقييم اتحفظ', 'Evaluation saved'));
        });
      }
    }
  };
})(window.PT = window.PT || {});
