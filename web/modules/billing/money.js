// Client-side money helpers. Same rule as the server: integer piasters only,
// 350.00 EGP is 35000, and no float arithmetic anywhere on a money value.

export function formatPiasters(p, currencyLabel) {
  if (!Number.isInteger(p)) throw new TypeError('piasters must be an integer');
  const sign = p < 0 ? '-' : '';
  const a = Math.abs(p);
  const whole = Math.trunc(a / 100);
  const frac = String(a % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}${currencyLabel ? ' ' + currencyLabel : ''}`;
}

// Strict: digits, optional one or two decimals. String arithmetic, no floats.
export function egpToPiasters(text) {
  if (typeof text !== 'string') return null;
  const v = text.trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(v)) return null;
  const [whole, frac = ''] = v.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}

export function piastersToEgpInput(p) {
  if (!Number.isInteger(p)) return '';
  return `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, '0')}`;
}
