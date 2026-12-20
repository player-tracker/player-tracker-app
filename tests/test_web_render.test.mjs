// Render checks for the two screens, in a real DOM (jsdom).
// Run: npm install && npm run test:web
//
// These cover what a person actually sees: no empty red band on a clean page,
// tables that scroll inside themselves, and a portal that degrades one card
// instead of going blank when an endpoint answers an unexpected shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import { mount as mountBilling } from '../web/modules/billing/billing.js';
import { mount as mountParent } from '../web/modules/parent/parent.js';

function page() {
  const dom = new JSDOM('<!doctype html><body><div id="root"></div></body>');
  return { dom, el: dom.window.document.getElementById('root'), doc: dom.window.document };
}

const settle = () => new Promise((r) => setTimeout(r, 25));

function apiReturning(map) {
  return async (path) => {
    for (const [key, value] of Object.entries(map)) {
      if (path.startsWith(key)) return { ok: true, data: value };
    }
    return { ok: false, error: 'not_found' };
  };
}

const invoiceRow = {
  id: 'inv-1', player_id: 'p1', month: '2026-12',
  amount_piasters: 35000, paid_piasters: 20000, balance_piasters: 15000,
};

const detail = {
  child: { id: 'c1', name: 'Child One', jersey: 7, position: 'PG', team: { id: 't1', name: 'U12', age_group: 'U12' } },
  summary: { sessions: 2, present: 1, absent: 1, late: 0, excused: 0 },
  attendance: [{ session_id: 's1', date: '2026-12-18', title: 'Shooting', kind: 'training', status: 'present', note: '' }],
  evaluations: [{ id: 'e1', date: '2026-12-18', shooting: 4, note: 'good' }],
  trainings: [{ id: 's1', date: '2026-12-18', title: 'Shooting', court: 'Court A', parts: [{ name: 'Warm up', minutes: 15 }] }],
  matches: [{ id: 'g1', date: '2026-12-19', opponent: 'Zamalek Juniors', our_score: 61, their_score: 55, status: 'final', my_stats: null }],
};

// the published envelopes, from API-CONTRACTS.md
const published = {
  '/api/parent/children/c1': detail,
  '/api/parent/children': { children: [{ id: 'c1', name: 'Child One' }], count: 1 },
  '/api/parent/invoices': {
    invoices: [{ month: '2026-12', player_name: 'Child One', amount_piasters: 30000, paid_piasters: 10000, balance_piasters: 20000 }],
    totals: { invoiced_piasters: 30000, paid_piasters: 10000, balance_piasters: 20000 },
  },
  '/api/parent/payments': {
    payments: [{ date: '2026-12-05', month: '2026-12', amount_piasters: 10000, method: 'cash', reference: 'r1' }],
    count: 1,
  },
};

test('billing: a clean page carries no empty error paragraph', async () => {
  const { el, doc } = page();
  mountBilling(el, { locale: 'en', api: apiReturning({ '/api/invoice_balances': [invoiceRow] }) });
  await settle();
  assert.equal(doc.querySelectorAll('.pt-error').length, 0, 'no error element before an error happens');
  assert.match(doc.body.textContent, /350\.00/);
  assert.match(doc.body.textContent, /150\.00/);
});

test('billing: the invoice table sits inside a scroll wrapper', async () => {
  const { el, doc } = page();
  mountBilling(el, { locale: 'ar', api: apiReturning({ '/api/invoice_balances': [invoiceRow] }) });
  await settle();
  const table = doc.querySelector('table.pt-table');
  assert.ok(table, 'table rendered');
  assert.equal(table.parentElement.className, 'pt-table-wrap');
  assert.equal(el.querySelector('section').getAttribute('dir'), 'rtl');
});

