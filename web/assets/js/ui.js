/* ==========================================================================
   UI kit — icons + the small render helpers every screen shares.
   All output is HTML strings; screens compose them. No framework, no build.
   ========================================================================== */
(function (PT) {
  'use strict';
  var F = PT.fmt;

  /* --------------------------------- icons -------------------------------- */
  var P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    star: '<path d="m12 3 2.7 5.9 6.3.7-4.7 4.3 1.3 6.1L12 17l-5.6 3 1.3-6.1L3 9.6l6.3-.7z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18"/>',
    trophy: '<path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/>',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.2"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H10a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V10a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronStart: '<path d="m14 6-6 6 6 6"/>',
    chevronEnd: '<path d="m10 6 6 6-6 6"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    download: '<path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M4 21h16"/>',
    print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 17h12v4H6z"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    alert: '<path d="M12 3 2 21h20z"/><path d="M12 9v5M12 17.5v.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pin: '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    shield: '<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    phone: '<path d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
    message: '<path d="M21 12a8 8 0 0 1-8 8H8l-5 3 1.5-5A8 8 0 1 1 21 12z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/><path d="M5.6 5.6c3.4 2.4 3.4 10.4 0 12.8M18.4 5.6c-3.4 2.4-3.4 10.4 0 12.8"/>',
    trendUp: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'
  };

  function icon(name, cls) {
    var d = P[name] || P.info;
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }

  /* -------------------------------- helpers ------------------------------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/);
    return (parts[0] || '').slice(0, 1) + (parts[1] ? parts[1].slice(0, 1) : '');
  }
  function avatar(name, size, tone) {
    return '<span class="pt-avatar ' + (size ? 'pt-avatar--' + size : '') + (tone ? ' pt-avatar--' + tone : '') + '">' + esc(initials(name)) + '</span>';
  }
  function badge(label, tone) {
    return '<span class="pt-badge' + (tone ? ' pt-badge--' + tone : '') + '">' + (tone ? '<span class="pt-badge__dot"></span>' : '') + esc(label) + '</span>';
  }
  /** money for a tight KPI slot: number + small currency, never wraps mid-number */
  function moneyKpi(piasters) {
    if (piasters == null) return '—';
    var v = piasters / 100;
    var s = new Intl.NumberFormat(F.isAR() ? 'ar-EG-u-nu-latn' : 'en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.round(v));
    return '<span class="pt-num" style="white-space:nowrap">' + s + '</span><small style="font-size:12px;font-weight:600;color:var(--pt-muted);margin-inline-start:4px">' + (F.isAR() ? 'ج.م' : 'EGP') + '</small>';
  }
  function kpi(label, value, meta, tone) {
    return '<div class="pt-kpi' + (tone ? ' pt-kpi--' + tone : '') + '">' +
      '<span class="pt-kpi__label">' + esc(label) + '</span>' +
      '<span class="pt-kpi__value">' + value + '</span>' +
      (meta ? '<span class="pt-kpi__meta">' + meta + '</span>' : '') + '</div>';
  }
  function bar(pct, tone, big) {
    var p = Math.max(0, Math.min(100, pct || 0));
    return '<div class="pt-bar' + (big ? ' pt-bar--lg' : '') + '" role="presentation"><div class="pt-bar__fill' + (tone ? ' pt-bar__fill--' + tone : '') + '" style="width:' + p + '%"></div></div>';
  }
  function empty(title, text, action) {
    return '<div class="pt-empty"><span class="pt-empty__art">' + icon('clipboard') + '</span>' +
      '<span class="pt-empty__title">' + esc(title) + '</span>' +
      '<span class="pt-empty__text">' + esc(text) + '</span>' +
      (action ? action : '') + '</div>';
  }
  function card(title, body, opts) {
    opts = opts || {};
    return '<section class="pt-card' + (opts.flush ? ' pt-card--flush' : '') + '">' +
      (title ? '<header class="pt-card__head"><h2 class="pt-truncate">' + esc(title) + '</h2>' +
        (opts.action || '') + '</header>' : '') +
      (opts.flush ? body : '<div class="pt-card__body">' + body + '</div>') +
      (opts.foot || '') + '</section>';
  }
  function sectionHead(title, action) {
    return '<div class="pt-section-head"><h2>' + esc(title) + '</h2><span class="pt-spacer"></span>' + (action || '') + '</div>';
  }

  /* status vocabulary shared by screens */
  var STATUS = {
    present: { ar: 'حاضر', en: 'Present', tone: 'ok' },
    late: { ar: 'متأخر', en: 'Late', tone: 'warn' },
    excused: { ar: 'بعذر', en: 'Excused', tone: 'info' },
    absent: { ar: 'غائب', en: 'Absent', tone: 'bad' },
    unmarked: { ar: 'لم يُسجّل', en: 'Not marked', tone: '' },
    paid: { ar: 'مدفوعة', en: 'Paid', tone: 'ok' },
    partial: { ar: 'مدفوعة جزئيًا', en: 'Part paid', tone: 'warn' },
    overdue: { ar: 'متأخرة', en: 'Overdue', tone: 'bad' },
    unpaid: { ar: 'غير مدفوعة', en: 'Unpaid', tone: '' },
    final: { ar: 'منتهية', en: 'Final', tone: 'ok' },
    scheduled: { ar: 'مقررة', en: 'Scheduled', tone: 'info' },
    canceled: { ar: 'ملغاة', en: 'Canceled', tone: '' },
    active: { ar: 'نشط', en: 'Active', tone: 'ok' },
    pending: { ar: 'بانتظار الموافقة', en: 'Pending', tone: 'warn' },
    inactive: { ar: 'موقوف', en: 'Inactive', tone: '' },
    today: { ar: 'اليوم', en: 'Today', tone: 'brand' },
    done: { ar: 'انتهت', en: 'Done', tone: '' },
    upcoming: { ar: 'قادمة', en: 'Upcoming', tone: 'info' }
  };
  function statusBadge(key) {
    var s = STATUS[key] || { ar: key, en: key, tone: '' };
    return badge(F.isAR() ? s.ar : s.en, s.tone);
  }
  function statusLabel(key) {
    var s = STATUS[key] || { ar: key, en: key };
    return F.isAR() ? s.ar : s.en;
  }

  /* ------------------------------- charts --------------------------------- */
  /** line chart: points [{label,value}], y domain fixed 0..100 by default */
  function lineChart(points, opts) {
    opts = opts || {};
    var w = opts.width || 520, h = opts.height || 160;
    var padL = 6, padR = 6, padT = 12, padB = 22;
    var max = opts.max || 100, min = opts.min || 0;
    var n = points.length;
    var stepX = n > 1 ? (w - padL - padR) / (n - 1) : 0;
    var y = function (v) { return padT + (h - padT - padB) * (1 - (v - min) / (max - min)); };
    var pts = points.map(function (p, i) { return { x: padL + i * stepX, y: y(p.value), p: p }; });
    var d = pts.map(function (q, i) { return (i ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1); }).join(' ');
    var area = d + ' L' + pts[pts.length - 1].x.toFixed(1) + ' ' + (h - padB) + ' L' + pts[0].x.toFixed(1) + ' ' + (h - padB) + ' Z';
    var grid = [0, 25, 50, 75, 100].map(function (v) {
      var gy = padT + (h - padT - padB) * (1 - v / 100);
      return '<line class="grid" x1="0" y1="' + gy.toFixed(1) + '" x2="' + w + '" y2="' + gy.toFixed(1) + '"/>';
    }).join('');
    var dots = pts.map(function (q) { return '<circle class="dot" cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="3.2"/>'; }).join('');
    var labels = pts.map(function (q, i) {
      if (i % (opts.every || 1) !== 0 && i !== pts.length - 1) return '';
      return '<text class="axis" x="' + q.x.toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle">' + esc(q.p.label) + '</text>';
    }).join('');
    return '<svg class="pt-chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(opts.aria || '') + '" preserveAspectRatio="none">' +
      grid + '<path class="area" d="' + area + '"/><path class="line" d="' + d + '"/>' + dots + labels + '</svg>';
  }

  /** horizontal criteria bars 1..5 */
  function criteriaBars(criteria, scores, scaleLabels) {
    return criteria.map(function (c) {
      var v = scores[c.key];
      var pct = v == null ? 0 : (v / 5) * 100;
      var tone = v == null ? '' : (v >= 4 ? 'ok' : v >= 3 ? '' : v >= 2 ? 'warn' : 'bad');
      return '<div class="pt-crit" title="' + esc(scaleLabels && v ? scaleLabels[v - 1] : '') + '">' +
        '<span class="pt-crit__label">' + esc(F.isAR() ? c.ar : c.en) + '</span>' +
        bar(pct, tone) +
        '<span class="pt-crit__val">' + (v == null ? '—' : F.dec(v, 0)) + '</span>' +
        '</div>';
    }).join('');
  }

  /* -------------------------------- modal --------------------------------- */
  var modalEl = null;
  function modal(title, bodyHtml, footHtml) {
    closeModal();
    var wrap = document.createElement('div');
    wrap.className = 'pt-modal';
    wrap.innerHTML = '<div class="pt-modal__scrim" data-action="modal-close"></div>' +
      '<div class="pt-modal__panel" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<header class="pt-modal__head"><h2 class="pt-truncate">' + esc(title) + '</h2><span class="pt-spacer"></span>' +
      '<button class="pt-btn pt-btn--icon pt-btn--ghost pt-btn--sm" data-action="modal-close" aria-label="' + esc(F.isAR() ? 'إغلاق' : 'Close') + '">' + icon('close') + '</button></header>' +
      '<div class="pt-modal__body">' + bodyHtml + '</div>' +
      (footHtml ? '<div class="pt-modal__foot">' + footHtml + '</div>' : '') +
      '</div>';
    document.body.appendChild(wrap);
    document.body.classList.add('pt-noscroll');
    modalEl = wrap;
    var focusable = wrap.querySelector('input,select,textarea,button');
    if (focusable) focusable.focus();
    return wrap;
  }
  function closeModal() {
    if (modalEl && modalEl.parentNode) modalEl.parentNode.removeChild(modalEl);
    modalEl = null;
    document.body.classList.remove('pt-noscroll');
  }
  function isModalOpen() { return !!modalEl; }

  /* -------------------------------- toast --------------------------------- */
  var toastTimer = null;
  function toast(msg, tone) {
    var host = document.querySelector('.pt-toasts');
    if (!host) {
      host = document.createElement('div');
      host.className = 'pt-toasts';
      host.setAttribute('role', 'status');
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    host.innerHTML = '<div class="pt-toast' + (tone === 'bad' ? ' pt-toast--bad' : '') + '">' +
      icon(tone === 'bad' ? 'alert' : 'checkCircle') + '<span>' + esc(msg) + '</span></div>';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { host.innerHTML = ''; }, 3200);
  }

  /** a / b with bidi isolation so RTL never reorders the two numbers */
  function ratio(a, b) {
    return '<span dir="ltr" style="direction:ltr;unicode-bidi:isolate;display:inline-block">' + a + ' / ' + b + '</span>';
  }

  /** responsive HTML bar chart — no SVG scaling, legible at 360px and 1440px */
  function trendBars(points, opts) {
    opts = opts || {};
    var max = opts.max || 100;
    return '<div class="pt-trend" role="img" aria-label="' + esc(opts.aria || '') + '">' + points.map(function (p, i) {
      var h = Math.max(4, Math.round((p.value / max) * 88));
      return '<div class="pt-trend__col' + (i === points.length - 1 ? ' pt-trend__col--last' : '') + '" title="' + esc(p.label + ': ' + p.value) + '">' +
        '<span class="pt-trend__val">' + (opts.showValue === false ? '' : esc(p.value)) + '</span>' +
        '<div class="pt-trend__bar"><i style="height:' + h + '%"></i></div>' +
        '<span class="pt-trend__lbl">' + esc(p.label) + '</span></div>';
    }).join('') + '</div>';
  }

  /** tiny bars for a trend inside a profile card */
  function sparkline(points, max) {
    var m = max || 5;
    return '<div class="pt-spark" role="img">' + points.map(function (p) {
      return '<div class="pt-spark__bar" style="height:' + Math.max(4, Math.round((p.value / m) * 100)) + '%" title="' + esc(p.label + ': ' + p.value) + '"></div>';
    }).join('') + '</div>';
  }

  PT.ui = {
    icon: icon, esc: esc, initials: initials, avatar: avatar, badge: badge, kpi: kpi, bar: bar,
    empty: empty, card: card, sectionHead: sectionHead, statusBadge: statusBadge, statusLabel: statusLabel,
    lineChart: lineChart, criteriaBars: criteriaBars, modal: modal, closeModal: closeModal, isModalOpen: isModalOpen,
    toast: toast, STATUS: STATUS, ratio: ratio, trendBars: trendBars, sparkline: sparkline, moneyKpi: moneyKpi
  };
})(window.PT = window.PT || {});
