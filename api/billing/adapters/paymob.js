// Paymob adapter, test flow only.
//
// What is implemented here is the documented shape of the integration, not a
// live one: the intention request body, the field order Paymob signs, and the
// mapping from its callback to our normalized event. Nothing in this file
// opens a socket. The HMAC is checked in the database against a secret that
// never leaves it (billing_ingest_event in 0006).
//
// Documented sources used:
//   transaction processed callback + HMAC order:
//   https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback
//   https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/transaction-callbacks
//
// The HMAC secret is read from the dashboard (Settings -> API Keys -> HMAC
// Secret) and stored once with billing_set_secret('paymob', ...). It is never
// in this repository and never in the browser.

const NAME = 'paymob';

// The canonical string, in Paymob's documented order, for a Transaction
// Processed (POST) callback. Missing values concatenate as an empty string and
// booleans as true/false, which is what JSON.stringify gives us.
const HMAC_FIELDS = [
  ['amount_cents'],
  ['created_at'],
  ['currency'],
  ['error_occured'],
  ['has_parent_transaction'],
  ['id'],
  ['integration_id'],
  ['is_3d_secure'],
  ['is_auth'],
  ['is_capture'],
  ['is_refunded'],
  ['is_standalone_payment'],
  ['is_voided'],
  ['order', 'id'],
  ['owner'],
  ['pending'],
  ['source_data', 'pan'],
  ['source_data', 'sub_type'],
  ['source_data', 'type'],
  ['success'],
];

function pick(obj, path) {
  let cur = obj;
  for (const key of path) {
    if (cur === null || cur === undefined) return '';
    cur = cur[key];
  }
  if (cur === null || cur === undefined) return '';
  return String(cur);
}

function canonicalString(payload) {
  const obj = payload && payload.obj ? payload.obj : payload || {};
  return HMAC_FIELDS.map((path) => pick(obj, path)).join('');
}

// The HMAC travels as a query parameter on the transaction callback.
function hmacFromRequest(url, headers) {
  const fromQuery = url.searchParams.get('hmac');
  if (fromQuery) return fromQuery;
  const h = headers || {};
  return h['x-paymob-hmac'] || h['x-billing-hmac'] || null;
}

// The intention body Paymob expects. Kept so the shape is documented and
// reviewable; the checkout stub never sends it.
function intentionBody({ amountPiasters, merchantOrderId, notificationUrl, redirectUrl }) {
  return {
    amount: amountPiasters, // Paymob works in piasters, same unit as ours
    currency: 'EGP',
    payment_methods: [],
    items: [],
    billing_data: {
      first_name: 'NA', last_name: 'NA', phone_number: 'NA',
      email: 'NA', street: 'NA', building: 'NA',
      floor: 'NA', apartment: 'NA', city: 'NA',
      state: 'NA', country: 'EG', postal_code: 'NA',
    },
    special_reference: merchantOrderId,
    merchant_order_id: merchantOrderId,
    notification_url: notificationUrl,
    redirection_url: redirectUrl,
  };
}

module.exports = { NAME, canonicalString, hmacFromRequest, intentionBody, HMAC_FIELDS };