test('billing: a refused payment shows one message, not a permanent band', async () => {
  const { el, doc } = page();
  const api = async (path, opts) => {
    if (path.startsWith('/api/invoice_balances')) return { ok: true, data: [invoiceRow] };
    if (path.startsWith('/api/payments') && opts && opts.method === 'POST') {
      return { ok: false, error: 'payment_exceeds_invoice' };
    }
    return { ok: false, error: 'not_found' };
  };
  mountBilling(el, { locale: 'en', api });
  await settle();
  assert.equal(doc.querySelectorAll('.pt-error').length, 0);

  const form = [...doc.querySelectorAll('form.pt-form')].find((f) => /Record payment/.test(f.textContent));
  const [invoiceId, amount, date] = form.querySelectorAll('input');
  invoiceId.value = 'inv-1';
  amount.value = '400';
  date.value = '2026-12-20';
  form.dispatchEvent(new doc.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  const errors = [...doc.querySelectorAll('.pt-error')];
  assert.equal(errors.length, 1);
  assert.match(errors[0].textContent, /larger than the invoice balance/);
});

test('billing: an amount that is not parseable never reaches the network', async () => {
  const { el, doc } = page();
  let posts = 0;
  const api = async (path, opts) => {
    if (path.startsWith('/api/invoice_balances')) return { ok: true, data: [invoiceRow] };
    if (opts && opts.method === 'POST') posts += 1;
    return { ok: true, data: {} };
  };
  mountBilling(el, { locale: 'en', api });
  await settle();
  const form = [...doc.querySelectorAll('form.pt-form')].find((f) => /Record payment/.test(f.textContent));
  const [invoiceId, amount, date] = form.querySelectorAll('input');
  invoiceId.value = 'inv-1';
  amount.value = '350.555';
  date.value = '2026-12-20';
  form.dispatchEvent(new doc.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  assert.equal(posts, 0, 'a three-decimal amount is refused before any request');
});

test('parent: the portal renders the child, the cards and the family money', async () => {
  const { el, doc } = page();
  mountParent(el, { locale: 'en', api: apiReturning(published) });
  await settle();
  const text = doc.body.textContent;
  assert.match(text, /Child One/);
  assert.match(text, /Shooting/);
  assert.match(text, /Zamalek Juniors/);
  assert.match(text, /200\.00/);
  assert.equal(doc.querySelectorAll('.pt-error').length, 0);
  const tables = [...doc.querySelectorAll('table.pt-table')];
  assert.ok(tables.length >= 4, `expected several cards, got ${tables.length}`);
  for (const t of tables) assert.equal(t.parentElement.className, 'pt-table-wrap');
});

test('parent: a bare list still renders, so the fallback holds during the transition', async () => {
  const { el, doc } = page();
  mountParent(el, {
    locale: 'en',
    api: apiReturning({
      '/api/parent/children/c1': detail,
      '/api/parent/children': [{ id: 'c1', name: 'Child One' }],
      '/api/parent/invoices': [{ month: '2026-12', player_name: 'Child One', amount_piasters: 30000, paid_piasters: 10000, balance_piasters: 20000 }],
      '/api/parent/payments': [{ date: '2026-12-05', month: '2026-12', amount_piasters: 10000, method: 'cash', reference: 'r1' }],
    }),
  });
  await settle();
  const text = doc.body.textContent;
  assert.match(text, /Child One/, 'the child still renders');
  assert.match(text, /Zamalek Juniors/, 'the match card still renders');
});

test('parent: a broken child payload leaves the header off and says so', async () => {
  const { el, doc } = page();
  mountParent(el, {
    locale: 'en',
    api: apiReturning({
      '/api/parent/children/c1': { unexpected: true },
      '/api/parent/children': { children: [{ id: 'c1', name: 'Child One' }], count: 1 },
      '/api/parent/invoices': { invoices: [], totals: {} },
      '/api/parent/payments': { payments: [], count: 0 },
    }),
  });
  await settle();
  assert.ok(doc.querySelector('section.pt-parent'), 'the screen is still mounted');
  assert.match(doc.body.textContent, /Parent portal/, 'the screen keeps its heading');
  assert.equal(doc.querySelectorAll('.pt-error').length, 1, 'one message, said once');
});
