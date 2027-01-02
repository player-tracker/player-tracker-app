// Small DOM toolkit for the core screens: elements, forms, empty states, refusals.
// No framework, no innerHTML for data (text goes through textContent).

/** Create an element. props: class, text, html (trusted static only), attrs, dataset, on*. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class' || key === 'className') el.className = value;
      else if (key === 'text') el.textContent = String(value);
      else if (key === 'dataset') Object.assign(el.dataset, value);
      else if (key === 'attrs') for (const [a, v] of Object.entries(value)) el.setAttribute(a, String(v));
      else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key in el) el[key] = value;
      else el.setAttribute(key, String(value));
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function frag(...children) {
  const f = document.createDocumentFragment();
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    f.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return f;
}

export function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function icon(name, size = 20) {
  const paths = {
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    team: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    player: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21v-2a7 7 0 0 1 14 0v2',
    court: 'M3 5h18v14H3zM3 12h18M12 5v14M9 5a4 4 0 0 0 0 7M15 19a4 4 0 0 0 0-7',
    whistle: 'M4 12a4 4 0 0 1 4-4h9l3-3v6l-3 3H8a4 4 0 0 1-4-4z',
    check: 'M4 12l5 5L20 6',
    chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    plus: 'M12 5v14M5 12h14',
    edit: 'M4 20h4L20 8l-4-4L4 16z',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    close: 'M6 6l12 12M18 6L6 18',
    chevron: 'M9 6l6 6-6 6',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    alert: 'M12 3l9 17H3zM12 9v5M12 17h.01',
    menu: 'M4 7h16M4 12h16M4 17h16',
    globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18',
    logout: 'M15 12H4M9 7l-5 5 5 5M14 4h5v16h-5',
    bell: 'M12 4a5 5 0 0 0-5 5v4l-2 3h14l-2-3V9a5 5 0 0 0-5-5zM9.5 19a2.5 2.5 0 0 0 5 0',
    wallet: 'M3 7h15a3 3 0 0 1 3 3v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7V6a2 2 0 0 1 2-2h11M17 13h.01',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', paths[name] || paths.grid);
  svg.append(p);
  return svg;
}

export function screenHeader({ title, subtitle, actions }) {
  return h(
    'header',
    { class: 'ptc-head' },
    h('div', { class: 'ptc-head-text' }, h('h1', { class: 'ptc-h1', text: title }), subtitle ? h('p', { class: 'ptc-sub', text: subtitle }) : null),
    actions ? h('div', { class: 'ptc-head-actions' }, actions) : null,
  );
}

export function card(...children) {
  return h('section', { class: 'ptc-card' }, ...children);
}

export function button(label, { kind = 'primary', onClick, iconName, type = 'button', disabled = false, title } = {}) {
  return h(
    'button',
    { class: `ptc-btn ptc-btn-${kind}`, type, onClick, disabled, title: title || label },
    iconName ? icon(iconName, 18) : null,
    h('span', { text: label }),
  );
}

export function iconButton(iconName, label, onClick, kind = 'ghost') {
  return h('button', { class: `ptc-iconbtn ptc-iconbtn-${kind}`, type: 'button', onClick, title: label, attrs: { 'aria-label': label } }, icon(iconName, 18));
}

export function field({ label, input, hint, error }) {
  return h(
    'label',
    { class: `ptc-field${error ? ' ptc-field-error' : ''}` },
    h('span', { class: 'ptc-label', text: label }),
    input,
    hint ? h('span', { class: 'ptc-hint', text: hint }) : null,
    error ? h('span', { class: 'ptc-fielderr', text: error }) : null,
  );
}

export function textInput({ value = '', placeholder = '', type = 'text', onInput, name, autofocus, min, max, step } = {}) {
  return h('input', {
    class: 'ptc-input',
    type,
    value,
    placeholder,
    name,
    autofocus,
    min,
    max,
    step,
    onInput: onInput ? (e) => onInput(e.target.value, e) : undefined,
  });
}

export function textArea({ value = '', placeholder = '', rows = 3, onInput } = {}) {
  return h('textarea', { class: 'ptc-input ptc-textarea', rows, placeholder, onInput: onInput ? (e) => onInput(e.target.value) : undefined }, value);
}

export function select({ options, value, onChange, name }) {
  const el = h('select', { class: 'ptc-input', name, onChange: onChange ? (e) => onChange(e.target.value, e) : undefined });
  for (const opt of options) {
    const o = h('option', { value: opt.value, text: opt.label });
    if (String(opt.value) === String(value ?? '')) o.selected = true;
    el.append(o);
  }
  return el;
}

export function emptyState({ title, body, actionLabel, onAction, iconName = 'chart' }) {
  return h(
    'div',
    { class: 'ptc-empty' },
    h('div', { class: 'ptc-empty-icon' }, icon(iconName, 28)),
    h('h3', { class: 'ptc-empty-title', text: title }),
    body ? h('p', { class: 'ptc-empty-body', text: body }) : null,
    actionLabel && onAction ? button(actionLabel, { onClick: onAction, iconName: 'plus' }) : null,
  );
}

export function skeleton(t) {
  return h('div', { class: 'ptc-skeleton', attrs: { role: 'status', 'aria-label': t('common.loading') } }, h('span', { class: 'ptc-sr', text: t('common.loading') }));
}

/** Inline banner for a server answer. Refusals are labelled as refusals. */
export function errorBanner({ t, err, text, onRetry, kind }) {
  const refusal = !!(err && err.isRefusal);
  const missing = !!(err && err.isMissingEndpoint);
  const tone = kind || (refusal ? 'refusal' : missing ? 'info' : 'error');
  return h(
    'div',
    { class: `ptc-banner ptc-banner-${tone}`, attrs: { role: 'alert' } },
    icon(refusal ? 'alert' : 'alert', 18),
    h(
      'div',
      { class: 'ptc-banner-body' },
      refusal ? h('strong', { class: 'ptc-banner-title', text: t('refusal.banner') }) : null,
      h('span', { class: 'ptc-banner-text', text: text || '' }),
      refusal ? h('span', { class: 'ptc-banner-hint', text: t('refusal.hint') }) : null,
      err && err.code && err.code !== 'error' ? h('code', { class: 'ptc-code', text: `${err.status || ''} ${err.code}`.trim() }) : null,
    ),
    onRetry ? button(t('common.retry'), { kind: 'ghost', onClick: onRetry }) : null,
  );
}

