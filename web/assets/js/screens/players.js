/* Players — 99 rows behind one filterable, paged list.
   The row layout is a grid: cards on phones, a table from 900px, never a
   horizontal scrollbar. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  var q = { search: '', teamId: '', position: '', status: '', page: 1, pageSize: 25 };

  PT.screens.players = {
    render: async function () {
      var res = await PT.api.players(q);
      var teams = await PT.api.teams();
      var from = res.total ? (res.page - 1) * res.pageSize + 1 : 0;
      var to = Math.min(res.page * res.pageSize, res.total);
      var pages = Math.max(1, Math.ceil(res.total / res.pageSize));

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('اللاعبون', 'Players')) + '</h1>' +
        '<p>' + U.esc(F.int(res.total) + ' ' + T('لاعب', 'players') + ' · ' + T('كل الفرق', 'all teams')) + '</p></div>' +
        '<div class="pt-pagehead__actions"><button class="pt-btn pt-btn--primary pt-btn--sm" data-action="new-player">' + U.icon('plus') + U.esc(T('لاعب جديد', 'New player')) + '</button></div></div>';

      var filters = '<div class="pt-filters">' +
        '<div class="pt-search">' + U.icon('search') +
          '<input class="pt-input" type="search" data-change="search" value="' + U.esc(q.search) + '" placeholder="' + U.esc(T('ابحث بالاسم', 'Search by name')) + '" aria-label="' + U.esc(T('بحث', 'Search')) + '">' +
        '</div>' +
        '<label class="pt-field"><select class="pt-select" data-change="team" aria-label="' + U.esc(T('الفريق', 'Team')) + '">' +
          '<option value="">' + U.esc(T('كل الفرق', 'All teams')) + '</option>' +
          teams.map(function (t) { return '<option value="' + t.id + '"' + (q.teamId === t.id ? ' selected' : '') + '>' + U.esc(F.isAR() ? t.nameAR : t.nameEN) + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="pt-field"><select class="pt-select" data-change="position" aria-label="' + U.esc(T('المركز', 'Position')) + '">' +
          '<option value="">' + U.esc(T('كل المراكز', 'All positions')) + '</option>' +
          ['PG','SG','SF','PF','C'].map(function (p) { return '<option value="' + p + '"' + (q.position === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="pt-field"><select class="pt-select" data-change="status" aria-label="' + U.esc(T('الحالة', 'Status')) + '">' +
          '<option value="">' + U.esc(T('كل الحالات', 'Any status')) + '</option>' +
          ['active','pending','inactive'].map(function (s) { return '<option value="' + s + '"' + (q.status === s ? ' selected' : '') + '>' + U.esc(U.statusLabel(s)) + '</option>'; }).join('') +
        '</select></label>' +
      '</div>';

      var desktopRows = res.items.map(function (p) {
        return '<a class="pt-rtable__row" href="#/player/' + p.id + '">' +
          '<div class="pt-rtable__cell pt-rtable__cell--main"><div class="pt-pcell">' + U.avatar(F.isAR() ? p.nameAR : p.nameEN) +
            '<div class="pt-pcell__text"><span class="pt-pcell__name">' + U.esc(F.isAR() ? p.nameAR : p.nameEN) + '</span>' +
            '<span class="pt-pcell__meta">' + U.esc((F.isAR() ? p.teamAR : p.teamEN) + ' · ' + p.position + ' · #' + p.jersey) + '</span></div></div></div>' +
          '<div class="pt-rtable__cell">' + U.esc(F.isAR() ? p.teamAR : p.teamEN) + '</div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num"><span class="pt-num">' + F.int(p.jersey) + '</span></div>' +
          '<div class="pt-rtable__cell">' + U.esc(p.position) + '</div>' +
          '<div class="pt-rtable__cell"><span class="pt-num">' + (p.age == null ? '—' : F.int(p.age)) + '</span></div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num"><span class="pt-num">' + F.pct(p.attendancePct, 1) + '</span></div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num">' + U.statusBadge(p.status) + '</div>' +
        '</a>';
      }).join('');

      var mobileRows = '<div class="pt-list">' + res.items.map(function (p) {
        return '<a class="pt-list__item" href="#/player/' + p.id + '">' + U.avatar(F.isAR() ? p.nameAR : p.nameEN) +
          '<div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.isAR() ? p.nameAR : p.nameEN) + '</div>' +
          '<div class="pt-list__meta">' + U.esc((F.isAR() ? p.teamAR : p.teamEN) + ' · ' + p.position + ' · #' + p.jersey + ' · ' + T('السن ', 'age ') + F.int(p.age)) + '</div></div>' +
          '<div style="text-align:end;display:flex;flex-direction:column;align-items:flex-end;gap:2px">' +
            '<span class="pt-num pt-small pt-bold">' + F.pct(p.attendancePct, 1) + '</span>' + U.statusBadge(p.status) + '</div>' +
        '</a>';
      }).join('') + '</div>';

      var table = '<section class="pt-card pt-card--flush">' +
        '<div class="pt-only-mobile">' + mobileRows + '</div>' +
        '<div class="pt-only-desktop"><div class="pt-rtable" style="--cols:minmax(0,2.4fr) 1fr .5fr .6fr .5fr .8fr .9fr">' +
          '<div class="pt-rtable__head"><span>' + U.esc(T('اللاعب', 'Player')) + '</span><span>' + U.esc(T('الفريق', 'Team')) + '</span>' +
            '<span style="text-align:end">' + U.esc(T('الرقم', 'No.')) + '</span><span>' + U.esc(T('المركز', 'Pos')) + '</span>' +
            '<span>' + U.esc(T('السن', 'Age')) + '</span><span style="text-align:end">' + U.esc(T('الحضور', 'Attendance')) + '</span>' +
            '<span style="text-align:end">' + U.esc(T('الحالة', 'Status')) + '</span></div>' +
          desktopRows + '</div></div>' +
        '<div class="pt-pager"><span class="pt-pager__info">' + U.esc(T('عرض', 'Showing') + ' ' + F.int(from) + '–' + F.int(to) + ' ' + T('من', 'of') + ' ' + F.int(res.total)) + '</span>' +
          '<span class="pt-spacer"></span>' +
          '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="prev-page"' + (res.page <= 1 ? ' disabled' : '') + '>' + U.esc(T('السابق', 'Previous')) + '</button>' +
          '<span class="pt-pager__info pt-num">' + U.ratio(F.int(res.page), F.int(pages)) + '</span>' +
          '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="next-page"' + (res.page >= pages ? ' disabled' : '') + '>' + U.esc(T('التالي', 'Next')) + '</button>' +
        '</div></section>';

      var body = res.total ? table : '<section class="pt-card">' + U.empty(
        T('مفيش لاعبين بالفلتر ده', 'No players match these filters'),
        T('جرّب تغيّر الفريق أو المركز أو امسح البحث.', 'Try another team, position, or clear the search.'),
        '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="reset-filters">' + U.esc(T('مسح الفلاتر', 'Clear filters')) + '</button>') + '</section>';

      return head + filters + body;
    },
    changes: {
      search: function (el) { q.search = el.value; q.page = 1; PT.app.render(); },
      team: function (el) { q.teamId = el.value; q.page = 1; PT.app.render(); },
      position: function (el) { q.position = el.value; q.page = 1; PT.app.render(); },
      status: function (el) { q.status = el.value; q.page = 1; PT.app.render(); }
    },
    actions: {
      'next-page': function () { q.page++; PT.app.render(); },
      'prev-page': function () { q.page = Math.max(1, q.page - 1); PT.app.render(); },
      'reset-filters': function () { q = { search: '', teamId: '', position: '', status: '', page: 1, pageSize: 25 }; PT.app.render(); },
      'new-player': function () {
        U.modal(T('لاعب جديد', 'New player'),
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('الاسم', 'Name')) + '</span><input class="pt-input" placeholder="' + U.esc(T('اسم اللاعب', 'Player name')) + '"></label>' +
          '<div class="pt-row" style="gap:var(--pt-s2)"><label class="pt-field" style="flex:1"><span class="pt-label">' + U.esc(T('تاريخ الميلاد', 'Date of birth')) + '</span><input class="pt-input" type="date"></label>' +
          '<label class="pt-field" style="width:96px"><span class="pt-label">' + U.esc(T('الرقم', 'No.')) + '</span><input class="pt-input" type="number" min="0" max="99" value="7"></label></div>' +
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('الفريق', 'Team')) + '</span><select class="pt-select"><option>' + U.esc(T('تحت 14 سنة', 'U14')) + '</option><option>' + U.esc(T('تحت 12 سنة', 'U12')) + '</option></select></label>' +
          '<label class="pt-field"><span class="pt-label">' + U.esc(T('ولي الأمر', 'Guardian')) + '</span><input class="pt-input" placeholder="' + U.esc(T('الاسم والهاتف', 'Name and phone')) + '"></label>' +
          '<p class="pt-hint">' + U.esc(T('الصورة وبيانات الإصابات تُطلب فقط بموافقة ولي الأمر، وبتظهر لمالك الأكاديمية بس.', 'Photo and injury data need guardian consent and are visible to the academy owner only.')) + '</p>',
          '<button class="pt-btn pt-btn--ghost" data-action="modal-close">' + U.esc(T('إلغاء', 'Cancel')) + '</button>' +
          '<button class="pt-btn pt-btn--primary" data-action="modal-close">' + U.esc(T('حفظ', 'Save')) + '</button>');
      }
    }
  };
})(window.PT = window.PT || {});
