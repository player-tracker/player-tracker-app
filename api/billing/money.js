// Money helpers. Money is an integer number of piasters everywhere:
// 350.00 EGP is 35000. No floats, no rounding of fractions, no currency strings.

const MAX_PIASTERS = 1000000000; // 10,000,000 EGP, a sanity ceiling for one row

function isPiasters(v) {
  return Number.isInteger(v) && v >= 0 && v <= MAX_PIASTERS;
}

// Strict parse of a decimal EGP string ("350", "350.5", "350.50") to piasters.
// String arithmetic only: no float multiplication.
function egpStringToPiasters(s) {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  const [whole, frac = ''] = t.split('.');
  const p = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return isPiasters(p) ? p : null;
}

function formatPiasters(p, currency) {
  if (!Number.isInteger(p)) throw new TypeError('piasters must be an integer');
  const sign = p < 0 ? '-' : '';
  const a = Math.abs(p);
  const whole = Math.trunc(a / 100);
  const frac = String(a % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}${currency ? ' ' + currency : ''}`;
}

module.exports = { isPiasters, egpStringToPiasters, formatPiasters, MAX_PIASTERS };
