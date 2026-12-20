// Audit log view. The database policy allows the academy owner only; the
// screen shows what the API returns and never fakes the scoping itself.

import { h, textCell, formatStamp } from './dom.mjs';

function label(t, prefix, value) {
  const key = prefix + '.' + value;
  const out = t(key);
  return out === key ? value : out;
}

export async function renderAudit(shell) {
  const t = shell.t;
  const wrap = h('section', { class: 'panel' });
  wrap.append(h('div', { class: 'panel-head' }, h('h1', {}, t('nav.audit'))));

  let data;
  try {
    data = await shell.api.request('/api/audit?limit=100');
  } catch (err) {
    wrap.append(h('p', { class: 'msg msg-err' },
      err.status === 403 ? t('msg.ownerOnly') : t('msg.error', { message: err.message })));
    return wrap;
  }

  const rows = (data && data.rows) || [];
  if (!rows.length) {
    wrap.append(h('p', { class: 'muted' }, t('msg.emptyAudit')));
    return wrap;
  }

  const table = h('table', { class: 'grid' },
    h('thead', {}, h('tr', {},
      h('th', {}, t('col.when')),
      h('th', {}, t('col.action')),
      h('th', {}, t('col.entity')),
      h('th', {}, t('col.id')),
    )),
  );
  const body = h('tbody');
  for (const r of rows) {
    body.append(h('tr', {},
      h('td', {}, h('bdi', { dir: 'ltr' }, formatStamp(r.created_at))),
      textCell(label(t, 'audit', r.action)),
      textCell(label(t, 'entity', r.entity)),
      h('td', { class: 'mono' }, h('bdi', { dir: 'ltr' }, String(r.entity_id || '—').slice(0, 8))),
    ));
  }
  table.append(body);
  wrap.append(h('div', { class: 'table-wrap' }, table));
  return wrap;
}