export function notice({ text, kind = 'info', onClose }) {
  return h(
    'div',
    { class: `ptc-banner ptc-banner-${kind}`, attrs: { role: 'status' } },
    icon('alert', 18),
    h('div', { class: 'ptc-banner-body' }, h('span', { class: 'ptc-banner-text', text })),
    onClose ? iconButton('close', 'close', onClose) : null,
  );
}

/**
 * A short confirmation.
 * Order of preference: the shell's toast host (so the product has one voice), then
 * inline next to the control that was pressed, then the module's floating host.
 */
export function toast(text, kind = 'ok', { anchor = null, ttl = 3800 } = {}) {
  // The shell's own toast host, if it gave us one. `ptc-toasts` is this module's floating
  // host, not the shell's, so it must not short-circuit the anchored path below.
  const shellHost = document.getElementById('pt-toasts') || window.PT?.toasts || null;
  if (shellHost) {
    const node = h('div', { class: `pt-toast pt-toast--${kind === 'bad' ? 'bad' : 'ok'}`, attrs: { role: 'status' } }, h('span', { text }));
    shellHost.append(node);
    setTimeout(() => node.remove(), ttl);
    return;
  }
  if (anchor && anchor.parentNode) {
    const node = h('span', { class: `ptc-toast-inline ptc-toast-inline-${kind}`, text, attrs: { role: 'status' } });
    anchor.insertAdjacentElement('afterend', node);
    let done = false;
    setTimeout(() => {
      done = true;
      node.remove();
    }, ttl);
    // A confirmation must outlive the refresh that follows a save. If the re-render takes
    // the anchor with it, the message moves to the floating host instead of vanishing:
    // a confirmation nobody sees is worse than none, because the coach presses save again.
    const rescue = setInterval(() => {
      if (done) {
        clearInterval(rescue);
        return;
      }
      if (node.isConnected) return;
      clearInterval(rescue);
      floatingHost().append(node);
    }, 150);
    return;
  }
  const node = h('div', { class: `pt-toast pt-toast-${kind}`, text, attrs: { role: 'status' } });
  floatingHost().append(node);
  setTimeout(() => node.remove(), ttl);
}

