// POST /api/billing/webhook?provider=paymob&hmac=...
//
// Provider-neutral intake. The event is written once, keyed by the provider's
// own event id, and the payment is created in the same transaction, by
// billing_ingest_event. That function verifies the HMAC against a secret held
// only in the database, so this endpoint needs no service key and the
// signature cannot be forged by anyone holding the publishable key.
//
// A repeated delivery of the same event returns 200 with status "duplicate"
// and records no second payment. That is the whole point of the event id key.

const paymob = require('./adapters/paymob.js');

const PROVIDERS = { paymob };

module.exports = async function webhook(req, res, ctx) {
  const { supa, url, send, fail, readBody } = ctx;
  const providerName = (url.searchParams.get('provider') || 'paymob').toLowerCase();
  const adapter = PROVIDERS[providerName];
  if (!adapter) return fail(res, 400, 'unknown_provider', 'no adapter for this provider');

  const payload = await readBody(req);
  if (!payload || typeof payload !== 'object') return fail(res, 400, 'invalid_request', 'body must be JSON');

  const hmac = adapter.hmacFromRequest(url, req.headers);
  if (!hmac) return fail(res, 401, 'invalid_signature', 'missing signature');

  const r = await supa('/rest/v1/rpc/billing_ingest_event', {
    method: 'POST',
    body: { p_provider: providerName, p_payload: payload, p_hmac: hmac },
  });

  if (r.status >= 400) {
    const msg = r.data && typeof r.data === 'object' ? (r.data.message || '') : String(r.data || '');
    if (msg.includes('invalid_signature')) return fail(res, 401, 'invalid_signature', 'signature does not match');
    if (msg.includes('billing_not_configured')) {
      return fail(res, 503, 'billing_not_configured', 'no signing secret is configured for this provider');
    }
    if (msg.includes('unknown_provider')) return fail(res, 400, 'unknown_provider', 'no adapter for this provider');
    return ctx.dbError(res, r);
  }

  // 200 for everything the database accepted, including duplicates and events
  // that could not be matched: the provider must not retry those forever.
  const result = r.data || {};
  send(res, 200, {
    received: true,
    provider: providerName,
    status: result.status || 'received',
    event: result.event || null,
    amount_piasters: Number.isInteger(result.amount_piasters) ? result.amount_piasters : undefined,
    duplicate: result.status === 'duplicate',
  });
};
