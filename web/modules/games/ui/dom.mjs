// Tiny DOM helpers. No framework: the module must drop into any shell.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** A number cell: 0 is "0", null is "not available" (never a zero). */
export function numCell(value, t, { suffix = '', className = '' } = {}) {
  if (value === null || value === undefined || value === '') {
    return h('td', { class: `num na ${className}`.trim(), title: t('msg.notAvailable') }, t('msg.notAvailable'));
  }
  return h('td', { class: `num ${className}`.trim() }, h('bdi', { dir: 'ltr' }, `${value}${suffix}`));
}

export function textCell(value, attrs = {}) {
  if (value === null || value === undefined || value === '') return h('td', attrs, '—');
  return h('td', attrs, value);
}

export function statusTag(status, t) {
  return h('span', { class: `tag status-${status}` }, t('status.' + status));
}

export function resultTag(result, t) {
  if (!result) return h('span', { class: 'muted' }, '—');
  return h('span', { class: `tag result-${result}` }, t('result.' + result));
}

export function message(node, kind, text) {
  clear(node);
  if (!text) return;
  node.className = `msg msg-${kind}`;
  node.append(text);
}

export function formatStamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
