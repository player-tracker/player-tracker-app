# Adding endpoints without touching server.js

`server.js` loads every `routes/*.js` file at startup and calls its `register(api)`. Create one file per module and you never edit the server.

## The exact file to write

`routes/games.js` (or `routes/billing.js`, `routes/core.js`):

```js
module.exports = function register(api) {
  api.get('/api/games/:id', async ({ params, token, res }) => {
    const r = await api.supa(`/rest/v1/games?id=eq.${params.id}&select=*`, { token });
    if (r.status >= 400) return api.fail(res, r.status, 'error', 'query failed');
    if (!r.data.length) return api.fail(res, 404, 'not_found', 'not found');
    api.send(res, 200, r.data[0]);
  });

  api.post('/api/games/:id/finalize', async ({ params, token, res, req }) => {
    const body = await api.readBody(req);
    // ... your logic, always through api.supa with the caller's token so RLS applies
    api.send(res, 200, { ok: true });
  });
};
```

## What `api` gives you

| Member | Use |
|---|---|
| `api.get/post/patch/put/delete(path, handler)` | register a route; `:name` captures a param |
| `api.supa(path, {method, token, body, headers})` | call PostgREST as the caller; never strips the JWT |
| `api.readBody(req)` | parse the JSON body |
| `api.send(res, status, body)` | JSON response |
| `api.fail(res, status, code, message)` | error in the documented shape |
| `api.academyOf(token)` | the caller's academy id (from membership, never from the body) |
| `api.TABLES` | API resource name to table name |

## Rules

1. Every query goes through `api.supa` with the caller's token. Never bypass row level security.
2. Never read a secret. There is no service key in this service by design.
3. Add the endpoint to `API-CONTRACTS.md` in the same commit.
4. Add a test in `tests/` that fails without your route.
