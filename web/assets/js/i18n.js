/* ==========================================================================
   i18n + formatting
   - Strings are colocated as {ar, en} pairs through T(ar, en) so a translation
     can never go missing at render time. Moving them to locale JSON later is a
     mechanical extraction keyed by screen.
   - Numbers: Latin digits in BOTH languages (Egyptian convention), tabular.
   - Money: piasters in, formatted out. Never floats in the data layer.
   ========================================================================== */
(function (PT) {
  'use strict';

  var AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  var EN_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var EN_MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var AR_DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
  var EN_DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var EN_DAYS_SHORT = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

  function lang() { return (PT.state && PT.state.lang) || 'ar'; }
  function isAR() { return lang() === 'ar'; }
  function T(ar, en) { return isAR() ? ar : en; }

  function toDate(v) {
    if (v instanceof Date) return v;
    if (typeof v === 'number') return new Date(v);
    var s = String(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T00:00:00');
    return new Date(s);
  }

  var numFmt = {};
  function nf(min, max) {
    var key = min + ':' + max;
    if (!numFmt[key]) {
      numFmt[key] = new Intl.NumberFormat(isAR() ? 'ar-EG-u-nu-latn' : 'en-GB', {
        minimumFractionDigits: min, maximumFractionDigits: max
      });
    }
    return numFmt[key];
  }

  var F = {
    lang: lang, isAR: isAR,
    /** integer with group separators */
    int: function (n) { return n === null || n === undefined || isNaN(n) ? '—' : nf(0, 0).format(n); },
    /** decimal with fixed places (default 1) */
    dec: function (n, d) { return n === null || n === undefined || isNaN(n) ? '—' : nf(d === undefined ? 1 : d, d === undefined ? 1 : d).format(n); },
    /** percentage from a 0..100 number */
    pct: function (n, d) { return n === null || n === undefined || isNaN(n) ? '—' : nf(d || 0, d || 0).format(n) + '%'; },
    /** money from piasters (integer). 125050 -> 1,250.50 */
    money: function (piasters, opts) {
      if (piasters === null || piasters === undefined) return '—';
      var v = piasters / 100;
      var s = nf(2, 2).format(v);
      if (opts && opts.bare) return s;
      return isAR() ? s + ' ج.م' : 'EGP ' + s;
    },
    /** compact money for tight KPI slots: 12,750 ج.م (drops piasters when .00) */
    moneyShort: function (piasters) {
      if (piasters === null || piasters === undefined) return '—';
      var v = piasters / 100;
      var s = (v % 1 === 0) ? nf(0, 0).format(v) : nf(2, 2).format(v);
      return isAR() ? s + ' ج.م' : 'EGP ' + s;
    },
    /** 2026-12-22 -> "22 ديسمبر 2026" / "22 Dec 2026" */
    date: function (v) {
      var d = toDate(v);
      if (isNaN(d)) return '—';
      return isAR()
        ? d.getDate() + ' ' + AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear()
        : d.getDate() + ' ' + EN_MONTHS_SHORT[d.getMonth()] + ' ' + d.getFullYear();
    },
    /** short: "22 ديسمبر" / "22 Dec" */
    dateShort: function (v) {
      var d = toDate(v);
      if (isNaN(d)) return '—';
      return isAR() ? d.getDate() + ' ' + AR_MONTHS[d.getMonth()] : d.getDate() + ' ' + EN_MONTHS_SHORT[d.getMonth()];
    },
    /** long: "الثلاثاء 22 ديسمبر 2026" / "Tue 22 Dec 2026" */
    dateLong: function (v) {
      var d = toDate(v);
      if (isNaN(d)) return '—';
      return isAR()
        ? AR_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear()
        : EN_DAYS_SHORT[d.getDay()] + ' ' + d.getDate() + ' ' + EN_MONTHS_SHORT[d.getMonth()] + ' ' + d.getFullYear();
    },
    weekday: function (v) { var d = toDate(v); return isAR() ? AR_DAYS[d.getDay()] : EN_DAYS[d.getDay()]; },
    /** "18:00" -> "6:00 م" / "6:00 PM" */
    time: function (hhmm) {
      if (!hhmm) return '—';
      var p = String(hhmm).split(':');
      var h = parseInt(p[0], 10), m = p[1] || '00';
      var suffix = h < 12 ? T('ص', 'AM') : T('م', 'PM');
      var h12 = h % 12; if (h12 === 0) h12 = 12;
      return h12 + ':' + m + ' ' + suffix;
    },
    /** "2026-12" -> "ديسمبر 2026" / "December 2026" */
    month: function (ym) {
      if (!ym) return '—';
      var p = String(ym).split('-');
      var mi = parseInt(p[1], 10) - 1;
      return (isAR() ? AR_MONTHS[mi] : EN_MONTHS[mi]) + ' ' + p[0];
    },
    /** age in years from a birth date, as of the demo "today" */
    age: function (birth, asOf) {
      if (!birth) return null;
      var b = toDate(birth), t = toDate(asOf || PT.TODAY);
      var a = t.getFullYear() - b.getFullYear();
      var m = t.getMonth() - b.getMonth();
      if (m < 0 || (m === 0 && t.getDate() < b.getDate())) a--;
      return a;
    },
    /** pluralised count: ar uses "3 لاعبين" style handled by caller-supplied words */
    count: function (n, arOne, arMany, enOne, enMany) {
      if (isAR()) return F.int(n) + ' ' + (n === 1 ? arOne : arMany);
      return F.int(n) + ' ' + (n === 1 ? enOne : enMany);
    },
    dash: function (v) { return (v === null || v === undefined || v === '') ? '—' : v; }
  };

  PT.i18n = { T: T, lang: lang, isAR: isAR, monthsAR: AR_MONTHS, monthsEN: EN_MONTHS, daysAR: AR_DAYS, daysEN: EN_DAYS };
  PT.fmt = F;
})(window.PT = window.PT || {});
