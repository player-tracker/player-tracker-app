// Core API client for the Player Tracker web app.
// One place for every request the core module makes. It never decides permissions:
// it forwards the caller's JWT and lets the database answer (see API-CONTRACTS.md).
// No dependencies, no build step: plain ES module.

/** Error thrown for every non-2xx answer from the API. */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message || code || 'request failed');
    this.name = 'ApiError';
    this.status = status;
    this.code = code || 'error';
    this.details = details;
  }

  /** The server refused this user (RLS / role). The UI shows the refusal, it never hides it. */
  get isRefusal() {
    return this.status === 403 || this.code === 'forbidden' || this.code === 'not_authorized' || this.code === '42501';
  }

  /** The documented endpoint does not exist on this API build yet. */
  get isMissingEndpoint() {
    return this.code === 'endpoint_not_available';
  }

  get isUnauthorized() {
    return this.status === 401;
  }
}

/** Error codes the client must handle explicitly (SCHEMA-AND-CONTRACTS.md section 7). */
export const KNOWN_CODES = [
  'plan_limit_teams',
  'plan_limit_players',
  'plan_limit_users',
  'payment_exceeds_invoice',
  'session_conflict',
  'not_authorized',
  '42501',
  'forbidden',
  'unauthorized',
  'not_found',
  'conflict',
  'invalid_request',
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Build a PostgREST-style query string. Values are passed through as given
 * (`eq.<id>`, `order=date.desc`, `select=*,session_parts(*)`), only percent-encoded.
 */
function qs(query) {
  if (!query) return '';
  const params = [];
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.push(`${encodeURIComponent(key)}=${encodePostgrest(value)}`);
  }
  return params.length ? `?${params.join('&')}` : '';
}

/**
 * PostgREST wants its operators, commas and parentheses unencoded
 * (`select=*,session_parts(*)`, `order=date.asc,start_at.asc`). Encode only what
 * would break the query string itself.
 */
