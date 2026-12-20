// Billing routes. Money is integer piasters; the database owns every money rule.

const createCheckout = require('./checkout.js');
const webhook = require('./webhook.js');

// only these query parameters are forwarded to PostgREST
const BALANCE_PARAMS = ['select', 'order', 'limit', 'offset', 'id', 'player_id', 'month', 'academy_id'];
const EVENT_PARAMS = ['select', 'order', 'limit', 'offset', 'id', 'status', 'type', 'invoice_id'];

function pickParams(url, allowed) {
  const out = [];
  for (const [k, v] of url.searchParams.entries()) {
    if (allowed.includes(k)) out.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  }
  return out.length ? '?' + out.join('&') : '';
}

module.exports = async function billingRoutes(req, res, ctx) {
  const { parts, url, token, supa, send, fail } = ctx;
  const sub = parts[1];

  // the webhook is called by the provider, with no user JWT
  if (sub === 'billing' && parts[2] === 'webhook' && parts.length === 3) {
    if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed', req.method);
    return webhook(req, res, ctx);
  }

  if (!token) return fail(res, 401, 'unauthorized', 'sign in required');

  if (sub === 'billing' && parts[2] === 'checkout' && parts.length === 3) {
    if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed', req.method);
    return createCheckout(req, res, ctx);
  }

  // read the invoices with their balances; never compute a balance in the client
  if (sub === 'invoice_balances' && parts.length === 2) {
    if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed', req.method);
    const qs = pickParams(url, BALANCE_PARAMS);
    const r = await supa(`/rest/v1/invoice_balances${qs || '?select=*'}`, { token });
    if (r.status >= 400) return ctx.dbError(res, r);
    return send(res, 200, r.data);
  }

  if (sub === 'billing' && parts[2] === 'events' && parts.length === 3) {
    if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed', req.method);
    const qs = pickParams(url, EVENT_PARAMS);
    const r = await supa(`/rest/v1/billing_events${qs || '?select=*&order=received_at.desc&limit=100'}`, { token });
    if (r.status >= 400) return ctx.dbError(res, r);
    return send(res, 200, r.data);
  }

  if (sub === 'billing' && parts[2] === 'checkouts' && parts.length === 3) {
    if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed', req.method);
    const r = await supa('/rest/v1/checkout_sessions?select=*&order=created_at.desc&limit=100', { token });
    if (r.status >= 400) return ctx.dbError(res, r);
    return send(res, 200, r.data);
  }

  fail(res, 404, 'not_found', 'unknown route');
};
