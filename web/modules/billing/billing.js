// Billing screen. Framework-free: the shell hands us a container and an api().
//
// Money rules this screen obeys:
//  - it never computes a balance; invoice_balances comes from the server
//  - it never sends a float or a currency string; the input is parsed to
//    integer piasters with string arithmetic, and a value it cannot parse is
//    refused before it reaches the network
//  - "pay online" only opens a checkout intent; the stub connects to no
//    provider, and the screen says so instead of pretending a charge happened

import { t } from './i18n.js';
import { formatPiasters, egpToPiasters, piastersToEgpInput } from './money.js';
import { newOpId } from '../../app/offline.js';

function h(doc, tag, props = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') node.textContent = v;
    else if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  for (const c of [].concat(children)) if (c) node.appendChild(c);
  return node;
}

async function call(ctx, path, options = {}) {
  try {
    const res = await ctx.api(path, options);
    if (!res || res.ok === false) {
      const code = (res && res.error) || 'default';
      return { ok: false, code, message: (res && res.message) || '' };
    }
    return { ok: true, data: res.data };
  } catch (e) {
    // A connection failure has to stay recognisable: the payment screen keeps the payment on the
    // device instead of telling the coach it failed.
    return { ok: false, code: (e && e.code) || 'default', message: String(e && e.message ? e.message : e) };
  }
}

