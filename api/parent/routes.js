// The parent portal: read-only, and scoped to the caller's own children.
// There is no write route here, and no route that takes an academy id.
// A request for another family's child is answered with 404, the same answer
// as for a child that does not exist.

const q = require('./queries.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async function parentRoutes(req, res, ctx) {
  const { parts, token, supa, send, fail, dbError } = ctx;
  if (!token) return fail(res, 401, 'unauthorized', 'sign in required');

  if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed', 'the parent portal is read-only');

  // /api/parent/children
  if (parts.length === 3 && parts[2] === 'children') {
    const r = await q.children(supa, token);
    if (r.error) return dbError(res, r.error);
    // one envelope for every /api/parent/* route: an object with named keys, never a bare array,
    // so a shape surprise cannot take the whole screen down (see API-CONTRACTS.md).
    return send(res, 200, { children: r.data, count: r.data.length });
  }

  // /api/parent/children/:id
  if (parts.length === 4 && parts[2] === 'children') {
    if (!UUID.test(parts[3])) return fail(res, 400, 'invalid_request', 'id must be a UUID');
    const r = await q.child(supa, token, parts[3]);
    if (r.error) return dbError(res, r.error);
    if (r.notFound) return fail(res, 404, 'not_found', 'not found');
    return send(res, 200, r.data);
  }

  // /api/parent/invoices
  if (parts.length === 3 && parts[2] === 'invoices') {
    const r = await q.invoices(supa, token);
    if (r.error) return dbError(res, r.error);
    return send(res, 200, { invoices: r.data, totals: r.totals });
  }

  // /api/parent/payments
  if (parts.length === 3 && parts[2] === 'payments') {
    const r = await q.payments(supa, token);
    if (r.error) return dbError(res, r.error);
    return send(res, 200, { payments: r.data, count: r.data.length });
  }

  fail(res, 404, 'not_found', 'unknown route');
};
