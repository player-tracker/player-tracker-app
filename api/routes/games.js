// Mount for the games and reports module.
//
// api/server.js loads every file in api/routes that exports register(api), so
// the module attaches without touching server.js. The router itself lives in
// web/modules/games/server/routes.mjs and is ESM; it is imported once, lazily,
// and every handler delegates to it.
//
//   web/modules/games/server/routes.mjs   the logic (tested by the module tests)
//   api/routes/games.js                   this adapter (the mount point)

const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROUTER = pathToFileURL(path.join(__dirname, '../../web/modules/games/server/routes.mjs')).href;

let routerPromise = null;

function router(api) {
  if (!routerPromise) {
    routerPromise = import(ROUTER).then((m) => m.createGamesRouter({
      supa: (p, opts) => api.supa(p, opts),
    }));
  }
  return routerPromise;
}

function handler(api) {
  return async function handle(ctx) {
    const { req, res, token, url } = ctx;
    if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') {
      url.body = await api.readBody(req);
      if (url.body === null) return api.fail(res, 400, 'invalid_request', 'body must be JSON');
    }
    const route = await router(api);
    const out = await route({ method: req.method, url, token });
    if (!out) return api.fail(res, 404, 'not_found', 'unknown route');
    if (out.raw !== undefined) {
      res.writeHead(out.status, {
        'access-control-allow-origin': process.env.PT_WEB_ORIGIN || '*',
        ...(out.headers || {}),
      });
      return res.end(out.raw);
    }
    return api.send(res, out.status, out.body);
  };
}

function register(api) {
  const h = handler(api);
  const routes = [
    ['get', '/api/matches'],
    ['post', '/api/matches'],
    ['get', '/api/matches/upcoming'],
    ['get', '/api/matches/:id'],
    ['patch', '/api/matches/:id'],
    ['delete', '/api/matches/:id'],
    ['post', '/api/matches/:id/finalize'],
    ['get', '/api/match_stats'],
    ['post', '/api/match_stats'],
    ['patch', '/api/match_stats/:id'],
    ['delete', '/api/match_stats/:id'],
    ['get', '/api/game_periods'],
    ['post', '/api/game_periods'],
    ['patch', '/api/game_periods/:id'],
    ['delete', '/api/game_periods/:id'],
    ['get', '/api/reports/player/:id'],
    ['get', '/api/reports/team/:id'],
    ['get', '/api/reports/attendance'],
    ['get', '/api/audit'],
  ];
  for (const [method, p] of routes) api[method](p, h);
}

module.exports = { register };
