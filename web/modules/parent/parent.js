// Parent portal. Framework-free, read only.
//
// The screen shows what the API returns and nothing more. It never asks for an
// academy, never lists other children, and has no form: the isolation is
// enforced by the API and the database, not by hiding elements here.

import { t } from './i18n.js';
import { formatPiasters } from '../billing/money.js';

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

async function call(ctx, path) {
  try {
    const res = await ctx.api(path);
    if (!res || res.ok === false) return { ok: false, code: (res && res.error) || 'default' };
    return { ok: true, data: res.data };
  } catch (e) {
    return { ok: false, code: 'default', message: String(e && e.message ? e.message : e) };
  }
}

export function mount(el, ctx) {
  const doc = el.ownerDocument;
  const tr = t(ctx.locale);
  const state = { children: [], childId: null, detail: null, invoices: null, payments: null, error: null, busy: true };

  el.textContent = '';
  const root = h(doc, 'section', { class: 'pt-parent', dir: ctx.locale === 'ar' ? 'rtl' : 'ltr' });
  el.appendChild(root);

  async function loadChild(id) {
    state.childId = id;
    state.busy = true;
    draw();
    const r = await call(ctx, `/api/parent/children/${encodeURIComponent(id)}`);
    state.busy = false;
    if (!r.ok || !r.data || !r.data.child) {
      state.error = tr.noData;
      state.detail = null;
    } else {
      state.error = null;
      state.detail = r.data;
    }
    draw();
  }

  async function load() {
    state.busy = true;
    draw();
    const kids = await call(ctx, '/api/parent/children');
    if (!kids.ok) {
      state.busy = false;
      state.error = tr.noData;
      draw();
      return;
    }
    // the published envelope is {children, count}; a bare list still renders so
    // a shape surprise during the transition costs nothing
    const raw = kids.data;
    state.children = Array.isArray(raw) ? raw : ((raw && raw.children) || []);
    if (!state.children.length) {
      state.busy = false;
      draw();
      return;
    }

    const [inv, pay] = await Promise.all([
      call(ctx, '/api/parent/invoices'),
      call(ctx, '/api/parent/payments'),
    ]);
    state.invoices = inv.ok && inv.data ? inv.data : null;
    state.payments = pay.ok && pay.data
      ? (Array.isArray(pay.data) ? pay.data : (pay.data.payments || []))
      : null;
    state.busy = false;
    await loadChild(state.children[0].id);
  }

  function table(headers, rows, emptyText) {
    if (!rows.length) return h(doc, 'p', { class: 'pt-muted', text: emptyText || tr.noData });
    const head = h(doc, 'tr', {}, headers.map((x) => h(doc, 'th', { text: x })));
    const body = h(doc, 'tbody', {}, rows);
    return h(doc, 'div', { class: 'pt-table-wrap' }, [
      h(doc, 'table', { class: 'pt-table' }, [h(doc, 'thead', {}, [head]), body]),
    ]);
  }

  function childPicker() {
    if (state.children.length < 2) return null;
    return h(doc, 'div', { class: 'pt-child-picker' }, state.children.map((c) =>
      h(doc, 'button', {
        type: 'button',
        class: c.id === state.childId ? 'pt-chip pt-chip-active' : 'pt-chip',
        text: c.name,
        onclick: () => { loadChild(c.id); },
      })));
  }

  function header(d) {
    const c = d.child;
    const parts = [h(doc, 'h2', { text: c.name })];
    if (c.team) {
      parts.push(h(doc, 'p', { class: 'pt-subtitle', text: `${tr.team}: ${c.team.name || ''} ${c.team.age_group || ''}`.trim() }));
    }
    const chips = [];
    if (Number.isInteger(c.jersey)) chips.push(`${tr.jersey}: ${c.jersey}`);
    if (c.position) chips.push(`${tr.position}: ${c.position}`);
    if (chips.length) parts.push(h(doc, 'p', { class: 'pt-muted', text: chips.join(' · ') }));
    const s = d.summary || {};
    parts.push(h(doc, 'p', { class: 'pt-summary' }, [
      h(doc, 'span', { class: 'pt-chip', text: `${tr.present}: ${s.present || 0}` }),
      h(doc, 'span', { class: 'pt-chip', text: `${tr.absent}: ${s.absent || 0}` }),
      h(doc, 'span', { class: 'pt-chip', text: `${tr.late}: ${s.late || 0}` }),
      h(doc, 'span', { class: 'pt-chip', text: `${tr.excused}: ${s.excused || 0}` }),
    ]));
    return h(doc, 'div', { class: 'pt-card' }, parts);
  }

  function attendanceSection(d) {
    const rows = (d.attendance || []).map((a) => h(doc, 'tr', {}, [
      h(doc, 'td', { text: a.date || '' }),
      h(doc, 'td', { text: a.title || '' }),
      h(doc, 'td', { text: tr[a.status] || a.status }),
    ]));
    return h(doc, 'div', { class: 'pt-card' }, [
      h(doc, 'h3', { text: tr.attendance }),
      table([tr.date, tr.training, tr.attendance], rows),
    ]);
  }

  function evaluationsSection(d) {
    const rows = (d.evaluations || []).map((e) => {
      const scores = Object.keys(tr.criteria)
        .filter((k) => Number.isInteger(e[k]))
        .map((k) => `${tr.criteria[k]} ${e[k]}`)
        .join(' · ');
      return h(doc, 'tr', {}, [
        h(doc, 'td', { text: e.date || '' }),
        h(doc, 'td', { text: scores }),
        h(doc, 'td', { text: e.note || '' }),
      ]);
    });
    return h(doc, 'div', { class: 'pt-card' }, [
      h(doc, 'h3', { text: tr.evaluations }),
      table([tr.date, '', ''], rows),
    ]);
  }

  function trainingSection(d) {
    const rows = (d.trainings || []).map((s) => {
      const parts = (s.parts || []).map((p) => `${p.name} ${p.minutes} ${tr.minutes}`).join(' · ');
      return h(doc, 'tr', {}, [
        h(doc, 'td', { text: s.date || '' }),
        h(doc, 'td', { text: s.title || '' }),
        h(doc, 'td', { text: s.court || '' }),
        h(doc, 'td', { text: parts }),
      ]);
    });
    return h(doc, 'div', { class: 'pt-card' }, [
      h(doc, 'h3', { text: tr.training }),
      table([tr.date, '', '', ''], rows),
    ]);
  }

  function matchesSection(d) {
    const rows = (d.matches || []).map((m) => {
      const stats = m.my_stats
        ? Object.keys(tr.stats)
            .filter((k) => Number.isInteger(m.my_stats[k]))
            .map((k) => `${tr.stats[k]} ${m.my_stats[k]}`)
            .join(' · ')
        : '';
      return h(doc, 'tr', {}, [
        h(doc, 'td', { text: m.date || '' }),
        h(doc, 'td', { text: m.opponent || '' }),
        h(doc, 'td', { text: `${m.our_score} - ${m.their_score}` }),
        h(doc, 'td', { text: stats }),
      ]);
    });
    return h(doc, 'div', { class: 'pt-card' }, [
      h(doc, 'h3', { text: tr.matches }),
      table([tr.date, '', tr.score, tr.myStats], rows),
    ]);
  }

  function moneySection() {
    const inv = state.invoices;
    const pay = state.payments;
    const cards = [];

    if (inv) {
      const invRows = Array.isArray(inv) ? inv : (inv.invoices || []);
      const rows = invRows.map((i) => h(doc, 'tr', {}, [
        h(doc, 'td', { text: i.month || '' }),
        h(doc, 'td', { text: i.player_name || '' }),
        h(doc, 'td', { text: formatPiasters(i.amount_piasters, tr.egp) }),
        h(doc, 'td', { text: formatPiasters(i.paid_piasters, tr.egp) }),
        h(doc, 'td', { text: formatPiasters(i.balance_piasters, tr.egp) }),
      ]));
      const totals = inv.totals || {};
      cards.push(h(doc, 'div', { class: 'pt-card' }, [
        h(doc, 'h3', { text: tr.invoices }),
        table([tr.month, '', tr.amount, tr.paid, tr.balance], rows),
        h(doc, 'p', { class: 'pt-total', text: `${tr.balance}: ${formatPiasters(totals.balance_piasters || 0, tr.egp)}` }),
      ]));
    }

    if (pay) {
      const rows = pay.map((p) => h(doc, 'tr', {}, [
        h(doc, 'td', { text: p.date || '' }),
        h(doc, 'td', { text: p.month || '' }),
        h(doc, 'td', { text: formatPiasters(p.amount_piasters, tr.egp) }),
        h(doc, 'td', { text: tr[p.method] || p.method || '' }),
        h(doc, 'td', { text: p.reference || '' }),
      ]));
      cards.push(h(doc, 'div', { class: 'pt-card' }, [
        h(doc, 'h3', { text: tr.payments }),
        table([tr.date, tr.month, tr.amount, tr.method, tr.reference], rows),
      ]));
    }

    return cards;
  }

  // a missing or unexpected key degrades one card, never the screen: a parent
  // staring at a blank portal calls the coach
  function safe(build, fallback) {
    try {
      const out = build();
      return out === undefined ? fallback : out;
    } catch (e) {
      return h(doc, 'div', { class: 'pt-card' }, [h(doc, 'p', { class: 'pt-muted', text: tr.noData })]);
    }
  }

  function draw() {
    root.textContent = '';
    root.appendChild(h(doc, 'h2', { text: tr.title }));
    root.appendChild(h(doc, 'p', { class: 'pt-subtitle', text: tr.subtitle }));
    root.appendChild(h(doc, 'p', { class: 'pt-muted', text: tr.readOnly }));

    if (state.error) root.appendChild(h(doc, 'p', { class: 'pt-error', text: state.error }));
    if (state.busy) {
      root.appendChild(h(doc, 'p', { text: tr.loading }));
      return;
    }
    if (!state.children.length) {
      root.appendChild(h(doc, 'p', { text: tr.noChildren }));
      return;
    }

    const picker = childPicker();
    if (picker) root.appendChild(picker);

    if (state.detail) {
      for (const build of [
        () => header(state.detail),
        () => attendanceSection(state.detail),
        () => evaluationsSection(state.detail),
        () => trainingSection(state.detail),
        () => matchesSection(state.detail),
      ]) {
        const node = safe(build);
        if (node) root.appendChild(node);
      }
    }
    const money = safe(() => moneySection(), []);
    for (const card of (Array.isArray(money) ? money : [money])) if (card) root.appendChild(card);
  }

  draw();
  load();
  return { refresh: load, get state() { return state; } };
}

export default { mount };
