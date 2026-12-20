/* Invoices & payments — integer piasters, partial payments, balances.
   Money is never a float here: every amount is piasters from the adapter. */
(function (PT) {
  'use strict';
  var U = PT.ui, F = PT.fmt, T = PT.i18n.T;
  PT.screens = PT.screens || {};

  var view = { tab: 'invoices', month: '2026-12', filter: '', page: 1, pageSize: 20 };

  PT.screens.invoices = {
    render: async function () {
      var d = await PT.api.invoices({ month: view.month });
      var s = d.summary;
      var pct = s.billedPiasters ? Math.round((s.collectedPiasters / s.billedPiasters) * 100) : 0;
      var filtered = d.rows.filter(function (r) { return !view.filter || r.status === view.filter; });
      var pages = Math.max(1, Math.ceil(filtered.length / view.pageSize));
      if (view.page > pages) view.page = pages;
      var rows = filtered.slice((view.page - 1) * view.pageSize, view.page * view.pageSize);

      var head = '<div class="pt-pagehead"><div class="pt-pagehead__text"><h1>' + U.esc(T('الفواتير والمدفوعات', 'Invoices & payments')) + '</h1>' +
        '<p>' + U.esc(T('اشتراك شهري لكل لاعب · دفعات جزئية ورصيد مستحق', 'Monthly fee per player · partial payments and balances')) + '</p></div>' +
        '<div class="pt-pagehead__actions">' +
          '<label class="pt-field" style="min-width:130px"><select class="pt-select" data-change="month">' +
            ['2026-12','2026-11','2026-10'].map(function (m) { return '<option value="' + m + '"' + (view.month === m ? ' selected' : '') + '>' + U.esc(F.month(m)) + '</option>'; }).join('') +
          '</select></label>' +
          '<button class="pt-btn pt-btn--primary pt-btn--sm" data-action="new-payment">' + U.icon('plus') + U.esc(T('تسجيل دفعة', 'Record payment')) + '</button>' +
        '</div></div>';

      var kpis = '<div class="pt-grid pt-grid--kpi">' +
        U.kpi(T('إجمالي الفواتير', 'Billed'), U.moneyKpi(s.billedPiasters), U.esc(F.int(s.count) + ' ' + T('فاتورة', 'invoices'))) +
        U.kpi(T('محصّل', 'Collected'), U.moneyKpi(s.collectedPiasters), F.pct(pct) + ' ' + U.esc(T('من الإجمالي', 'of total')), 'ok') +
        U.kpi(T('مستحق', 'Outstanding'), U.moneyKpi(s.outstandingPiasters), U.esc(T('رصيد غير محصّل', 'uncollected balance')), 'bad') +
        U.kpi(T('متأخرة', 'Overdue'), F.int(s.statusCount.overdue), U.esc(T('فاتورة بعد تاريخ الاستحقاق', 'past due date')), 'warn') +
      '</div>';

      var progress = '<section class="pt-card"><div class="pt-stack">' +
        '<div class="pt-row" style="justify-content:space-between"><span class="pt-small pt-muted">' + U.esc(T('التحصيل', 'Collection')) + '</span>' +
          '<b class="pt-num pt-small">' + U.ratio(F.money(s.collectedPiasters), F.money(s.billedPiasters)) + '</b></div>' +
        U.bar(pct, pct >= 80 ? 'ok' : pct >= 60 ? 'warn' : 'bad', true) +
        '<div class="pt-row" style="gap:var(--pt-s2);flex-wrap:wrap">' +
          ['', 'paid', 'partial', 'overdue', 'unpaid'].map(function (f) {
            var label = f ? U.statusLabel(f) : T('الكل', 'All');
            var count = f ? (s.statusCount[f] || 0) : s.count;
            return '<button class="pt-chip" data-action="filter" data-filter="' + f + '" aria-pressed="' + (view.filter === f) + '">' + U.esc(label) + ' <b class="pt-num">' + F.int(count) + '</b></button>';
          }).join('') +
        '</div></div></section>';

      var tabs = '<div class="pt-tabs" role="tablist">' +
        '<button role="tab" aria-selected="' + (view.tab === 'invoices') + '" data-action="tab" data-tab="invoices">' + U.esc(T('الفواتير', 'Invoices')) + '</button>' +
        '<button role="tab" aria-selected="' + (view.tab === 'payments') + '" data-action="tab" data-tab="payments">' + U.esc(T('المدفوعات', 'Payments')) + '</button>' +
      '</div>';

      var invoiceRow = function (r) {
        return '<div class="pt-rtable__row">' +
          '<div class="pt-rtable__cell pt-rtable__cell--main"><div class="pt-pcell">' + U.avatar(F.isAR() ? r.nameAR : r.nameEN, 'sm') +
            '<div class="pt-pcell__text"><span class="pt-pcell__name">' + U.esc(F.isAR() ? r.nameAR : r.nameEN) + '</span>' +
            '<span class="pt-pcell__meta">' + U.esc((F.isAR() ? r.teamAR : r.teamEN) + ' · #' + r.jersey) + '</span></div></div></div>' +
          '<div class="pt-rtable__cell"><span class="pt-num pt-xs">' + U.esc(r.number) + '</span></div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num"><span class="pt-num">' + F.money(r.amountPiasters) + '</span></div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num"><span class="pt-num">' + F.money(r.paidPiasters) + '</span></div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num"><span class="pt-num pt-bold">' + F.money(r.balancePiasters) + '</span></div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num">' + U.statusBadge(r.status) +
            (r.balancePiasters > 0 ? '<button class="pt-btn pt-btn--secondary pt-btn--sm" style="margin-top:4px" data-action="pay-one" data-invoice="' + r.id + '" data-balance="' + r.balancePiasters + '" data-name="' + U.esc(F.isAR() ? r.nameAR : r.nameEN) + '">' + U.esc(T('دفعة', 'Pay')) + '</button>' : '') +
          '</div>' +
        '</div>';
      };

      var invoiceMobile = '<div class="pt-list">' + rows.map(function (r) {
        return '<div class="pt-list__item">' + U.avatar(F.isAR() ? r.nameAR : r.nameEN, 'sm') +
          '<div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.isAR() ? r.nameAR : r.nameEN) + '</div>' +
          '<div class="pt-list__meta pt-num">' + U.esc(r.number + ' · ' + F.money(r.paidPiasters) + ' / ' + F.money(r.amountPiasters)) + '</div></div>' +
          '<div style="text-align:end;display:flex;flex-direction:column;align-items:flex-end;gap:4px">' +
            '<span class="pt-num pt-bold">' + F.money(r.balancePiasters) + '</span>' + U.statusBadge(r.status) +
            (r.balancePiasters > 0 ? '<button class="pt-btn pt-btn--ghost pt-btn--sm" data-action="pay-one" data-invoice="' + r.id + '" data-balance="' + r.balancePiasters + '" data-name="' + U.esc(F.isAR() ? r.nameAR : r.nameEN) + '">' + U.esc(T('دفعة', 'Pay')) + '</button>' : '') +
          '</div></div>';
      }).join('') + '</div>';

      var invoiceList = '<section class="pt-card pt-card--flush">' +
        '<div class="pt-only-mobile">' + invoiceMobile + '</div>' +
        '<div class="pt-only-desktop"><div class="pt-rtable" style="--cols:minmax(0,2fr) 1.1fr 1fr 1fr 1fr 1fr">' +
        '<div class="pt-rtable__head"><span>' + U.esc(T('اللاعب', 'Player')) + '</span><span>' + U.esc(T('الفاتورة', 'Invoice')) + '</span>' +
        '<span style="text-align:end">' + U.esc(T('المبلغ', 'Amount')) + '</span><span style="text-align:end">' + U.esc(T('مدفوع', 'Paid')) + '</span>' +
        '<span style="text-align:end">' + U.esc(T('متبقي', 'Balance')) + '</span><span style="text-align:end">' + U.esc(T('الحالة', 'Status')) + '</span></div>' +
        rows.map(invoiceRow).join('') + '</div></div>' +
        '<div class="pt-pager"><span class="pt-pager__info">' + U.esc(T('عرض ', 'Showing ') + F.int((view.page - 1) * view.pageSize + 1) + '–' + F.int(Math.min(view.page * view.pageSize, filtered.length)) + ' ' + T('من ', 'of ') + F.int(filtered.length)) + '</span>' +
          '<span class="pt-spacer"></span>' +
          '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="prev-page"' + (view.page <= 1 ? ' disabled' : '') + '>' + U.esc(T('السابق', 'Previous')) + '</button>' +
          '<span class="pt-pager__info pt-num">' + U.ratio(F.int(view.page), F.int(pages)) + '</span>' +
          '<button class="pt-btn pt-btn--secondary pt-btn--sm" data-action="next-page"' + (view.page >= pages ? ' disabled' : '') + '>' + U.esc(T('التالي', 'Next')) + '</button>' +
        '</div></section>';

      var paymentRow = function (p) {
        return '<div class="pt-rtable__row">' +
          '<div class="pt-rtable__cell pt-rtable__cell--main"><span class="pt-bold pt-small">' + U.esc(F.isAR() ? p.nameAR : p.nameEN) + '</span></div>' +
          '<div class="pt-rtable__cell"><span class="pt-num pt-xs">' + U.esc(p.number) + '</span></div>' +
          '<div class="pt-rtable__cell">' + U.esc(methodLabel(p.method)) + '</div>' +
          '<div class="pt-rtable__cell">' + U.esc(F.date(p.date)) + '</div>' +
          '<div class="pt-rtable__cell pt-rtable__cell--num"><span class="pt-num pt-bold">' + F.money(p.amountPiasters) + '</span></div>' +
        '</div>';
      };

      var paymentList = '<section class="pt-card pt-card--flush">' +
        '<div class="pt-only-mobile"><div class="pt-list">' + d.ledger.map(function (p) {
          return '<div class="pt-list__item"><div class="pt-list__main"><div class="pt-list__title">' + U.esc(F.isAR() ? p.nameAR : p.nameEN) + '</div>' +
            '<div class="pt-list__meta pt-num">' + U.esc(p.number + ' · ' + methodLabel(p.method) + ' · ' + F.date(p.date)) + '</div></div>' +
            '<span class="pt-num pt-bold">' + F.money(p.amountPiasters) + '</span></div>';
        }).join('') + '</div></div>' +
        '<div class="pt-only-desktop"><div class="pt-rtable" style="--cols:minmax(0,1.8fr) 1fr 1fr 1fr 1fr">' +
        '<div class="pt-rtable__head"><span>' + U.esc(T('اللاعب', 'Player')) + '</span><span>' + U.esc(T('الإيصال', 'Receipt')) + '</span>' +
        '<span>' + U.esc(T('الطريقة', 'Method')) + '</span><span>' + U.esc(T('التاريخ', 'Date')) + '</span><span style="text-align:end">' + U.esc(T('المبلغ', 'Amount')) + '</span></div>' +
        d.ledger.map(paymentRow).join('') + '</div></div></section>';

      var body = view.tab === 'invoices'
        ? (rows.length ? invoiceList : '<section class="pt-card">' + U.empty(T('مفيش فواتير بالفلتر ده', 'No invoices with this filter'), T('غيّر الحالة أو الشهر.', 'Try another status or month.')) + '</section>')
        : paymentList;

      return head + kpis + progress + tabs + body;
    },
    changes: {
      month: function (el) { view.month = el.value; PT.app.render(); }
    },
    actions: {
      tab: function (el) { view.tab = el.getAttribute('data-tab'); PT.app.render(); },
      filter: function (el) { view.filter = el.getAttribute('data-filter'); view.page = 1; PT.app.render(); },
      'next-page': function () { view.page++; PT.app.render(); },
      'prev-page': function () { view.page = Math.max(1, view.page - 1); PT.app.render(); },
      'new-payment': function () {
        var first = document.querySelector('[data-action="pay-one"][data-invoice]');
        PT._payInvoice = first ? first.getAttribute('data-invoice') : '';
        paymentModal(null);
      },
      'pay-one': function (el) {
        paymentModal({ invoiceId: el.getAttribute('data-invoice'), balance: parseInt(el.getAttribute('data-balance'), 10), name: el.getAttribute('data-name') });
      },
      'save-payment': function (el) {
        var invoiceId = el.getAttribute('data-invoice') || (PT._payInvoice || '');
        var amountEl = document.getElementById('pay-amount');
        var methodEl = document.getElementById('pay-method');
        var refEl = document.getElementById('pay-ref');
        if (!invoiceId) {
          var first = document.querySelector('[data-action="pay-one"][data-invoice]');
          invoiceId = first ? first.getAttribute('data-invoice') : '';
        }
        var amount = Math.round(parseFloat(amountEl && amountEl.value || '0') * 100);
        return PT.api.recordPayment({ invoiceId: invoiceId, amountPiasters: amount, method: methodEl ? methodEl.value : 'cash', reference: refEl ? refEl.value : '', date: PT.TODAY })
          .then(function (res) {
            U.closeModal();
            U.toast(T('تم تسجيل الدفعة — المتبقي ', 'Payment recorded — balance ') + F.money(res.balancePiasters));
            PT.app.render();
          })
          .catch(function (err) { U.toast(err.message || String(err), 'bad'); });
      }
    }
  };

  function methodLabel(m) {
    return m === 'cash' ? T('نقدًا', 'Cash') : m === 'transfer' ? T('تحويل بنكي', 'Transfer') : T('بطاقة', 'Card');
  }

  function paymentModal(target) {
    var balance = target ? target.balance : 90000;
    U.modal(T('تسجيل دفعة', 'Record payment'),
      (target ? '<p class="pt-small">' + U.esc(T('اللاعب: ', 'Player: ') + target.name) + ' · ' + U.esc(T('المتبقي ', 'balance ') + F.money(balance)) + '</p>' : '') +
      '<label class="pt-field"><span class="pt-label">' + U.esc(T('المبلغ (ج.م)', 'Amount (EGP)')) + '</span>' +
        '<input class="pt-input pt-num" id="pay-amount" type="number" step="0.01" min="0" value="' + (balance / 100).toFixed(2) + '"></label>' +
      '<label class="pt-field"><span class="pt-label">' + U.esc(T('طريقة الدفع', 'Method')) + '</span><select class="pt-select" id="pay-method">' +
        '<option value="cash">' + U.esc(T('نقدًا', 'Cash')) + '</option><option value="transfer">' + U.esc(T('تحويل بنكي', 'Transfer')) + '</option><option value="card">' + U.esc(T('بطاقة', 'Card')) + '</option></select></label>' +
      '<label class="pt-field"><span class="pt-label">' + U.esc(T('مرجع (اختياري)', 'Reference (optional)')) + '</span><input class="pt-input" id="pay-ref" placeholder="TRX-000000"></label>' +
      '<p class="pt-hint">' + U.esc(T('المبلغ لا يتجاوز المتبقي، والدفعة المتكررة من نفس المرجع لا تُسجل مرتين.', 'The amount cannot exceed the balance, and a repeated payment with the same reference is not recorded twice.')) + '</p>',
      '<button class="pt-btn pt-btn--ghost" data-action="modal-close">' + U.esc(T('إلغاء', 'Cancel')) + '</button>' +
      '<button class="pt-btn pt-btn--primary" data-action="save-payment"' + (target ? ' data-invoice="' + target.invoiceId + '"' : '') + '>' + U.esc(T('تسجيل', 'Record')) + '</button>');
  }
})(window.PT = window.PT || {});
