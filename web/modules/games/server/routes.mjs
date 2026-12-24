// Games and reports router.
//
// This file is mounted into the API service; it is not a service of its own.
// It never decides permissions: every read and write is made with the caller's
// JWT, so row level security answers it. The router only computes the parts the
// database does not: the box score math, the score check on finalize, the
// report documents and the CSV/PDF source data.
//
// Mount (owner of the API service):
//   const { createGamesRouter } = await import('./web/modules/games/server/routes.mjs');
//   const gamesRoute = createGamesRouter({ supa });
//   // before the generic resource handlers:
//   const handled = await gamesRoute({ method: req.method, url, token });
//   if (handled) return send(res, handled.status, handled.body);

import { validateLine } from '../core/formulas.mjs';
import { reportCsv } from '../core/csv.mjs';
import { makeT } from '../core/i18n.mjs';
import { buildPlayerReport, buildTeamReport, buildAttendanceReport } from '../core/reports.mjs';
import { PARTS, INTENSITIES, label as taxLabel } from '../../core/models/practice.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-fA-F-]{36}$/;

const STAT_COLUMNS = [
  'minutes', 'fgm', 'fga', 'three_pm', 'three_pa', 'ftm', 'fta',
  'off_reb', 'def_reb', 'assists', 'steals', 'blocks', 'turnovers', 'fouls',
];

/** The database stores 'final'; the product wording is "finished". Accept both
 *  at the API and store the database value. */
export function normalizeMatchStatus(status) {
  if (status === undefined || status === null || status === '') return undefined;
  if (status === 'finished') return 'final';
  if (status === 'final' || status === 'scheduled' || status === 'cancelled') return status;
  return null; // caller turns this into a 400
}

function err(status, error, message, details) {
  return { status, body: { error, message, ...(details ? { details } : {}) } };
}

function mapDbError(r, fallback = 'error') {
  const data = r && r.data;
  const msg = typeof data === 'object' && data ? (data.message || data.error_description || '') : String(data || '');
  const known = [
    'plan_limit_teams', 'plan_limit_players', 'plan_limit_users', 'payment_exceeds_invoice',
    'invoice_academy_mismatch', 'session_conflict', 'not_authorized',
    'pro_required', 'player_not_on_game_team', 'period_total_mismatch',
  ];
  for (const k of known) if (msg.includes(k)) return err(400, k, msg);
  if (r.status === 401) return err(401, 'unauthorized', 'sign in required');
  if (r.status === 403 || /row-level security|permission denied/i.test(msg)) return err(403, 'forbidden', 'not allowed for this user');
  if (r.status === 404) return err(404, 'not_found', 'not found');
  if (r.status === 409 || /duplicate key|already exists/i.test(msg)) return err(409, 'conflict', msg);
  if (/violates check constraint/i.test(msg)) return err(400, 'invalid_stat_line', msg);
  return err(r.status >= 400 ? r.status : 500, fallback, msg || 'request failed');
}