/** The floating toast host: on the body, so a screen re-render never wipes it. */
function floatingHost() {
  const existing = document.getElementById('ptc-toasts');
  if (existing) return existing;
  const el = h('div', { class: 'ptc-toasts', id: 'ptc-toasts' });
  document.body.append(el);
  return el;
}

/** Confirmation dialog. Resolves true when confirmed. */
export function confirmDialog({ title, body, confirmLabel, cancelLabel, danger = true }) {
  return new Promise((resolve) => {
    const close = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    const dialog = h(
      'dialog',
      { class: 'ptc-dialog' },
      h('h2', { class: 'ptc-dialog-title', text: title }),
      body ? h('p', { class: 'ptc-dialog-body', text: body }) : null,
      h(
        'div',
        { class: 'ptc-dialog-actions' },
        button(cancelLabel || 'إلغاء', { kind: 'ghost', onClick: () => close(false) }),
        button(confirmLabel || 'تأكيد', { kind: danger ? 'danger' : 'primary', onClick: () => close(true) }),
      ),
    );
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      close(false);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** A modal form. `build(close)` returns the body; submit runs `onSubmit(values)`; returns promise. */
export function formDialog({ title, build, onSubmit, submitLabel, cancelLabel }) {
  return new Promise((resolve) => {
    let busy = false;
    const errorHost = h('div', { class: 'ptc-dialog-error' });
    const finish = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    const submitBtn = button(submitLabel || 'حفظ', {
      kind: 'primary',
      onClick: async () => {
        if (busy) return;
        busy = true;
        clear(errorHost);
        try {
          const result = await onSubmit();
          if (result !== false) finish(true);
        } catch (err) {
          errorHost.append(err instanceof Node ? err : h('span', { text: String(err && err.message ? err.message : err) }));
        } finally {
          busy = false;
        }
      },
    });
    const form = h(
      'form',
      {
        class: 'ptc-form',
        onSubmit: (e) => {
          e.preventDefault();
          submitBtn.click();
        },
      },
      build(finish),
      errorHost,
      h('div', { class: 'ptc-dialog-actions' }, button(cancelLabel || 'إلغاء', { kind: 'ghost', onClick: () => finish(false) }), submitBtn),
    );
    const dialog = h('dialog', { class: 'ptc-dialog ptc-dialog-wide' }, h('h2', { class: 'ptc-dialog-title', text: title }), form);
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish(false);
    });
    document.body.append(dialog);
    dialog.showModal();
    const first = dialog.querySelector('input, select, textarea');
    if (first) first.focus();
  });
}

/** Segmented control (used for attendance status and 1-5 scores). */
export function segmented({ options, value, onChange, name }) {
  const group = h('div', { class: 'ptc-seg', attrs: { role: 'radiogroup', 'aria-label': name || '' } });
  for (const opt of options) {
    const active = String(opt.value) === String(value);
    group.append(
      h(
        'button',
        {
          type: 'button',
          class: `ptc-seg-btn${active ? ' is-active' : ''}${opt.tone ? ` is-${opt.tone}` : ''}`,
          attrs: { role: 'radio', 'aria-checked': active ? 'true' : 'false' },
          onClick: () => onChange(opt.value),
        },
        opt.label,
      ),
    );
  }
  return group;
}

export function pill(text, tone = 'neutral') {
  return h('span', { class: `ptc-pill ptc-pill-${tone}`, text });
}

export function statCard({ label, value, hint, tone }) {
  const valueNode = h('span', { class: 'ptc-stat-value' });
  if (value instanceof Node) valueNode.append(value);
  else valueNode.textContent = String(value);
  return h(
    'div',
    { class: `ptc-stat${tone ? ` ptc-stat-${tone}` : ''}` },
    h('span', { class: 'ptc-stat-label', text: label }),
    valueNode,
    hint ? h('span', { class: 'ptc-stat-hint', text: hint }) : null,
  );
}

/** Money for a tight KPI slot: latin digits, tabular, with the currency as a small unit. */
export function moneyKpi(piasters, locale = 'ar') {
  const wrap = h('span', { class: 'ptc-money-kpi' });
  if (piasters === null || piasters === undefined) {
    wrap.append(document.createTextNode('—'));
    return wrap;
  }
  const value = Math.round(Number(piasters) / 100);
  let text;
  try {
    text = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { maximumFractionDigits: 0 }).format(value);
  } catch {
    text = String(value);
  }
  wrap.append(
    h('span', { class: 'pt-num', attrs: { dir: 'ltr' }, text }),
    h('small', { class: 'ptc-money-unit', text: locale === 'ar' ? 'ج.م' : 'EGP' }),
  );
  return wrap;
}

