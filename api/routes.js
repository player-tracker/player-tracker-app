// Feature route modules: billing (P4) and the parent portal (P5).
// server.js calls this once per request, before the generic resource router.
// Returns true when the path belongs to this file, whether or not the answer
// was a success, so the shared router never answers twice.
//
// The API never decides permissions. Every read and write below goes to the
// database with the caller's own JWT, and row level security answers it.

const billing = require('./billing/routes.js');
const parent = require('./parent/routes.js');

module.exports = async function featureRoutes(req, res, ctx) {
  const parts = ctx.parts || [];
  if (parts[0] !== 'api' || !parts[1]) return false;

  const owns = parts[1] === 'billing' || parts[1] === 'invoice_balances' || parts[1] === 'parent';
  if (!owns) return false;

  try {
    if (parts[1] === 'parent') await parent(req, res, ctx);
    else await billing(req, res, ctx);
  } catch (e) {
    if (!res.headersSent) ctx.fail(res, 500, 'server_error', e.message);
  }
  return true;
};
