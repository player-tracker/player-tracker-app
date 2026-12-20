// POST /api/billing/checkout
//
// A checkout intent for one invoice. The amount is never taken from the
// browser: it is the live balance of the invoice, read from invoice_balances
// with the caller's own JWT.
//
// This is a stub. It records the intent and returns it. It does not talk to a
// payment provider, it holds no keys, and it cannot move money. The provider
// path is refused unless the deployment is explicitly in test mode, so a real
// key being dropped in later still cannot cause a live charge by accident.

const { isPiasters } = require('./money.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function providerMode() {
  const mode = process.env.BILLING_PROVIDER || 'stub';
  if (mode === 'stub') return { provider: 'stub', live: false };
  // any other provider requires test mode; live payments are switched off here
  if (process.env.BILLING_LIVE === 'true') return { provider: mode, live: true };
  return { provider: mode, live: false, blocked: 'live_payments_disabled' };
}

module.exports = async function createCheckout(req, res, ctx) {
  const { supa, token, send, fail, readBody } = ctx;
  const body = await readBody(req);
  if (!body || typeof body !== 'object') return fail(res, 400, 'invalid_request', 'body must be JSON');
  const invoiceId = body.invoice_id;
  if (typeof invoiceId !== 'string' || !UUID.test(invoiceId)) {
    return fail(res, 400, 'invalid_request', 'invoice_id must be a UUID');
  }

  const mode = providerMode();
  if (mode.blocked) {
    return fail(res, 501, mode.blocked, 'this deployment is not allowed to take live payments');
  }
  if (mode.provider !== 'stub' && process.env.BILLING_MODE !== 'test') {
    return fail(res, 501, 'live_payments_disabled', 'the provider adapter is only wired for its test flow');
  }

  // the balance is the amount, and RLS decides whether this caller may see it
  const bal = await supa(
    `/rest/v1/invoice_balances?id=eq.${encodeURIComponent(invoiceId)}&select=id,academy_id,player_id,month,amount_piasters,paid_piasters,balance_piasters`,
    { token },
  );
  if (bal.status >= 400) return ctx.dbError(res, bal);
  if (!Array.isArray(bal.data) || !bal.data.length) return fail(res, 404, 'not_found', 'invoice not found');
  const row = bal.data[0];
  const balance = row.balance_piasters;
  if (!isPiasters(balance)) return fail(res, 500, 'server_error', 'balance is not integer piasters');
  if (balance === 0) return fail(res, 400, 'invoice_settled', 'this invoice is already fully paid');

  // reuse an open intent for the same amount instead of stacking new ones
  const open = await supa(
    `/rest/v1/checkout_sessions?invoice_id=eq.${encodeURIComponent(invoiceId)}&status=eq.pending&amount_piasters=eq.${balance}&select=id,invoice_id,amount_piasters,provider,status,created_at,expires_at&order=created_at.desc&limit=1`,
    { token },
  );
  if (open.status < 400 && Array.isArray(open.data) && open.data.length) {
    const c = open.data[0];
    return send(res, 200, {
      checkout_id: c.id, invoice_id: c.invoice_id, amount_piasters: c.amount_piasters,
      currency: 'EGP', provider: c.provider, status: c.status,
      redirect_url: null, expires_at: c.expires_at, live: false, reused: true,
    });
  }

  const created = await supa('/rest/v1/checkout_sessions', {
    method: 'POST', token,
    body: {
      academy_id: row.academy_id,
      invoice_id: invoiceId,
      amount_piasters: balance,
      provider: mode.provider,
      status: 'pending',
    },
    headers: { Prefer: 'return=representation' },
  });
  if (created.status >= 400) {
    // the migration that adds checkout_sessions may not be applied yet; say so
    // plainly instead of answering 404 as if the invoice were missing
    const msg = created.data && typeof created.data === 'object' ? (created.data.message || '') : String(created.data || '');
    if (msg.includes('checkout_sessions') || (created.data && created.data.code === 'PGRST205')) {
      return fail(res, 503, 'billing_not_configured', 'billing tables are not installed on this database yet');
    }
    return ctx.dbError(res, created);
  }
  const c = Array.isArray(created.data) ? created.data[0] : created.data;
  send(res, 201, {
    checkout_id: c.id, invoice_id: c.invoice_id, amount_piasters: c.amount_piasters,
    currency: 'EGP', provider: c.provider, status: c.status,
    redirect_url: null, expires_at: c.expires_at, live: false, reused: false,
  });
};