/**
 * Eight-week trend. A week with no records (pct === null) is a dashed gap with a
 * dash, never a zero-height bar: "no data" and "0%" are different facts.
 */
export function trendBars(points, { aria = '', locale = 'ar', showValue = true } = {}) {
  const points_ = points || [];
  const root = h('div', { class: `pt-trend${points_.length < 8 ? ' is-short' : ''}`, attrs: { role: 'img', 'aria-label': aria } });
  for (const point of points_) {
    const missing = point.pct === null || point.pct === undefined;
    const col = h('div', { class: `pt-trend__col${missing ? ' is-missing' : ''}`, title: `${point.week}: ${missing ? '—' : `${point.pct}%`}` });
    if (showValue) col.append(h('span', { class: 'pt-trend__val', text: missing ? '—' : `${Math.round(point.pct)}%` }));
    const bar = h('div', { class: 'pt-trend__bar' });
    if (!missing) bar.append(h('i', { style: { height: `${Math.max(4, Math.min(100, point.pct))}%` } }));
    col.append(bar, h('span', { class: 'pt-trend__lbl', text: point.label || point.week }));
    root.append(col);
  }
  return root;
}

/**
 * A date field that shows the date in the app's own format, not the browser's.
 * <input type="date"> paints its value with the browser's locale (US month-first on most of our
 * phones), whatever lang the page carries, so an Arabic screen ended up reading 12/24/2026. The
 * native input still does the picking and the typing; a face element draws day/month/year over it
 * and steps aside while the field has focus, so nothing is lost when the coach types.
 */
export function dateInput({ value, onInput, locale = 'ar', name }) {
  let current = value || '';
  const input = h('input', {
    class: 'ptc-input',
    type: 'date',
    name,
    value: current,
    onInput: (event) => {
      current = event.target.value;
      paint();
      if (onInput) onInput(current, event);
    },
  });
  const face = h('span', { class: 'ptc-date-face', attrs: { 'aria-hidden': 'true' } });
  function paint() {
    // Intl wraps Arabic-formatted numbers in bidi marks; inside a date the slashes then jump, so the
    // face carries the digits alone and the direction comes from CSS.
    face.textContent = current
      ? fmtDate(current, locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/[\u200e\u200f\u061c]/g, '')
      : '';
  }
  paint();
  return h('span', { class: 'ptc-date' }, input, face);
}

export function timeInput({ value, onInput, name }) {
  let current = value || '';
  const input = h('input', {
    class: 'ptc-input',
    type: 'time',
    name,
    value: current,
    onInput: (event) => {
      current = event.target.value;
      paint();
      if (onInput) onInput(current, event);
    },
  });
  const face = h('span', { class: 'ptc-time-face', attrs: { 'aria-hidden': 'true' } });
  function paint() {
    // the app draws every other time as 24-hour HH:MM, so the field does too
    face.textContent = fmtTime(current);
  }
  paint();
  return h('span', { class: 'ptc-time' }, input, face);
}

export function debounce(fn, ms = 220) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

/** Today in the academy's calendar as YYYY-MM-DD (local time, not UTC). */
export function todayIso(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return todayIso(date);
}

export function fmtDate(iso, locale = 'ar', opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(iso);
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', opts).format(new Date(y, m - 1, d));
  } catch {
    return String(iso);
  }
}

/** Piasters to a currency string. The server sends integer piasters; we only format. */
export function egp(piasters, locale = 'ar') {
  const value = Number(piasters || 0) / 100;
  try {
    return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      style: 'currency',
      currency: 'EGP',
      maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
    }).format(value);
  } catch {
    return `${value} EGP`;
  }
}

export function fmtTime(value) {
  if (!value) return '';
  return String(value).slice(0, 5);
}

export function ageFrom(birthDate, today = new Date()) {
  if (!birthDate) return null;
  const [y, m, d] = String(birthDate).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  let age = today.getFullYear() - y;
  const beforeBirthday = today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age >= 0 && age < 120 ? age : null;
}

/** Focus-trap-free skip: move focus to the screen's heading after a render. */
export function focusHeading(root) {
  const heading = root.querySelector('h1');
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
}
