// Player Tracker: games and reports math.
// One source of truth for the browser, the API routes and the tests.
// Rules fixed by the product spec:
//   PTS = 2*FGM + 3PM + FTM   (FGM already includes threes)
//   REB = OREB + DREB
//   FG% = 100*FGM/FGA, only when FGA > 0, otherwise "not available" (null)
// Zero and missing are different values everywhere: 0 is a recorded zero,
// null is not available. A player with no box score line did not play; he is
// never shown as a line of zeros.

export const STAT_FIELDS = [
  'minutes', 'fgm', 'fga', 'three_pm', 'three_pa', 'ftm', 'fta',
  'off_reb', 'def_reb', 'assists', 'steals', 'blocks', 'turnovers', 'fouls',
];

export const COUNT_FIELDS = [
  'fgm', 'fga', 'three_pm', 'three_pa', 'ftm', 'fta',
  'off_reb', 'def_reb', 'assists', 'steals', 'blocks', 'turnovers', 'fouls',
];

/** Coerce one stat value. Missing inside an existing line is treated as 0 only
 *  when the caller already decided the line exists (the database columns are
 *  NOT NULL default 0, so a stored line is a complete record). */
function n(v) {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

/** Points for one box score line. FGM includes threes. */
export function points(line) {
  if (!line) return null;
  return 2 * n(line.fgm) + n(line.three_pm) + n(line.ftm);
}

/** Total rebounds for one line: OREB + DREB. */
export function rebounds(line) {
  if (!line) return null;
  return n(line.off_reb) + n(line.def_reb);
}

/** Percentage with one decimal, or null when the denominator is zero. */
export function percentage(made, attempts) {
  const a = n(attempts);
  if (a <= 0) return null;
  return Math.round((100 * n(made) / a) * 10) / 10;
}

/** A box score line plus the derived values the screens and exports show. */
export function describeLine(line) {
  if (!line) return null;
  const out = { ...line };
  for (const f of STAT_FIELDS) out[f] = n(line[f]);
  out.pts = points(out);
  out.reb = rebounds(out);
  out.fg_pct = percentage(out.fgm, out.fga);
  out.three_pct = percentage(out.three_pm, out.three_pa);
  out.ft_pct = percentage(out.ftm, out.fta);
  return out;
}

/** Sum a set of lines. Percentages come from the summed makes and attempts,
 *  never from averaging per-game percentages. */
export function sumLines(lines = []) {
  const t = { lines: 0, minutes: 0 };
  for (const f of COUNT_FIELDS) t[f] = 0;
  for (const raw of lines) {
    const l = describeLine(raw);
    if (!l) continue;
    t.lines += 1;
    t.minutes += l.minutes;
    for (const f of COUNT_FIELDS) t[f] += l[f];
  }
  t.pts = 2 * t.fgm + t.three_pm + t.ftm;
  t.reb = t.off_reb + t.def_reb;
  t.fg_pct = percentage(t.fgm, t.fga);
  t.three_pct = percentage(t.three_pm, t.three_pa);
  t.ft_pct = percentage(t.ftm, t.fta);
  return t;
}

/** Per-game averages. Null when the player has no line at all. */
export function averages(totals) {
  const played = totals && totals.lines ? totals.lines : 0;
  if (!played) {
    return { played: 0, minutes: null, pts: null, reb: null, assists: null, steals: null, blocks: null, turnovers: null, fouls: null };
  }
  const r1 = (x) => Math.round((x / played) * 10) / 10;
  return {
    played,
    minutes: r1(totals.minutes),
    pts: r1(totals.pts),
    reb: r1(totals.reb),
    assists: r1(totals.assists),
    steals: r1(totals.steals),
    blocks: r1(totals.blocks),
    turnovers: r1(totals.turnovers),
    fouls: r1(totals.fouls),
  };
}

/** W / L / D for a final match. */
export function matchResult(ourScore, theirScore) {
  const a = n(ourScore);
  const b = n(theirScore);
  if (a > b) return 'W';
  if (a < b) return 'L';
  return 'D';
}

/** Attendance counts and rate. A late player did attend, so the rate counts
 *  present + late over the sessions that have a recorded row for this player. */
export function attendanceSummary(rows = []) {
  const out = { recorded: 0, present: 0, absent: 0, late: 0, excused: 0, rate_pct: null };
  for (const r of rows) {
    const s = r && r.status;
    if (s !== 'present' && s !== 'absent' && s !== 'late' && s !== 'excused') continue;
    out.recorded += 1;
    out[s] += 1;
  }
  if (out.recorded > 0) {
    out.rate_pct = Math.round((100 * (out.present + out.late) / out.recorded) * 10) / 10;
  }
  return out;
}

/** Null-aware average of evaluation criteria. Missing scores are skipped, never
 *  counted as 1 or 0; a criterion nobody scored stays null. */
export const EVAL_CRITERIA = [
  'shooting', 'dribbling', 'passing', 'defense', 'rebounding', 'fitness',
  'decision_making', 'discipline', 'behaviour',
];

export function evaluationSummary(evals = []) {
  const sorted = [...evals].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const out = { count: evals.length, latest: sorted[0] || null, averages: {} };
  for (const c of EVAL_CRITERIA) {
    const vals = evals.map((e) => e[c]).filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)));
    out.averages[c] = vals.length
      ? Math.round((vals.reduce((s, v) => s + Number(v), 0) / vals.length) * 10) / 10
      : null;
  }
  return out;
}

/** Validate one submitted box score line against the database constraints
 *  before we send it, so the coach gets a field-level message instead of a 400.
 *  Returns an array of {field, code}. */
export function validateLine(line) {
  const errors = [];
  const v = (f) => n(line[f]);
  for (const f of STAT_FIELDS) {
    if (line[f] !== undefined && line[f] !== null && line[f] !== '' && (!Number.isFinite(Number(line[f])) || Number(line[f]) < 0)) {
      errors.push({ field: f, code: 'negative_or_not_a_number' });
    }
  }
  if (v('fgm') > v('fga')) errors.push({ field: 'fgm', code: 'fgm_gt_fga' });
  if (v('three_pm') > v('three_pa')) errors.push({ field: 'three_pm', code: 'three_pm_gt_three_pa' });
  if (v('three_pm') > v('fgm')) errors.push({ field: 'three_pm', code: 'three_pm_gt_fgm' });
  if (v('three_pa') > v('fga')) errors.push({ field: 'three_pa', code: 'three_pa_gt_fga' });
  if (v('ftm') > v('fta')) errors.push({ field: 'ftm', code: 'ftm_gt_fta' });
  return errors;
}

export function emptyLine() {
  const l = { minutes: 0 };
  for (const f of COUNT_FIELDS) l[f] = 0;
  return l;
}
