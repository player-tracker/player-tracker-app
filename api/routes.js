// Feature route modules: billing (P4), the parent portal (P5) and the reports.
// server.js calls this once per request, before the generic resource router.
// Returns true when the path belongs to this file, whether or not the answer
// was a success, so the shared router never answers twice.
//
// The API never decides permissions: every read and write below goes to the
// database with the caller's own JWT, and row level security answers it.

const billing = require('./billing/routes.js');
const parent = require('./parent/routes.js');

// Reports (player, team, attendance, practice plan, audit) live in the games module's own
// router: it owns the documents and the box-score math. It is an ES module, so it is loaded once
// on the first report request, and only `reports` is routed to it. The plain tables the app reads
// (games, trainings, session_parts, ...) stay on the generic resource router in server.js.
let gamesRoute = null;
async function reportsRouter(ctx) {
  if (!gamesRoute) {
    const mod = await import('../web/modules/games/server/routes.mjs');
    gamesRoute = mod.createGamesRouter({ supa: ctx.supa });
  }
  return gamesRoute;
}

async function answerReports(req, res, ctx) {
  const route = await reportsRouter(ctx);
  const handled = await route({ method: req.method, url: ctx.url, token: ctx.token });
  if (!handled) return false;
  if (handled.raw) {
    // a document (PDF) rather than JSON: write the bytes with the headers the router chose
    res.writeHead(handled.status, { ...ctx.CORS, ...(handled.headers || {}) });
    res.end(handled.raw);
  } else {
    ctx.send(res, handled.status, handled.body, handled.headers || {});
  }
  return true;
}

module.exports = async function featureRoutes(req, res, ctx) {
  const parts = ctx.parts || [];
  if (parts[0] !== 'api' || !parts[1]) return false;

  if (parts[1] === 'reports') {
    try {
      return await answerReports(req, res, ctx);
    } catch (e) {
      if (!res.headersSent) ctx.fail(res, 500, 'server_error', e.message);
      return true;
    }
  }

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