function cleanDates(search) {
  const from = search.get('from');
  const to = search.get('to');
  return {
    from: from && DATE.test(from) ? from : null,
    to: to && DATE.test(to) ? to : null,
  };
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export function createGamesRouter({ supa, now = () => new Date() }) {
  async function get(path, token) {
    return supa(path, { token });
  }

  async function write(path, token, method, body, prefer = 'return=representation') {
    return supa(path, { method, token, body, headers: { Prefer: prefer } });
  }

  async function membership(token) {
    const r = await get('/rest/v1/members?select=academy_id,role&limit=1', token);
    if (r.status >= 400 || !Array.isArray(r.data) || !r.data.length) return null;
    return r.data[0];
  }

  async function academyName(token) {
    const r = await get('/rest/v1/academies?select=name&limit=1', token);
    if (r.status >= 400 || !Array.isArray(r.data) || !r.data.length) return null;
    return r.data[0].name;
  }

  async function statsForGames(gameIds, token) {
    if (!gameIds.length) return { status: 200, data: [] };
    const out = [];
    for (const ids of chunk(gameIds, 80)) {
      const r = await get(`/rest/v1/game_stats?select=*&game_id=in.(${ids.join(',')})`, token);
      if (r.status >= 400) return r;
      out.push(...(r.data || []));
    }
    return { status: 200, data: out };
  }

  async function periodsForGames(gameIds, token) {
    if (!gameIds.length) return { status: 200, data: [] };
    const out = [];
    for (const ids of chunk(gameIds, 80)) {
      const r = await get(`/rest/v1/game_periods?select=*&game_id=in.(${ids.join(',')})&order=period.asc`, token);
      if (r.status >= 400) return r;
      out.push(...(r.data || []));
    }
    return { status: 200, data: out };
  }

  async function attendanceForSessions(sessionIds, token) {
    if (!sessionIds.length) return { status: 200, data: [] };
    const out = [];
    for (const ids of chunk(sessionIds, 80)) {
      const r = await get(`/rest/v1/attendance?select=session_id,player_id,status&session_id=in.(${ids.join(',')})`, token);
      if (r.status >= 400) return r;
      out.push(...(r.data || []));
    }
    return { status: 200, data: out };
  }

  // ---------- matches ----------

  async function listMatches(url, token) {
    const qs = url.search && url.search.length > 1 ? url.search : '?select=*&order=date.desc';
    const r = await get(`/rest/v1/games${qs}`, token);
    if (r.status >= 400) return mapDbError(r);
    return { status: 200, body: r.data };
  }

  /** Upcoming fixtures for the dashboard: scheduled matches from today on, in
   *  the same row shape as /api/matches plus the team name. */
  async function upcomingMatches(url, token) {
    const limitRaw = Number(url.searchParams.get('limit'));
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 50) : 5;
    const today = now().toISOString().slice(0, 10);
    const teamId = url.searchParams.get('team_id');
    let path = `/rest/v1/games?select=*&status=eq.scheduled&date=gte.${today}&order=date.asc&limit=${limit}`;
    if (teamId) path += `&team_id=eq.${encodeURIComponent(teamId)}`;
    const r = await get(path, token);
    if (r.status >= 400) return mapDbError(r);
    const rows = r.data || [];
    const tr = await get('/rest/v1/teams?select=id,name', token);
    const names = new Map((tr.status < 400 ? tr.data || [] : []).map((t) => [t.id, t.name]));
    return {
      status: 200,
      body: rows.map((m) => ({
        id: m.id,
        team_id: m.team_id,
        team_name: names.get(m.team_id) || null,
        date: m.date,
        opponent: m.opponent,
        our_score: m.our_score,
        their_score: m.their_score,
        status: m.status,
      })),
    };
  }

  async function createMatch(url, token) {
    const m = await membership(token);
    if (!m) return err(403, 'forbidden', 'no academy membership');
    const raw = url.body || {};
    const status = normalizeMatchStatus(raw.status === undefined ? 'scheduled' : raw.status);
    if (status === null) return err(400, 'invalid_status', 'status must be scheduled, finished or cancelled');
    if (!raw.team_id) return err(400, 'invalid_request', 'team_id is required');
    if (!raw.date || !DATE.test(String(raw.date))) return err(400, 'invalid_request', 'date must be YYYY-MM-DD');
    if (!raw.opponent || !String(raw.opponent).trim()) return err(400, 'invalid_request', 'opponent is required');
    const body = {
      academy_id: m.academy_id,
      team_id: raw.team_id,
      date: raw.date,
      opponent: String(raw.opponent).trim(),
      our_score: Number.isFinite(Number(raw.our_score)) ? Number(raw.our_score) : 0,
      their_score: Number.isFinite(Number(raw.their_score)) ? Number(raw.their_score) : 0,
      status,
    };
    if (body.our_score < 0 || body.their_score < 0) return err(400, 'invalid_request', 'scores cannot be negative');
    const r = await write('/rest/v1/games', token, 'POST', body);
    if (r.status >= 400) return mapDbError(r);
    return { status: 201, body: r.data[0] };
  }

  async function patchMatch(id, url, token) {
    const raw = url.body || {};
    const patch = {};
    for (const k of ['team_id', 'date', 'opponent']) if (raw[k] !== undefined) patch[k] = raw[k];
    for (const k of ['our_score', 'their_score']) if (raw[k] !== undefined) patch[k] = Number(raw[k]);
    if (raw.status !== undefined) {
      const status = normalizeMatchStatus(raw.status);
      if (status === null) return err(400, 'invalid_status', 'status must be scheduled, finished or cancelled');
      patch.status = status;
    }
    if (!Object.keys(patch).length) return err(400, 'invalid_request', 'nothing to update');
    const r = await write(`/rest/v1/games?id=eq.${encodeURIComponent(id)}`, token, 'PATCH', patch);
    if (r.status >= 400) return mapDbError(r);
    if (!r.data || !r.data.length) return err(404, 'not_found', 'not found');
    return { status: 200, body: r.data[0] };
  }

  async function deleteMatch(id, token) {
    // PostgREST answers 204 even when a policy removed the row from the delete
    // set, so ask for the deleted rows back: an empty answer is a refused
    // delete, not a success.
    const r = await write(`/rest/v1/games?id=eq.${encodeURIComponent(id)}`, token, 'DELETE');
    if (r.status >= 400) return mapDbError(r);
    if (!Array.isArray(r.data) || !r.data.length) {
      const still = await get(`/rest/v1/games?select=id&id=eq.${encodeURIComponent(id)}`, token);
      if (still.status < 400 && Array.isArray(still.data) && still.data.length) {
        return err(403, 'forbidden', 'not allowed to delete this match');
      }
      return err(404, 'not_found', 'match not found');
    }
    return { status: 204, body: null };
  }

  async function finalizeMatch(id, token) {
    const g = await get(`/rest/v1/games?select=*&id=eq.${encodeURIComponent(id)}`, token);
    if (g.status >= 400) return mapDbError(g);
    if (!g.data || !g.data.length) return err(404, 'not_found', 'match not found');
    const match = g.data[0];
    if (match.status === 'cancelled') return err(409, 'match_cancelled', 'a cancelled match cannot be finalized');

    const s = await get(`/rest/v1/game_stats?select=*&game_id=eq.${encodeURIComponent(id)}`, token);
    if (s.status >= 400) return mapDbError(s);
    const lines = s.data || [];
    const boxTotal = lines.reduce((sum, l) => sum + 2 * Number(l.fgm || 0) + Number(l.three_pm || 0) + Number(l.ftm || 0), 0);
    const teamTotal = Number(match.our_score || 0);

    const periods = await periodsForGame(id, token);
    if (periods.error) return periods.error;
    if (periods.rows.length) {
      const ourPeriods = periods.rows.reduce((sum, p) => sum + Number(p.our_score || 0), 0);
      const theirPeriods = periods.rows.reduce((sum, p) => sum + Number(p.their_score || 0), 0);
      if (ourPeriods !== teamTotal || theirPeriods !== Number(match.their_score || 0)) {
        return err(400, 'period_total_mismatch',
          `quarters add up to ${ourPeriods}-${theirPeriods}, the match is ${teamTotal}-${match.their_score}`,
          { our_total: ourPeriods, their_total: theirPeriods, our_score: teamTotal, their_score: Number(match.their_score || 0), periods: periods.rows.length });
      }
    }

    if (boxTotal !== teamTotal) {
      return err(400, 'score_mismatch',
        `team total ${teamTotal} does not match the box score total ${boxTotal}`,
        { our_score: teamTotal, box_total: boxTotal, difference: teamTotal - boxTotal, lines: lines.length });
    }

    if (match.status === 'final') {
      return { status: 200, body: { match, box_total: boxTotal, already_final: true, pts_check: 'ok' } };
    }

    const r = await write(`/rest/v1/games?id=eq.${encodeURIComponent(id)}`, token, 'PATCH', { status: 'final' });
    if (r.status >= 400) return mapDbError(r);
    if (!r.data || !r.data.length) return err(404, 'not_found', 'match not found');
    return { status: 200, body: { match: r.data[0], box_total: boxTotal, already_final: false, pts_check: 'ok' } };
  }

  // ---------- box score lines ----------

  async function listLines(url, token) {
    const qs = url.search && url.search.length > 1 ? url.search : '?select=*';
    const r = await get(`/rest/v1/game_stats${qs}`, token);
    if (r.status >= 400) return mapDbError(r);
    return { status: 200, body: r.data };
  }

  async function createLine(url, token) {
    const m = await membership(token);
    if (!m) return err(403, 'forbidden', 'no academy membership');
    const raw = url.body || {};
    if (!raw.game_id) return err(400, 'invalid_request', 'game_id is required');
    if (!raw.player_id) return err(400, 'invalid_request', 'player_id is required');
    const errors = validateLine(raw);
    if (errors.length) return err(400, 'invalid_stat_line', 'the box score line breaks a rule', errors);
    const body = { academy_id: m.academy_id, game_id: raw.game_id, player_id: raw.player_id };
    for (const f of STAT_COLUMNS) body[f] = Number.isFinite(Number(raw[f])) ? Number(raw[f]) : 0;
    body.is_starter = Boolean(raw.is_starter);
    const r = await write('/rest/v1/game_stats', token, 'POST', body);
    if (r.status >= 400) return mapDbError(r);
    return { status: 201, body: r.data[0] };
  }

  async function patchLine(id, url, token) {
    const raw = url.body || {};
    const patch = {};
    for (const f of STAT_COLUMNS) if (raw[f] !== undefined) patch[f] = Number(raw[f]);
    if (raw.is_starter !== undefined) patch.is_starter = Boolean(raw.is_starter);
    if (!Object.keys(patch).length) return err(400, 'invalid_request', 'nothing to update');
    const errors = validateLine(patch);
    if (errors.length) return err(400, 'invalid_stat_line', 'the box score line breaks a rule', errors);
    const r = await write(`/rest/v1/game_stats?id=eq.${encodeURIComponent(id)}`, token, 'PATCH', patch);
    if (r.status >= 400) return mapDbError(r);
    if (!r.data || !r.data.length) return err(404, 'not_found', 'not found');
    return { status: 200, body: r.data[0] };
  }

  async function deleteLine(id, token) {
    const r = await write(`/rest/v1/game_stats?id=eq.${encodeURIComponent(id)}`, token, 'DELETE');
    if (r.status >= 400) return mapDbError(r);
    if (!Array.isArray(r.data) || !r.data.length) {
      const still = await get(`/rest/v1/game_stats?select=id&id=eq.${encodeURIComponent(id)}`, token);
      if (still.status < 400 && Array.isArray(still.data) && still.data.length) {
        return err(403, 'forbidden', 'not allowed to delete this line');
      }
      return err(404, 'not_found', 'line not found');
    }
    return { status: 204, body: null };
  }

  // ---------- quarters and overtime ----------

  async function listPeriods(url, token) {
    const qs = url.search && url.search.length > 1 ? url.search : '?select=*&order=period.asc';
    const r = await get(`/rest/v1/game_periods${qs}`, token);
    if (r.status >= 400) return mapDbError(r);
    return { status: 200, body: r.data };
  }

  async function periodsForGame(gameId, token) {
    const r = await get(`/rest/v1/game_periods?select=*&game_id=eq.${encodeURIComponent(gameId)}&order=period.asc`, token);
    if (r.status >= 400) return { error: mapDbError(r) };
    return { rows: r.data || [] };
  }

  /** Pre-check recorded quarters so period write refusals get useful totals.
   *  Migration 0012 also verifies the final database state at commit. */
  async function periodSumBreaks(gameId, token, { add = null, ignoreId = null } = {}) {
    const g = await get(`/rest/v1/games?select=id,our_score,their_score,status&id=eq.${encodeURIComponent(gameId)}`, token);
    if (g.status >= 400) return { error: mapDbError(g) };
    if (!g.data || !g.data.length) return { error: err(404, 'not_found', 'match not found') };
    const match = g.data[0];
    if (match.status !== 'final') return { ok: true };
    const p = await get(`/rest/v1/game_periods?select=*&game_id=eq.${encodeURIComponent(gameId)}`, token);
    if (p.status >= 400) return { error: mapDbError(p) };
    const rows = (p.data || []).filter((r) => r.id !== ignoreId).concat(add ? [add] : []);
    const our = rows.reduce((sum, r) => sum + Number(r.our_score || 0), 0);
    const their = rows.reduce((sum, r) => sum + Number(r.their_score || 0), 0);
    if (our !== Number(match.our_score) || their !== Number(match.their_score)) {
      return {
        error: err(400, 'period_total_mismatch', `quarters add up to ${our}-${their}, the match is ${match.our_score}-${match.their_score}`, {
          our_total: our, their_total: their, our_score: match.our_score, their_score: match.their_score,
        }),
      };
    }
    return { ok: true };
  }

  async function createPeriod(url, token) {
    const m = await membership(token);
    if (!m) return err(403, 'forbidden', 'no academy membership');
    const raw = url.body || {};
    if (!raw.game_id) return err(400, 'invalid_request', 'game_id is required');
    const period = Number(raw.period);
    if (!Number.isInteger(period) || period < 1 || period > 8) return err(400, 'invalid_request', 'period must be 1..8 (1-4 quarters, 5+ overtime)');
    const body = {
      academy_id: m.academy_id,
      game_id: raw.game_id,
      period,
      label: String(raw.label || (period <= 4 ? 'Q' + period : 'OT' + (period - 4))),
      our_score: Number.isFinite(Number(raw.our_score)) ? Number(raw.our_score) : 0,
      their_score: Number.isFinite(Number(raw.their_score)) ? Number(raw.their_score) : 0,
    };
    if (body.our_score < 0 || body.their_score < 0) return err(400, 'invalid_request', 'scores cannot be negative');
    const check = await periodSumBreaks(body.game_id, token, { add: body });
    if (check.error) return check.error;
    const r = await write('/rest/v1/game_periods', token, 'POST', body);
    if (r.status >= 400) return mapDbError(r);
    return { status: 201, body: r.data[0] };
  }

  async function patchPeriod(id, url, token) {
    const raw = url.body || {};
    const patch = {};
    if (raw.period !== undefined) {
      const period = Number(raw.period);
      if (!Number.isInteger(period) || period < 1 || period > 8) return err(400, 'invalid_request', 'period must be 1..8');
      patch.period = period;
    }
    if (raw.label !== undefined) patch.label = String(raw.label);
    for (const k of ['our_score', 'their_score']) if (raw[k] !== undefined) patch[k] = Number(raw[k]);
    if (!Object.keys(patch).length) return err(400, 'invalid_request', 'nothing to update');

    const current = await get(`/rest/v1/game_periods?select=*&id=eq.${encodeURIComponent(id)}`, token);
    if (current.status >= 400) return mapDbError(current);
    if (!current.data || !current.data.length) return err(404, 'not_found', 'period not found');
    const row = current.data[0];
    const check = await periodSumBreaks(row.game_id, token, { add: { ...row, ...patch, id: row.id }, ignoreId: row.id });
    if (check.error) return check.error;

    const r = await write(`/rest/v1/game_periods?id=eq.${encodeURIComponent(id)}`, token, 'PATCH', patch);
    if (r.status >= 400) return mapDbError(r);
    if (!r.data || !r.data.length) return err(404, 'not_found', 'period not found');
    return { status: 200, body: r.data[0] };
  }

  async function deletePeriod(id, token) {
    const r = await write(`/rest/v1/game_periods?id=eq.${encodeURIComponent(id)}`, token, 'DELETE');
    if (r.status >= 400) return mapDbError(r);
    if (!Array.isArray(r.data) || !r.data.length) {
      const still = await get(`/rest/v1/game_periods?select=id&id=eq.${encodeURIComponent(id)}`, token);
      if (still.status < 400 && Array.isArray(still.data) && still.data.length) {
        return err(403, 'forbidden', 'not allowed to delete this period');
      }
      return err(404, 'not_found', 'period not found');
    }
    return { status: 204, body: null };
  }

  /** Content-Disposition that survives WhatsApp and every mail client: an
   *  ASCII fallback plus the real Arabic name as filename*. */
  function disposition(asciiName, utf8Name) {
    const safe = String(asciiName).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
    const encoded = encodeURIComponent(utf8Name);
    return `attachment; filename="${safe}"; filename*=UTF-8''${encoded}`;
  }

  function asciiSlug(value, fallback = 'report') {
    const out = String(value || '')
      .normalize('NFKD')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    return out || fallback;
  }

  /** Answers a report request in the requested format. JSON is the default and
   *  unchanged; csv and pdf are the same object, never a recomputation. */
  async function respond(report, url, token, kind) {
    const format = (url.searchParams.get('format') || 'json').toLowerCase();
    if (format === 'json') return { status: 200, body: report };

    const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const t = makeT(lang);
    const label = kind === 'player' ? 'player-report' : kind === 'team' ? 'team-report' : 'attendance-report';
    const name = report.subject ? report.subject.name : '';
    const idPart = report.subject && report.subject.id ? String(report.subject.id).slice(0, 8) : 'academy';
    const period = report.period && (report.period.from || report.period.to)
      ? `_${report.period.from || 'start'}_${report.period.to || 'now'}` : '';

    if (format === 'csv') {
      const csv = reportCsv(report, t);
      return {
        status: 200,
        raw: csv,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': disposition(`${label}-${asciiSlug(name, idPart)}${period}.csv`, `${label} ${name}${period}.csv`),
          'cache-control': 'no-store',
        },
      };
    }

    if (format === 'pdf') {
      const pdf = await pdfFor(report, { lang, academyName: report.academy ? report.academy.name : '' });
      if (!pdf) {
        return err(501, 'pdf_unavailable', 'server-side PDF needs the optional pdfkit dependency; ask for it to be installed');
      }
      return {
        status: 200,
        raw: pdf,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': disposition(`${label}-${asciiSlug(name, idPart)}${period}.pdf`, `${label} ${name}${period}.pdf`),
          'cache-control': 'no-store',
        },
      };
    }

    return err(400, 'unsupported_format', 'format must be json, csv or pdf');
  }

  /** The PDF renderer is optional so the service boots without its dependency.
   *  It is loaded once, and a missing module answers 501 instead of crashing. */
  let pdfModule;
  async function pdfFor(report, opts) {
    if (pdfModule === undefined) {
      try {
        pdfModule = await import('./pdf.mjs');
      } catch {
        pdfModule = null;
      }
    }
    if (!pdfModule) return null;
    try {
      return await pdfModule.renderReportPdf(report, opts);
    } catch (e) {
      if (e && e.code === 'pdf_dependency_missing') return null;
      throw e;
    }
  }

  /** Same optional-dependency rule as the reports: no pdfkit, a clear 501. */
  async function practicePdfFor(plan, opts) {
    if (pdfModule === undefined) {
      try {
        pdfModule = await import('./pdf.mjs');
      } catch {
        pdfModule = null;
      }
    }
    if (!pdfModule) return null;
    try {
      return await pdfModule.renderPracticePdf(plan, opts);
    } catch (e) {
      if (e && e.code === 'pdf_dependency_missing') return null;
      throw e;
    }
  }

  // ---------- practice plan ----------
  // One session's plan, as JSON or as the printable page a coach takes to the court.
  async function practiceReport(id, url, token) {
    const sr = await get(`/rest/v1/sessions?select=*&id=eq.${encodeURIComponent(id)}`, token);
    if (sr.status >= 400) return mapDbError(sr);
    if (!sr.data || !sr.data.length) return err(404, 'not_found', 'session not found');
    const session = sr.data[0];

    const pr = await get(`/rest/v1/session_parts?select=*&session_id=eq.${encodeURIComponent(id)}&order=position.asc`, token);
    if (pr.status >= 400) return mapDbError(pr);

    let team = null;
    if (session.team_id) {
      const tr = await get(`/rest/v1/teams?select=*&id=eq.${session.team_id}`, token);
      if (tr.status >= 400) return mapDbError(tr);
      team = (tr.data && tr.data[0]) || null;
    }

    const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const minutesBetween = (a, b) => {
      if (!a || !b) return 90;
      const [sh, sm] = String(a).split(':').map(Number);
      const [eh, em] = String(b).split(':').map(Number);
      const diff = eh * 60 + em - (sh * 60 + sm);
      return diff > 0 ? diff : 90;
    };

    const drills = (pr.data || []).map((row) => ({
      ...row,
      category_label: row.category ? taxLabel(PARTS, row.category, lang) : '',
      skill_label: row.category && row.skill
        ? taxLabel((PARTS.find((part) => part.id === row.category) || { skills: [] }).skills.map(([sid, ar, en]) => ({ id: sid, ar, en })), row.skill, lang)
        : '',
      intensity_label: row.intensity ? taxLabel(INTENSITIES, row.intensity, lang) : '',
    }));

    const plan = {
      session_id: session.id,
      date: session.date,
      start_at: session.start_at,
      end_at: session.end_at,
      title: session.title,
      objectives: session.objectives || '',
      notes: session.plan_notes || '',
      duration: minutesBetween(session.start_at, session.end_at),
      team: team ? { id: team.id, name: team.name } : null,
      drills,
      total_minutes: drills.reduce((sum, d) => sum + (Number(d.minutes) || 0), 0),
    };

    const format = (url.searchParams.get('format') || 'json').toLowerCase();
    if (format !== 'pdf') return { status: 200, body: plan };

    const pdf = await practicePdfFor(plan, { lang, academyName: team ? team.name : '' });
    if (!pdf) return err(501, 'pdf_unavailable', 'server-side PDF needs the optional pdfkit dependency');
    return {
      status: 200,
      raw: pdf,
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': disposition(`practice-plan-${String(session.date)}.pdf`, `practice-plan-${session.date}.pdf`),
        'cache-control': 'no-store',
      },
    };
  }

  // ---------- reports ----------

  async function playerReport(id, url, token) {
    const { from, to } = cleanDates(url.searchParams);
    const p = await get(`/rest/v1/players?select=*&id=eq.${encodeURIComponent(id)}`, token);
    if (p.status >= 400) return mapDbError(p);
    if (!p.data || !p.data.length) return err(404, 'not_found', 'player not found');
    const player = p.data[0];

    let team = null;
    if (player.team_id) {
      const tr = await get(`/rest/v1/teams?select=*&id=eq.${player.team_id}`, token);
      if (tr.status >= 400) return mapDbError(tr);
      team = (tr.data && tr.data[0]) || null;
    }

    let games = [];
    if (player.team_id) {
      const gr = await get(`/rest/v1/games?select=*&team_id=eq.${player.team_id}`, token);
      if (gr.status >= 400) return mapDbError(gr);
      games = gr.data || [];
    }
    const lr = await get(`/rest/v1/game_stats?select=*&player_id=eq.${encodeURIComponent(id)}`, token);
    if (lr.status >= 400) return mapDbError(lr);
    const lines = lr.data || [];

    const ar = await get(`/rest/v1/attendance?select=session_id,player_id,status,sessions(date)&player_id=eq.${encodeURIComponent(id)}`, token);
    if (ar.status >= 400) return mapDbError(ar);
    const attendance = (ar.data || []).map((a) => ({
      player_id: a.player_id,
      session_id: a.session_id,
      status: a.status,
      session_date: a.sessions ? a.sessions.date : null,
    }));

    const er = await get(`/rest/v1/evaluations?select=*&player_id=eq.${encodeURIComponent(id)}`, token);
    if (er.status >= 400) return mapDbError(er);

    let playerSessions = [];
    if (player.team_id) {
      const ps = await get(`/rest/v1/sessions?select=id,team_id,date&team_id=eq.${player.team_id}`, token);
      if (ps.status >= 400) return mapDbError(ps);
      playerSessions = ps.data || [];
    }

    const report = buildPlayerReport({
      player, team, games, lines, attendance, evaluations: er.data || [], sessions: playerSessions, from, to,
      generatedAt: now().toISOString(),
    });
    report.academy = { name: await academyName(token) };
    if (player.birth_date && player.gender && player.height_cm != null) {
      const check = await supa(`/rest/v1/rpc/player_height_status?player_id=eq.${encodeURIComponent(id)}`, {
        method: 'POST', token, body: {},
      });
      if (check.status >= 400) return mapDbError(check);
      report.height_standard = check.data?.[0] ?? null;
    }
    return respond(report, url, token, 'player');
  }

  async function teamReport(id, url, token) {
    const { from, to } = cleanDates(url.searchParams);
    const tr = await get(`/rest/v1/teams?select=*&id=eq.${encodeURIComponent(id)}`, token);
    if (tr.status >= 400) return mapDbError(tr);
    if (!tr.data || !tr.data.length) return err(404, 'not_found', 'team not found');
    const team = tr.data[0];

    const pr = await get(`/rest/v1/players?select=*&team_id=eq.${encodeURIComponent(id)}`, token);
    if (pr.status >= 400) return mapDbError(pr);
    const gr = await get(`/rest/v1/games?select=*&team_id=eq.${encodeURIComponent(id)}`, token);
    if (gr.status >= 400) return mapDbError(gr);
    const sr = await get(`/rest/v1/sessions?select=*&team_id=eq.${encodeURIComponent(id)}`, token);
    if (sr.status >= 400) return mapDbError(sr);

    const games = gr.data || [];
    const sessions = sr.data || [];
    const lr = await statsForGames(games.map((g) => g.id), token);
    if (lr.status >= 400) return mapDbError(lr);
    const ar = await attendanceForSessions(sessions.map((s) => s.id), token);
    if (ar.status >= 400) return mapDbError(ar);
    const er = await get(`/rest/v1/evaluations?select=*&team_id=eq.${encodeURIComponent(id)}`, token);
    if (er.status >= 400) return mapDbError(er);
    const per = await periodsForGames(games.map((g) => g.id), token);
    if (per.status >= 400) return mapDbError(per);

    const report = buildTeamReport({
      team, players: pr.data || [], games, lines: lr.data, sessions, attendance: ar.data,
      evaluations: er.data || [], periods: per.data || [], from, to, generatedAt: now().toISOString(),
    });
    report.academy = { name: await academyName(token) };
    return respond(report, url, token, 'team');
  }

  async function attendanceReport(url, token) {
    const { from, to } = cleanDates(url.searchParams);
    const teamId = url.searchParams.get('team_id');
    let team = null;
    if (teamId) {
      const tr = await get(`/rest/v1/teams?select=*&id=eq.${encodeURIComponent(teamId)}`, token);
      if (tr.status >= 400) return mapDbError(tr);
      if (!tr.data || !tr.data.length) return err(404, 'not_found', 'team not found');
      team = tr.data[0];
    }
    const pr = await get(`/rest/v1/players?select=*${teamId ? '&team_id=eq.' + encodeURIComponent(teamId) : ''}`, token);
    if (pr.status >= 400) return mapDbError(pr);
    const sr = await get(`/rest/v1/sessions?select=*${teamId ? '&team_id=eq.' + encodeURIComponent(teamId) : ''}`, token);
    if (sr.status >= 400) return mapDbError(sr);
    const sessions = sr.data || [];
    const ar = await attendanceForSessions(sessions.map((s) => s.id), token);
    if (ar.status >= 400) return mapDbError(ar);

    const report = buildAttendanceReport({
      team, players: pr.data || [], sessions, attendance: ar.data, from, to,
      generatedAt: now().toISOString(),
    });
    report.academy = { name: await academyName(token) };
    return respond(report, url, token, 'attendance');
  }

  // ---------- money out ----------
  // One row per month: invoiced, collected, expenses, salaries and the net. The numbers are the
  // database's: this adds them up, in piasters, and never rounds.
  async function moneyReport(url, token) {
    const m = await membership(token);
    if (!m) return err(403, 'forbidden', 'no academy membership');
    if (m.role !== 'owner' && m.role !== 'accountant') {
      return err(403, 'forbidden', 'the money report is for the owner and the accountant');
    }

    const monthOf = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
    const thisMonth = monthOf(now());
    const askedTo = url.searchParams.get('to');
    const askedFrom = url.searchParams.get('from');
    const to = askedTo && MONTH.test(askedTo) ? askedTo : thisMonth;
    let from = askedFrom && MONTH.test(askedFrom) ? askedFrom : null;
    if (!from) {
      const d = new Date(`${to}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - 5);
      from = monthOf(d);
    }
    if (from > to) return err(400, 'bad_range', 'from must not be after to');
    const nextMonth = (month) => {
      const d = new Date(`${month}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + 1);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    };
    const dayFrom = `${from}-01`;
    const dayTo = `${nextMonth(to)}-01`;

    const [inv, pay, exp, sal] = await Promise.all([
      get(`/rest/v1/invoices?select=month,amount_piasters&month=gte.${from}&month=lte.${to}`, token),
      get(`/rest/v1/payments?select=date,amount_piasters&date=gte.${dayFrom}&date=lt.${dayTo}`, token),
      get(`/rest/v1/expenses?select=date,category,amount_piasters&date=gte.${dayFrom}&date=lt.${dayTo}`, token),
      get(`/rest/v1/salary_payments?select=month,amount_piasters&month=gte.${from}&month=lte.${to}`, token),
    ]);
    for (const r of [inv, pay, exp, sal]) if (r.status >= 400) return mapDbError(r);

    const months = [];
    for (let cursor = from; cursor <= to; cursor = nextMonth(cursor)) {
      months.push({ month: cursor, invoiced_piasters: 0, collected_piasters: 0,
        expenses_piasters: 0, salaries_piasters: 0, net_piasters: 0 });
    }
    const add = (month, key, amount) => {
      const row = months.find((r) => r.month === month);
      if (row) row[key] += Number(amount) || 0;
    };
    for (const row of inv.data || []) add(row.month, 'invoiced_piasters', row.amount_piasters);
    for (const row of pay.data || []) add(String(row.date).slice(0, 7), 'collected_piasters', row.amount_piasters);
    for (const row of exp.data || []) add(String(row.date).slice(0, 7), 'expenses_piasters', row.amount_piasters);
    for (const row of sal.data || []) add(row.month, 'salaries_piasters', row.amount_piasters);
    for (const row of months) row.net_piasters = row.collected_piasters - row.expenses_piasters - row.salaries_piasters;

    const totals = months.reduce((acc, row) => {
      acc.invoiced_piasters += row.invoiced_piasters;
      acc.collected_piasters += row.collected_piasters;
      acc.expenses_piasters += row.expenses_piasters;
      acc.salaries_piasters += row.salaries_piasters;
      acc.net_piasters += row.net_piasters;
      return acc;
    }, { invoiced_piasters: 0, collected_piasters: 0, expenses_piasters: 0, salaries_piasters: 0, net_piasters: 0 });

    return { status: 200, body: { from, to, currency: 'EGP', months, totals, generated_at: now().toISOString() } };
  }

  // ---------- audit ----------

  async function audit(url, token) {
    const m = await membership(token);
    if (!m) return err(403, 'forbidden', 'no academy membership');
    if (m.role !== 'owner') return err(403, 'forbidden', 'the audit log is for the academy owner');
    const limitRaw = Number(url.searchParams.get('limit'));
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 200) : 50;
    let path = `/rest/v1/audit_log?select=*&order=created_at.desc&limit=${limit}`;
    const entity = url.searchParams.get('entity');
    if (entity) path += `&entity=eq.${encodeURIComponent(entity)}`;
    const entityId = url.searchParams.get('entity_id');
    if (entityId) path += `&entity_id=eq.${encodeURIComponent(entityId)}`;
    const before = url.searchParams.get('before');
    if (before) path += `&created_at=lt.${encodeURIComponent(before)}`;
    const r = await get(path, token);
    if (r.status >= 400) return mapDbError(r);
    return { status: 200, body: { rows: r.data || [], limit } };
  }

  // ---------- dispatch ----------

  return async function handle({ method, url, token }) {
    const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts[0] !== 'api') return null;
    const res = parts[1];
    const id = parts[2];
    const action = parts[3];

    const hasBody = method === 'POST' || method === 'PATCH' || method === 'PUT';
    if (hasBody && !url.body) {
      // the caller reads the body once; the API service passes it in url.body
      url.body = {};
    }

    if (res === 'matches') {
      if (method === 'GET' && !id) return listMatches(url, token);
      if (method === 'POST' && !id) return createMatch(url, token);
      if (method === 'GET' && id === 'upcoming') return upcomingMatches(url, token);
      if (id && !UUID.test(id)) return err(404, 'not_found', 'match not found');
      if (method === 'POST' && id && action === 'finalize') return finalizeMatch(id, token);
      if (method === 'PATCH' && id && !action) return patchMatch(id, url, token);
      if (method === 'DELETE' && id && !action) return deleteMatch(id, token);
      if (method === 'GET' && id && !action) {
        const r = await get(`/rest/v1/games?select=*&id=eq.${encodeURIComponent(id)}`, token);
        if (r.status >= 400) return mapDbError(r);
        if (!r.data || !r.data.length) return err(404, 'not_found', 'not found');
        return { status: 200, body: r.data[0] };
      }
      return null;
    }

    if (res === 'match_stats') {
      if (method === 'GET' && !id) return listLines(url, token);
      if (method === 'POST' && !id) return createLine(url, token);
      if (id && !UUID.test(id)) return err(404, 'not_found', 'line not found');
      if (method === 'PATCH' && id && !action) return patchLine(id, url, token);
      if (method === 'DELETE' && id && !action) return deleteLine(id, token);
      return null;
    }

    if (res === 'game_periods') {
      if (method === 'GET' && !id) return listPeriods(url, token);
      if (method === 'POST' && !id) return createPeriod(url, token);
      if (id && !UUID.test(id)) return err(404, 'not_found', 'period not found');
      if (method === 'PATCH' && id && !action) return patchPeriod(id, url, token);
      if (method === 'DELETE' && id && !action) return deletePeriod(id, token);
      return null;
    }

    if (res === 'reports') {
      if (method !== 'GET') return err(405, 'method_not_allowed', method);
      if (parts[2] === 'player' && parts[3] && UUID.test(parts[3])) return playerReport(parts[3], url, token);
      if (parts[2] === 'practice' && parts[3] && UUID.test(parts[3])) return practiceReport(parts[3], url, token);
      if (parts[2] === 'team' && parts[3] && UUID.test(parts[3])) return teamReport(parts[3], url, token);
      if (parts[2] === 'attendance') return attendanceReport(url, token);
      if (parts[2] === 'money') return moneyReport(url, token);
      return err(404, 'not_found', 'unknown report');
    }

    if (res === 'audit' && method === 'GET' && !id) return audit(url, token);

    return null;
  };
}
