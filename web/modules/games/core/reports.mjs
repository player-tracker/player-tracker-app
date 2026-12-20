// Report builders. Pure functions: rows in, report object out.
// The same builders run in the API routes, in the browser and in the tests, so
// a number on the screen and the same number in the CSV or the PDF cannot drift.
//
// The top-level shape follows docs/API-CONTRACTS.md section 10 exactly
// (subject, period, attendance, evaluations, games, derived). Everything the
// contract does not name is an added field, never a renamed one: totals,
// averages, matches, players, missing, evaluation_summary.
//
// Missing data is reported as missing, never as zero:
//   - a final match with no box score line means the player did not play
//   - a session with no attendance rows was never recorded (attendance.not_recorded)
//   - a percentage with a zero denominator is null, never 0

import {
  describeLine, sumLines, averages, attendanceSummary, evaluationSummary,
  matchResult, EVAL_CRITERIA,
} from './formulas.mjs';

function inRange(date, from, to) {
  if (!date) return true;
  const d = String(date).slice(0, 10);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

function byDateDesc(a, b) {
  return String(b.date || '').localeCompare(String(a.date || ''));
}

function pctOf(attendance) {
  return attendance.rate_pct;
}

export function buildPlayerReport({ player, team, games = [], lines = [], attendance = [], evaluations = [], sessions = [], periods = [], from = null, to = null, generatedAt = null }) {
  const playerLines = lines.filter((l) => l.player_id === player.id);
  const lineByGame = new Map(playerLines.map((l) => [l.game_id, l]));
  const teamGames = games
    .filter((g) => g.team_id === player.team_id && inRange(g.date, from, to))
    .slice()
    .sort(byDateDesc);

  // A line counts whenever it was recorded, even before the match is
  // finalized, because the coach has entered real data. A cancelled match never
  // counts.
  const playedGames = teamGames.filter((g) => g.status !== 'cancelled' && lineByGame.has(g.id));
  const missingLines = teamGames.filter((g) => g.status === 'final' && !lineByGame.has(g.id));

  const gameRows = playedGames.map((g) => {
    const line = describeLine(lineByGame.get(g.id));
    const stats = {
      is_starter: Boolean(lineByGame.get(g.id).is_starter),
      minutes: line.minutes, fgm: line.fgm, fga: line.fga,
      three_pm: line.three_pm, three_pa: line.three_pa, ftm: line.ftm, fta: line.fta,
      off_reb: line.off_reb, def_reb: line.def_reb, assists: line.assists,
      steals: line.steals, blocks: line.blocks, turnovers: line.turnovers, fouls: line.fouls,
    };
    return {
      game_id: g.id,
      date: g.date,
      opponent: g.opponent,
      our_score: g.our_score,
      their_score: g.their_score,
      status: g.status,
      result: g.status === 'final' ? matchResult(g.our_score, g.their_score) : null,
      stats,
      ...stats, // flattened copy of the same numbers, for the screens and the print table
      pts: line.pts,
      reb: line.reb,
      fg_pct: line.fg_pct,
      three_pct: line.three_pct,
      ft_pct: line.ft_pct,
    };
  });

  const totals = sumLines(playedGames.map((g) => lineByGame.get(g.id)));
  const hasLines = playedGames.length > 0;

  const attendanceRows = attendance.filter((a) => a.player_id === player.id);
  const attendanceReported = attendanceRows.filter((a) => inRange(a.session_date, from, to));
  const att = attendanceSummary(attendanceReported);
  const teamSessions = sessions.filter((s) => s.team_id === player.team_id && inRange(s.date, from, to));
  const recordedSessions = new Set(attendanceReported.map((a) => a.session_id)).size;
  const notRecorded = Math.max(0, teamSessions.length - recordedSessions);

  const evals = evaluations
    .filter((e) => e.player_id === player.id && inRange(e.date, from, to))
    .slice()
    .sort(byDateDesc);
  const evalSummary = evaluationSummary(evals);
  const criteriaMissing = EVAL_CRITERIA.filter((c) => evalSummary.averages[c] === null);

  return {
    report: 'player',
    generated_at: generatedAt || new Date().toISOString(),
    subject: {
      id: player.id,
      name: player.name,
      team_id: player.team_id,
      team_name: team ? team.name : null,
      jersey: player.jersey,
      position: player.position,
      birth_date: player.birth_date,
      height_cm: player.height_cm ?? null,
      weight_kg: player.weight_kg ?? null,
      active: player.active,
    },
    period: { from, to },
    attendance: {
      present: att.present,
      late: att.late,
      absent: att.absent,
      excused: att.excused,
      not_recorded: notRecorded,
      pct: pctOf(att),
      recorded: att.recorded,
      sessions: teamSessions.length,
    },
    evaluations: evals,
    evaluation_summary: {
      count: evalSummary.count,
      latest: evalSummary.latest,
      averages: evalSummary.averages,
      criteria_without_scores: criteriaMissing,
    },
    games: gameRows,
    derived: {
      fg_pct: hasLines ? totals.fg_pct : null,
      three_pct: hasLines ? totals.three_pct : null,
      ft_pct: hasLines ? totals.ft_pct : null,
      pts: hasLines ? totals.pts : null,
      reb: hasLines ? totals.reb : null,
    },
    totals: hasLines ? totals : null,
    averages: averages(totals),
    starts: gameRows.filter((r) => r.stats.is_starter).length,
    team_games: teamGames.length,
    missing: {
      games_without_line: missingLines.length,
      evaluations_without_scores: criteriaMissing.length,
      has_any_game_data: hasLines,
      has_any_attendance: att.recorded > 0,
      has_any_evaluation: evalSummary.count > 0,
    },
  };
}

export function buildTeamReport({ team, players = [], games = [], lines = [], attendance = [], sessions = [], evaluations = [], periods = [], from = null, to = null, generatedAt = null }) {
  const teamGames = games.filter((g) => g.team_id === team.id && inRange(g.date, from, to)).slice().sort(byDateDesc);
  const finalGames = teamGames.filter((g) => g.status === 'final');
  const teamSessions = sessions.filter((s) => s.team_id === team.id && inRange(s.date, from, to));
  const teamPlayers = players.filter((p) => p.team_id === team.id);
  const playerIds = new Set(teamPlayers.map((p) => p.id));

  const countedGames = new Set(teamGames.filter((g) => g.status !== 'cancelled').map((g) => g.id));
  const teamLines = lines.filter((l) => playerIds.has(l.player_id) && countedGames.has(l.game_id));
  const sessionById = new Map(teamSessions.map((s) => [s.id, s]));
  const teamAttendance = attendance.filter((a) => playerIds.has(a.player_id) && sessionById.has(a.session_id));

  const periodsByGame = new Map();
  for (const p of periods) {
    if (!periodsByGame.has(p.game_id)) periodsByGame.set(p.game_id, []);
    periodsByGame.get(p.game_id).push({ period: p.period, label: p.label || '', our_score: p.our_score, their_score: p.their_score });
  }
  const gameRows = teamGames.map((g) => {
    const quarters = (periodsByGame.get(g.id) || []).sort((a, b) => a.period - b.period);
    const ourQ = quarters.reduce((sum, q) => sum + Number(q.our_score || 0), 0);
    const theirQ = quarters.reduce((sum, q) => sum + Number(q.their_score || 0), 0);
    return {
      game_id: g.id,
      date: g.date,
      opponent: g.opponent,
      our_score: g.our_score,
      their_score: g.their_score,
      status: g.status,
      result: g.status === 'final' ? matchResult(g.our_score, g.their_score) : null,
      periods: quarters,
      periods_match_score: quarters.length ? (ourQ === Number(g.our_score) && theirQ === Number(g.their_score)) : null,
    };
  });

  const record = { played: finalGames.length, wins: 0, losses: 0, draws: 0, points_for: 0, points_against: 0 };
  for (const g of finalGames) {
    const r = matchResult(g.our_score, g.their_score);
    if (r === 'W') record.wins += 1;
    else if (r === 'L') record.losses += 1;
    else record.draws += 1;
    record.points_for += Number(g.our_score) || 0;
    record.points_against += Number(g.their_score) || 0;
  }

  const rows = teamPlayers.map((p) => {
    const pLines = teamLines.filter((l) => l.player_id === p.id);
    const totals = sumLines(pLines);
    const avgs = averages(totals);
    const att = attendanceSummary(teamAttendance.filter((a) => a.player_id === p.id));
    const gamesWithLine = new Set(pLines.map((l) => l.game_id));
    return {
      id: p.id,
      name: p.name,
      jersey: p.jersey,
      position: p.position,
      active: p.active,
      games_played: pLines.length,
      starts: pLines.filter((l) => l.is_starter).length,
      pts_total: pLines.length ? totals.pts : null,
      pts_avg: avgs.pts,
      reb_total: pLines.length ? totals.reb : null,
      reb_avg: avgs.reb,
      ast_avg: avgs.assists,
      fg_pct: pLines.length ? totals.fg_pct : null,
      attendance_pct: att.rate_pct,
      attendance_recorded: att.recorded,
      missing_games: finalGames.filter((g) => !gamesWithLine.has(g.id)).length,
    };
  });

  const totals = sumLines(teamLines);
  const hasLines = teamLines.length > 0;
  const att = attendanceSummary(teamAttendance);
  const sessionsWithRecords = new Set(teamAttendance.map((a) => a.session_id)).size;
  const notRecorded = Math.max(0, teamSessions.length * teamPlayers.length - teamAttendance.length);

  const teamEvals = evaluations
    .filter((e) => playerIds.has(e.player_id) && inRange(e.date, from, to))
    .slice()
    .sort(byDateDesc);
  const evalSummary = evaluationSummary(teamEvals);

  return {
    report: 'team',
    generated_at: generatedAt || new Date().toISOString(),
    subject: { id: team.id, name: team.name, age_group: team.age_group },
    period: { from, to },
    attendance: {
      present: att.present,
      late: att.late,
      absent: att.absent,
      excused: att.excused,
      not_recorded: notRecorded,
      pct: pctOf(att),
      recorded: att.recorded,
      sessions: teamSessions.length,
      sessions_with_records: sessionsWithRecords,
    },
    evaluations: teamEvals,
    evaluation_summary: {
      count: evalSummary.count,
      averages: evalSummary.averages,
      criteria_without_scores: EVAL_CRITERIA.filter((c) => evalSummary.averages[c] === null),
    },
    games: gameRows,
    derived: {
      fg_pct: hasLines ? totals.fg_pct : null,
      three_pct: hasLines ? totals.three_pct : null,
      ft_pct: hasLines ? totals.ft_pct : null,
      pts: hasLines ? totals.pts : null,
      reb: hasLines ? totals.reb : null,
    },
    totals: {
      lines: totals.lines,
      minutes: totals.minutes,
      assists: totals.assists,
      steals: totals.steals,
      blocks: totals.blocks,
      turnovers: totals.turnovers,
      fouls: totals.fouls,
      fgm: totals.fgm,
      fga: totals.fga,
      three_pm: totals.three_pm,
      three_pa: totals.three_pa,
      ftm: totals.ftm,
      fta: totals.fta,
      off_reb: totals.off_reb,
      def_reb: totals.def_reb,
      pts: hasLines ? totals.pts : null,
      reb: hasLines ? totals.reb : null,
      fg_pct: hasLines ? totals.fg_pct : null,
      three_pct: hasLines ? totals.three_pct : null,
      ft_pct: hasLines ? totals.ft_pct : null,
    },
    averages: averages(totals),
    matches: { ...record },
    players: rows,
    missing: {
      players_without_lines: rows.filter((r) => r.games_played === 0).map((r) => r.name),
      matches_without_box_score: finalGames.filter((g) => !teamLines.some((l) => l.game_id === g.id)).length,
      sessions_without_attendance: teamSessions.length - sessionsWithRecords,
    },
  };
}

export function buildAttendanceReport({ team = null, players = [], sessions = [], attendance = [], from = null, to = null, generatedAt = null }) {
  const teamPlayers = team ? players.filter((p) => p.team_id === team.id) : players;
  const playerIds = new Set(teamPlayers.map((p) => p.id));
  const teamSessions = (team ? sessions.filter((s) => s.team_id === team.id) : sessions)
    .filter((s) => inRange(s.date, from, to))
    .slice()
    .sort(byDateDesc);
  const sessionIds = new Set(teamSessions.map((s) => s.id));
  const rows = attendance.filter((a) => playerIds.has(a.player_id) && sessionIds.has(a.session_id));

  const sessionRows = teamSessions.map((s) => {
    const rs = rows.filter((a) => a.session_id === s.id);
    const sum = attendanceSummary(rs);
    return {
      id: s.id,
      date: s.date,
      title: s.title || '',
      kind: s.kind || 'training',
      recorded: sum.recorded,
      present: sum.present,
      absent: sum.absent,
      late: sum.late,
      excused: sum.excused,
      rate_pct: sum.rate_pct,
      pct: sum.rate_pct,
    };
  });

  const playerRows = teamPlayers.map((p) => {
    const sum = attendanceSummary(rows.filter((a) => a.player_id === p.id));
    return {
      id: p.id,
      name: p.name,
      jersey: p.jersey,
      present: sum.present,
      absent: sum.absent,
      late: sum.late,
      excused: sum.excused,
      recorded: sum.recorded,
      rate_pct: sum.rate_pct,
      pct: sum.rate_pct,
    };
  });

  const overall = attendanceSummary(rows);
  return {
    report: 'attendance',
    generated_at: generatedAt || new Date().toISOString(),
    subject: team ? { id: team.id, name: team.name, age_group: team.age_group } : null,
    period: { from, to },
    team: team ? { id: team.id, name: team.name, age_group: team.age_group } : null,
    sessions: sessionRows,
    players: playerRows,
    totals: {
      ...overall,
      pct: overall.rate_pct,
      sessions: teamSessions.length,
      not_recorded: Math.max(0, teamSessions.length * teamPlayers.length - rows.length),
    },
    missing: {
      sessions_without_records: sessionRows.filter((s) => s.recorded === 0).length,
      players_without_rows: playerRows.filter((p) => p.recorded === 0).length,
    },
  };
}
