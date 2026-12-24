// Accounts: what came in, what went out, and what is left.
//
// The academy already had invoices and payments. This screen adds the other half of the month:
// expenses with a receipt and salaries paid to staff, then shows the four numbers together so the
// owner can answer "did this month make anything?" without a spreadsheet.
//
// The arithmetic is not done here: /api/reports/money adds the rows in the database and returns
// piasters. This file only formats them and collects the two kinds of spending.
//
// Who sees it: the owner and the accountant. The database enforces that on the rows themselves
// (row level security), so a coach who opens the screen reads nothing, not a filtered list.

import { h, card, emptyState, button, field, textInput, toast, formDialog, confirmDialog, iconButton } from '../ui.js';
import { createView } from '../view.js';

const CATEGORIES = ['rent', 'court', 'kit', 'transport', 'fees', 'equipment', 'other'];

const egp = (piasters) => (Number(piasters || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const monthNow = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const today = () => new Date().toISOString().slice(0, 10);

// "2026-12" reads as a month, not as a number that needs translating.
const monthLabel = (month, locale) => {
  const [y, m] = String(month).split('-').map(Number);
  const names = locale === 'en'
    ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    : ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  return `${names[(m || 1) - 1]} ${y}`;
};

export const moneyScreen = {
  id: 'money',
  icon: 'wallet',
  titleKey: 'nav.money',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'money.title', subtitleKey: 'money.subtitle', iconName: 'wallet' });
    const state = { report: null, expenses: [], salaries: [], from: null, to: monthNow() };

    const money = (piasters) =>
      h('bdi', { class: 'ptc-money', attrs: { dir: 'ltr' }, text: `${egp(piasters)} ج.م` });

    async function load() {
      const [report, expenses, salaries] = await Promise.all([
        ctx.api.request('GET', '/api/reports/money', { query: { to: state.to } }),
        ctx.api.request('GET', '/api/expenses', { query: { select: '*', order: 'date.desc', limit: 40 } }),
        ctx.api.request('GET', '/api/salary_payments', { query: { select: '*', order: 'month.desc', limit: 40 } }),
      ]);
      state.report = report;
      state.expenses = expenses || [];
      state.salaries = salaries || [];
    }

    function summary(report) {
      const t = view.t.bind(view);
      const rows = report.months.slice().reverse();
      return card(
        h('h3', { class: 'ptc-card-title', text: t('money.byMonth') }),
        h(
          'div',
          { class: 'ptc-table-wrap' },
          h(
            'table',
            { class: 'ptc-table' },
            h(
              'thead',
              {},
              h(
                'tr',
                {},
                h('th', { text: t('money.month') }),
                h('th', { text: t('money.invoiced') }),
                h('th', { text: t('money.collected') }),
                h('th', { text: t('money.expenses') }),
                h('th', { text: t('money.salaries') }),
                h('th', { text: t('money.net') }),
              ),
            ),
            h(
              'tbody',
              {},
              rows.map((row) =>
                h(
                  'tr',
                  {},
                  h('td', { text: monthLabel(row.month, view.locale) }),
                  h('td', { attrs: { 'data-label': t('money.invoiced') } }, money(row.invoiced_piasters)),
                  h('td', { attrs: { 'data-label': t('money.collected') } }, money(row.collected_piasters)),
                  h('td', { attrs: { 'data-label': t('money.expenses') } }, money(row.expenses_piasters)),
                  h('td', { attrs: { 'data-label': t('money.salaries') } }, money(row.salaries_piasters)),
                  h('td', { class: row.net_piasters < 0 ? 'ptc-neg' : 'ptc-pos', attrs: { 'data-label': t('money.net') } }, money(row.net_piasters)),
                ),
              ),
              h(
                'tr',
                { class: 'ptc-total-row' },
                h('td', { text: t('money.total') }),
                h('td', { attrs: { 'data-label': t('money.invoiced') } }, money(report.totals.invoiced_piasters)),
                h('td', { attrs: { 'data-label': t('money.collected') } }, money(report.totals.collected_piasters)),
                h('td', { attrs: { 'data-label': t('money.expenses') } }, money(report.totals.expenses_piasters)),
                h('td', { attrs: { 'data-label': t('money.salaries') } }, money(report.totals.salaries_piasters)),
                h('td', { class: report.totals.net_piasters < 0 ? 'ptc-neg' : 'ptc-pos', attrs: { 'data-label': t('money.net') } }, money(report.totals.net_piasters)),
              ),
            ),
          ),
        ),
        h('p', { class: 'ptc-hint', text: t('money.hint') }),
      );
    }

    function expenseList() {
      const t = view.t.bind(view);
      if (!state.expenses.length) {
        return card(h('h3', { class: 'ptc-card-title', text: t('money.expenses') }), emptyState({
          title: t('money.noExpenses'),
          body: t('money.noExpensesBody'),
          actionLabel: t('money.addExpense'),
          onAction: () => openExpense(),
          iconName: 'wallet',
        }));
      }
      return card(
        h('h3', { class: 'ptc-card-title', text: t('money.expenses') }),
        h(
          'ul',
          { class: 'ptc-list' },
          state.expenses.map((row) =>
            h(
              'li',
              { class: 'ptc-row' },
              h(
                'div',
                { class: 'ptc-row-main' },
                h('div', { class: 'ptc-row-title' }, h('strong', { text: t(`money.cat.${row.category}`) }), ' · ', money(row.amount_piasters)),
                h('div', { class: 'ptc-row-meta' }, h('bdi', { attrs: { dir: 'ltr' }, text: row.date }), row.payee ? ` · ${row.payee}` : '', row.note ? ` · ${row.note}` : ''),
              ),
              h('div', { class: 'ptc-card-actions' }, iconButton('trash', t('common.delete'), () => removeExpense(row), 'danger')),
            ),
          ),
        ),
      );
    }

    function salaryList() {
      const t = view.t.bind(view);
      if (!state.salaries.length) {
        return card(h('h3', { class: 'ptc-card-title', text: t('money.salaries') }), h('p', { class: 'ptc-hint', text: t('money.noSalaries') }));
      }
      return card(
        h('h3', { class: 'ptc-card-title', text: t('money.salaries') }),
        h(
          'ul',
          { class: 'ptc-list' },
          state.salaries.map((row) =>
            h(
              'li',
              { class: 'ptc-row' },
              h(
                'div',
                { class: 'ptc-row-main' },
                h('div', { class: 'ptc-row-title' }, h('strong', { text: row.staff_name || '—' }), ' · ', money(row.amount_piasters)),
                h('div', { class: 'ptc-row-meta' }, monthLabel(row.month, view.locale), ' · ', h('bdi', { attrs: { dir: 'ltr' }, text: row.paid_on })),
              ),
              h('div', { class: 'ptc-card-actions' }, iconButton('trash', t('common.delete'), () => removeSalary(row), 'danger')),
            ),
          ),
        ),
      );
    }

    function paint() {
      const t = view.t.bind(view);
      const role = (ctx.me && ctx.me.academy && ctx.me.academy.role) || (ctx.me && ctx.me.role) || '';
      const head = view.header([
        button(t('money.addExpense'), { onClick: () => openExpense(), iconName: 'plus' }),
        button(t('money.addSalary'), { onClick: () => openSalary(), iconName: 'plus', kind: 'ghost' }),
      ]);
      if (role && role !== 'owner' && role !== 'accountant') {
        view.paint(head, card(h('p', { class: 'ptc-hint', text: t('money.forbidden') })));
        return;
      }
      view.paint(head, state.report ? summary(state.report) : null, expenseList(), salaryList());
    }

    function openExpense() {
      const t = view.t.bind(view);
      const draft = { date: today(), category: 'court', amount: '', payee: '', note: '' };
      formDialog({
        title: t('money.addExpense'),
        submitLabel: t('common.save'),
        cancelLabel: t('common.cancel'),
        build: () => [
          field({ label: t('money.date'), input: textInput({ type: 'date', value: draft.date, onInput: (e) => { draft.date = e.target.value; } }) }),
          field({
            label: t('money.category'),
            input: h('select', { class: 'ptc-input', onChange: (e) => { draft.category = e.target.value; } },
              ...CATEGORIES.map((c) => h('option', { value: c, text: t(`money.cat.${c}`), selected: c === draft.category }))),
          }),
          field({ label: t('money.amountEgp'), input: textInput({ type: 'number', value: draft.amount, placeholder: '0.00', onInput: (e) => { draft.amount = e.target.value; } }) }),
          field({ label: t('money.payee'), input: textInput({ value: draft.payee, placeholder: t('money.payeeHint'), onInput: (e) => { draft.payee = e.target.value; } }) }),
          field({ label: t('money.note'), input: textInput({ value: draft.note, onInput: (e) => { draft.note = e.target.value; } }) }),
        ],
        onSubmit: async () => {
          const piasters = Math.round(Number(draft.amount) * 100);
          if (!(piasters > 0)) throw new Error(t('money.badAmount'));
          await ctx.api.request('POST', '/api/expenses', {
            body: { date: draft.date, category: draft.category, amount_piasters: piasters, payee: draft.payee, note: draft.note },
          });
          toast(t('money.expenseSaved'), 'ok');
          await refresh();
        },
      });
    }

    function openSalary() {
      const t = view.t.bind(view);
      const draft = { staff_name: '', month: monthNow(), amount: '', paid_on: today(), note: '' };
      formDialog({
        title: t('money.addSalary'),
        submitLabel: t('common.save'),
        cancelLabel: t('common.cancel'),
        build: () => [
          field({ label: t('money.staff'), input: textInput({ value: draft.staff_name, placeholder: t('money.staffHint'), onInput: (e) => { draft.staff_name = e.target.value; } }) }),
          field({ label: t('money.salaryMonth'), input: textInput({ value: draft.month, placeholder: 'YYYY-MM', onInput: (e) => { draft.month = e.target.value; } }) }),
          field({ label: t('money.amountEgp'), input: textInput({ type: 'number', value: draft.amount, placeholder: '0.00', onInput: (e) => { draft.amount = e.target.value; } }) }),
          field({ label: t('money.paidOn'), input: textInput({ type: 'date', value: draft.paid_on, onInput: (e) => { draft.paid_on = e.target.value; } }) }),
          field({ label: t('money.note'), input: textInput({ value: draft.note, onInput: (e) => { draft.note = e.target.value; } }) }),
        ],
        onSubmit: async () => {
          const piasters = Math.round(Number(draft.amount) * 100);
          if (!(piasters > 0)) throw new Error(t('money.badAmount'));
          if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(draft.month)) throw new Error(t('money.badMonth'));
          if (!draft.staff_name.trim()) throw new Error(t('money.badStaff'));
          await ctx.api.request('POST', '/api/salary_payments', {
            body: { staff_name: draft.staff_name.trim(), month: draft.month, amount_piasters: piasters, paid_on: draft.paid_on, note: draft.note },
          });
          toast(t('money.salarySaved'), 'ok');
          await refresh();
        },
      });
    }

    function removeExpense(row) {
      const t = view.t.bind(view);
      confirmDialog({
        title: t('common.delete'),
        body: `${t(`money.cat.${row.category}`)} · ${egp(row.amount_piasters)} ج.م`,
        confirmLabel: t('common.delete'),
        cancelLabel: t('common.cancel'),
        onConfirm: async () => {
          await ctx.api.request('DELETE', `/api/expenses/${row.id}`);
          toast(t('money.deleted'), 'ok');
          await refresh();
        },
      });
    }

    function removeSalary(row) {
      const t = view.t.bind(view);
      confirmDialog({
        title: t('common.delete'),
        body: `${row.staff_name} · ${egp(row.amount_piasters)} ج.م`,
        confirmLabel: t('common.delete'),
        cancelLabel: t('common.cancel'),
        onConfirm: async () => {
          await ctx.api.request('DELETE', `/api/salary_payments/${row.id}`);
          toast(t('money.deleted'), 'ok');
          await refresh();
        },
      });
    }

    async function refresh() {
      try {
        await load();
        paint();
      } catch (err) {
        toast(view.errorText(err), 'bad');
      }
    }

    refresh();
  },
};