export function mount(el, ctx) {
  const doc = el.ownerDocument;
  const tr = t(ctx.locale);
  const state = { rows: [], error: null, notice: null, busy: false };

  el.textContent = '';
  const root = h(doc, 'section', { class: 'pt-billing', dir: ctx.locale === 'ar' ? 'rtl' : 'ltr' });
  el.appendChild(root);

  function errorText(code) {
    return (tr.errors && tr.errors[code]) || tr.errors.default;
  }

  async function refresh() {
    state.busy = true;
    draw();
    const r = await call(ctx, '/api/invoice_balances?select=id,player_id,month,amount_piasters,paid_piasters,balance_piasters&order=month.desc');
    state.busy = false;
    if (!r.ok) { state.error = errorText(r.code); state.rows = []; }
    else { state.error = null; state.rows = r.data || []; }
    draw();
  }

  function totalBalance() {
    // integer addition only; the server computed each balance
    return state.rows.reduce((sum, r) => sum + (Number.isInteger(r.balance_piasters) ? r.balance_piasters : 0), 0);
  }

  function invoiceRow(row) {
    const settled = row.balance_piasters === 0;
    return h(doc, 'tr', {}, [
      h(doc, 'td', { text: row.month }),
      h(doc, 'td', { text: formatPiasters(row.amount_piasters, tr.egp) }),
      h(doc, 'td', { text: formatPiasters(row.paid_piasters, tr.egp) }),
      h(doc, 'td', { text: formatPiasters(row.balance_piasters, tr.egp) }),
      h(doc, 'td', { text: settled ? tr.settled : tr.open }),
      h(doc, 'td', {}, [
        settled ? null : h(doc, 'button', {
          type: 'button',
          text: tr.payOnline,
          onclick: () => checkout(row.id),
        }),
      ]),
    ]);
  }

  async function checkout(invoiceId) {
    state.notice = null; state.error = null;
    const r = await call(ctx, '/api/billing/checkout', {
      method: 'POST', body: { invoice_id: invoiceId },
    });
    if (!r.ok) state.error = errorText(r.code);
    else {
      const c = r.data || {};
      state.notice = `${tr.checkoutPending} (${formatPiasters(c.amount_piasters, tr.egp)})`;
    }
    draw();
    await refresh();
  }

  function invoiceForm() {
    const playerInput = h(doc, 'input', { name: 'player_id', placeholder: tr.playerId });
    const monthInput = h(doc, 'input', { name: 'month', placeholder: 'YYYY-MM' });
    const amountInput = h(doc, 'input', { name: 'amount', placeholder: tr.amountEgp, inputmode: 'decimal' });
    const err = h(doc, 'p', { class: 'pt-error' });
    // the paragraph exists only while there is something to say, so an empty
    // red band never paints on a clean page
    const setErr = (msg) => {
      err.textContent = msg || '';
      if (msg && !err.parentNode) form.appendChild(err);
      if (!msg && err.parentNode) err.parentNode.removeChild(err);
    };

    async function submit(event) {
      if (event) event.preventDefault();
      const piasters = egpToPiasters(amountInput.value);
      if (piasters === null) { setErr(tr.errors.invalid_request); return; }
      if (!/^\d{4}-\d{2}$/.test(monthInput.value.trim())) { setErr(tr.errors.invalid_request); return; }
      const r = await call(ctx, '/api/invoices', {
        method: 'POST',
        body: {
          player_id: playerInput.value.trim(),
          month: monthInput.value.trim(),
          amount_piasters: piasters,
        },
      });
      if (!r.ok) { setErr(errorText(r.code)); return; }
      setErr('');
      playerInput.value = ''; amountInput.value = ''; monthInput.value = '';
      await refresh();
    }

    const form = h(doc, 'form', { class: 'pt-form', onsubmit: submit }, [
      h(doc, 'h3', { text: tr.newInvoice }),
      playerInput, monthInput, amountInput,
      h(doc, 'button', { type: 'submit', text: tr.save }),
    ]);
    return form;
  }

  function paymentForm() {
    const invoiceInput = h(doc, 'input', { name: 'invoice_id', placeholder: 'invoice id' });
    const amountInput = h(doc, 'input', { name: 'amount', placeholder: tr.amountEgp, inputmode: 'decimal' });
    const dateInput = h(doc, 'input', { name: 'date', placeholder: 'YYYY-MM-DD' });
    const methodSelect = h(doc, 'select', { name: 'method' }, [
      h(doc, 'option', { value: 'cash', text: tr.cash }),
      h(doc, 'option', { value: 'transfer', text: tr.transfer }),
      h(doc, 'option', { value: 'card', text: tr.card }),
    ]);
    const refInput = h(doc, 'input', { name: 'reference', placeholder: tr.reference });
    const err = h(doc, 'p', { class: 'pt-error' });
    // the paragraph exists only while there is something to say, so an empty
    // red band never paints on a clean page
    const setErr = (msg) => {
      err.textContent = msg || '';
      if (msg && !err.parentNode) form.appendChild(err);
      if (!msg && err.parentNode) err.parentNode.removeChild(err);
    };

    async function submit(event) {
      if (event) event.preventDefault();
      const piasters = egpToPiasters(amountInput.value);
      if (piasters === null || piasters <= 0) { setErr(tr.errors.invalid_request); return; }
      // The id is made here, once. If the connection drops and the payment is sent later, the same
      // id arrives with it, so a retry cannot record the same money twice.
      const id = newOpId();
      const body = {
        id,
        invoice_id: invoiceInput.value.trim(),
        date: dateInput.value.trim(),
        amount_piasters: piasters,
        method: methodSelect.value,
        reference: refInput.value.trim(),
      };
      const r = await call(ctx, '/api/payments', { method: 'POST', body });
      if (!r.ok && r.code === 'network_error' && ctx.offline) {
        await ctx.offline.queue('payment', body, id);
        invoiceInput.value = ''; amountInput.value = ''; dateInput.value = '';
        setErr('');
        form.appendChild(h(doc, 'p', { class: 'pt-note', text: tr.queued }));
        return;
      }
      if (!r.ok) { setErr(errorText(r.code)); return; }
      setErr('');
      invoiceInput.value = ''; amountInput.value = ''; refInput.value = '';
      await refresh();
    }

    const form = h(doc, 'form', { class: 'pt-form', onsubmit: submit }, [
      h(doc, 'h3', { text: tr.recordPayment }),
      invoiceInput, amountInput, dateInput, methodSelect, refInput,
      h(doc, 'button', { type: 'submit', text: tr.save }),
    ]);
    return form;
  }

  function draw() {
    root.textContent = '';
    root.appendChild(h(doc, 'h2', { text: tr.title }));
    root.appendChild(h(doc, 'p', { class: 'pt-subtitle', text: tr.subtitle }));

    if (state.error) root.appendChild(h(doc, 'p', { class: 'pt-error', text: state.error }));
    if (state.notice) root.appendChild(h(doc, 'p', { class: 'pt-notice', text: state.notice }));

    if (state.busy && !state.rows.length) {
      root.appendChild(h(doc, 'p', { text: tr.loading }));
    } else if (!state.rows.length) {
      root.appendChild(h(doc, 'p', { text: tr.empty }));
    } else {
      const head = h(doc, 'tr', {}, [
        h(doc, 'th', { text: tr.month }),
        h(doc, 'th', { text: tr.amount }),
        h(doc, 'th', { text: tr.paid }),
        h(doc, 'th', { text: tr.balance }),
        h(doc, 'th', { text: tr.status }),
        h(doc, 'th', { text: '' }),
      ]);
      const body = h(doc, 'tbody', {}, state.rows.map(invoiceRow));
      root.appendChild(h(doc, 'div', { class: 'pt-table-wrap' }, [
        h(doc, 'table', { class: 'pt-table' }, [h(doc, 'thead', {}, [head]), body]),
      ]));
      root.appendChild(h(doc, 'p', { class: 'pt-total', text: `${tr.balance}: ${formatPiasters(totalBalance(), tr.egp)}` }));
    }

    if (ctx.canManage !== false) {
      root.appendChild(invoiceForm());
      root.appendChild(paymentForm());
    }
  }

  draw();
  refresh();
  return { refresh, get rows() { return state.rows; } };
}

export default { mount };