function encodePostgrest(value) {
  return String(value)
    .replace(/%/g, '%25')
    .replace(/&/g, '%26')
    .replace(/#/g, '%23')
    .replace(/\+/g, '%2B')
    .replace(/ /g, '%20');
}

export function isUuid(value) {
  return typeof value === 'string' && UUID.test(value);
}

/**
 * @param {object} options
 * @param {string} [options.baseUrl] absolute API base, '' for same origin
 * @param {() => string|null} [options.getToken] current user JWT
 * @param {typeof fetch} [options.fetchImpl]
 * @param {(err: ApiError) => void} [options.onUnauthorized]
 */
export function createApi({ baseUrl = '', getToken = () => null, fetchImpl = globalThis.fetch, onUnauthorized, timeoutMs = 45000 } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('createApi needs a fetch implementation');

  async function request(method, path, { body, query, prefer } = {}) {
    const token = getToken();
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    if (prefer) headers.prefer = prefer;

    const url = `${baseUrl}${path}${qs(query)}`;
    // A read that never answers leaves the screen on its skeleton for ever, so give up and let the
    // screen offer a retry. Writes are not cut off: the server may still be saving them.
    const abort = method === 'GET' ? new AbortController() : null;
    const timer = abort ? setTimeout(() => abort.abort(), timeoutMs) : null;
    let res;
    let text = '';
    try {
      res = await fetchImpl(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: abort?.signal,
      });
      if (res.status !== 204) text = await res.text();
    } catch (cause) {
      throw new ApiError(0, 'network_error', cause && cause.message ? cause.message : 'network error');
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 204) return null;

    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!res.ok) {
      const payload = data && typeof data === 'object' ? data : {};
      const code = payload.error || payload.code || `http_${res.status}`;
      const message = payload.message || (typeof data === 'string' ? data : '');
      const err = new ApiError(res.status, String(code), message, payload.details);
      if (err.isUnauthorized && onUnauthorized) onUnauthorized(err);
      throw err;
    }
    return data;
  }

  const list = (resource, query) => request('GET', `/api/${resource}`, { query: query || { select: '*' } });
  const create = (resource, body) => request('POST', `/api/${resource}`, { body });
  const read = (resource, id) => request('GET', `/api/${resource}/${id}`, { query: { select: '*' } });
  const update = (resource, id, patch) => request('PATCH', `/api/${resource}/${id}`, { body: patch });
  const remove = (resource, id) => request('DELETE', `/api/${resource}/${id}`);

  return {
    baseUrl,
    request,
    // the shell's current token: a caller that has to fetch a document outside the JSON
    // helpers (a PDF, an export) needs the same Authorization header the helpers use.
    getToken,

    // ---- academy context -------------------------------------------------
    me: () => request('GET', '/api/me'),
    plans: () => request('GET', '/api/plans'),
    health: () => request('GET', '/api/health'),

    // ---- teams -----------------------------------------------------------
    teams: {
      list: (query) => list('teams', query || { select: '*', order: 'name.asc' }),
      get: (id) => read('teams', id),
      create: (input) => create('teams', pick(input, ['name', 'age_group', 'branch_id'])),
      update: (id, patch) => update('teams', id, pick(patch, ['name', 'age_group', 'branch_id'])),
      remove: (id) => remove('teams', id),
    },

    // ---- branches --------------------------------------------------------
    // The places the academy runs from. A team belongs to at most one, and to none until the
    // coach says where it trains.
    branches: {
      list: (query) => list('branches', query || { select: '*', order: 'name.asc' }),
      create: (input) => create('branches', pick(input, ['name', 'address', 'phone', 'note', 'active'])),
      update: (id, patch) => update('branches', id, pick(patch, ['name', 'address', 'phone', 'note', 'active'])),
      remove: (id) => remove('branches', id),
    },

    // ---- players ---------------------------------------------------------
    players: {
      list: (query) => list('players', query || { select: '*', order: 'name.asc' }),
      byTeam: (teamId) =>
        list('players', { select: '*', team_id: `eq.${teamId}`, order: 'name.asc' }),
      get: (id) => read('players', id),
      create: (input) =>
        create('players', pick(input, ['team_id', 'name', 'birth_date', 'position', 'jersey', 'guardian_name', 'guardian_phone', 'active', 'height_cm', 'weight_kg', 'gender'])),
      update: (id, patch) =>
        update('players', id, pick(patch, ['team_id', 'name', 'birth_date', 'position', 'jersey', 'guardian_name', 'guardian_phone', 'active', 'height_cm', 'weight_kg', 'gender'])),
      remove: (id) => remove('players', id),
      /** The growth series, newest first: a coach measures twice a season to see the change. */
      /** Federation height check for every player: {player_id, age_group, min_height_cm, delta_cm, status}. */
      heightStatus: () => request('GET', '/api/players/height-status'),
      measurements: (playerId, limit = 20) =>
        list('player_measurements', { select: '*', player_id: `eq.${playerId}`, order: 'measured_at.desc', limit }),
    },

    // ---- courts ----------------------------------------------------------
    // A team's fixed weekly rhythm, and the two calls that act on it: generate the season and look
    // for two teams sharing one court at one time.
    schedules: {
      list: (query) => list('mova_schedules', query || { select: '*', order: 'created_at.asc' }),
      create: (input) => create('mova_schedules', pick(input, [
        'team_id', 'weekdays', 'start_time', 'duration_minutes', 'season_start', 'season_end', 'court_id', 'active',
      ])),
      update: (id, patch) => update('mova_schedules', id, pick(patch, [
        'weekdays', 'start_time', 'duration_minutes', 'season_start', 'season_end', 'court_id', 'active',
      ])),
      remove: (id) => remove('mova_schedules', id),
      generate: (scheduleId) => request('POST', '/api/schedule/generate', { body: { schedule_id: scheduleId } }),
      edit: (input) => request('POST', '/api/schedule/edit', { body: input }),
      cancel: (input) => request('POST', '/api/schedule/cancel', { body: input }),
      postpone: (input) => request('POST', '/api/schedule/postpone', { body: input }),
      makeup: (input) => request('POST', '/api/schedule/makeup', { body: input }),
      clashes: (from, to) => request('GET', '/api/schedule/clashes', { query: { from, to } }),
    },
    // days the engine must not schedule: the coach adds them once, generation skips them
    holidays: {
      list: (query) => list('holidays', query || { select: '*', order: 'day.asc' }),
      create: (input) => create('holidays', pick(input, ['day', 'name'])),
      remove: (id) => remove('holidays', id),
    },

    courts: {
      list: (query) => list('courts', query || { select: '*', order: 'name.asc' }),
      create: (input) => create('courts', pick(input, ['name'])),
      update: (id, patch) => update('courts', id, pick(patch, ['name'])),
      remove: (id) => remove('courts', id),
    },

    // ---- trainings (sessions) -------------------------------------------
    trainings: {
      // Parts come back nested, which the API already supports:
      // GET /api/trainings?select=*,session_parts(*)&date=gte.<from>&date=lte.<to>
      list: (query) =>
        list('trainings', query || { select: '*,session_parts(*)', order: 'date.asc,start_at.asc' }),
      inRange: (from, to, extra) =>
        list('trainings', {
          select: '*,session_parts(*)',
          date: `gte.${from}`,
          ...(to ? { and: `(date.lte.${to})` } : {}),
          order: 'date.asc,start_at.asc',
          ...extra,
        }),
      forTeam: (teamId) =>
        list('trainings', { select: '*,session_parts(*)', team_id: `eq.${teamId}`, order: 'date.desc,start_at.desc' }),
      get: (id) => read('trainings', id),
      create: (input) =>
        create('trainings', pick(input, ['team_id', 'court_id', 'coach_id', 'date', 'start_at', 'end_at', 'title', 'kind', 'objectives', 'plan_notes'])),
      update: (id, patch) =>
        update('trainings', id, pick(patch, ['team_id', 'court_id', 'coach_id', 'date', 'start_at', 'end_at', 'title', 'kind', 'objectives', 'plan_notes'])),
      remove: (id) => remove('trainings', id),
    },

    // ---- session parts ---------------------------------------------------
    // Documented in API-CONTRACTS.md as a generic resource (the table exists and is
    // protected by RLS). If this build's server has not mapped it yet the call throws
    // ApiError with code `endpoint_not_available` and the screen says so.
    parts: {
      list: (sessionId) => list('session_parts', { select: '*', session_id: `eq.${sessionId}`, order: 'position.asc' }),
      create: (input) =>
        create('session_parts', pick(input, [
          'session_id', 'name', 'minutes', 'position',
          'category', 'skill', 'sets', 'reps', 'rest_seconds', 'intensity', 'coach_note', 'media_note',
          'drawing', 'rating', 'video_url',
        ])),
      update: (id, patch) =>
        update('session_parts', id, pick(patch, [
          'name', 'minutes', 'position',
          'category', 'skill', 'sets', 'reps', 'rest_seconds', 'intensity', 'coach_note', 'media_note',
          'drawing', 'rating', 'video_url',
        ])),
      remove: (id) => remove('session_parts', id),
    },

    // ---- attendance ------------------------------------------------------
    attendance: {
      list: (query) => list('attendance', query || { select: '*', order: 'created_at.asc' }),
      bySession: (sessionId) =>
        list('attendance', { select: '*', session_id: `eq.${sessionId}`, order: 'created_at.asc' }),
      create: (input) => create('attendance', pick(input, ['session_id', 'player_id', 'status', 'note'])),
      update: (id, patch) => update('attendance', id, pick(patch, ['status', 'note'])),
      remove: (id) => remove('attendance', id),
      /** POST /api/attendance/bulk — documented in API-CONTRACTS.md, server route pending. */
      bulk: (sessionId, records) => request('POST', '/api/attendance/bulk', { body: { session_id: sessionId, records } }),
    },

    // ---- evaluations -----------------------------------------------------
    evaluations: {
      list: (query) => list('evaluations', query || { select: '*', order: 'date.desc' }),
      byPlayer: (playerId, limit = 50) =>
        list('evaluations', { select: '*', player_id: `eq.${playerId}`, order: 'date.desc', limit }),
      byTeam: (teamId, limit = 100) =>
        list('evaluations', { select: '*', team_id: `eq.${teamId}`, order: 'date.desc', limit }),
      create: (input) =>
        create('evaluations', pick(input, EVALUATION_FIELDS)),
      update: (id, patch) => update('evaluations', id, pick(patch, EVALUATION_FIELDS)),
      remove: (id) => remove('evaluations', id),
    },

    // ---- dashboard -------------------------------------------------------
    /** GET /api/dashboard — documented in API-CONTRACTS.md, server route pending. */
    dashboard: () => request('GET', '/api/dashboard'),
  };
}

export const EVALUATION_FIELDS = [
  'player_id',
  'team_id',
  'coach_id',
  'date',
  'shooting',
  'dribbling',
  'passing',
  'defense',
  'rebounding',
  'fitness',
  'decision_making',
  'discipline',
  'behaviour',
  'note',
];

/** Copy only the listed keys that are present, so a screen cannot leak stray fields. */
function pick(input, keys) {
  const out = {};
  if (!input) return out;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(input, key)) out[key] = input[key];
  }
  return out;
}
