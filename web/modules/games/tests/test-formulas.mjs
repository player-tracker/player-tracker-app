// Pure math tests: the formulas fixed by the spec, and the zero-versus-missing
// rule. No network, no database.

import {
  points, rebounds, percentage, describeLine, sumLines, averages,
  matchResult, attendanceSummary, evaluationSummary, validateLine,
} from '../core/formulas.mjs';
import { buildPlayerReport, buildTeamReport, buildAttendanceReport } from '../core/reports.mjs';
import { playerReportCsv, teamReportCsv, attendanceReportCsv } from '../core/csv.mjs';
import { makeT } from '../core/i18n.mjs';
import { renderReportHtml } from '../core/report-html.mjs';
import { rec, summary, close } from './lib.mjs';

const t = makeT('ar');
const line = (over = {}) => ({
  minutes: 20, fgm: 0, fga: 0, three_pm: 0, three_pa: 0, ftm: 0, fta: 0,
  off_reb: 0, def_reb: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0, ...over,
});

// ---- PTS = 2*FGM + 3PM + FTM, FGM includes threes
rec('PTS: two 2s and one 3 is 7 (FGM includes threes)', points(line({ fgm: 3, fga: 5, three_pm: 1, three_pa: 2 })) === 7, points(line({ fgm: 3, fga: 5, three_pm: 1 })));
rec('PTS: a single three is 3', points(line({ fgm: 1, fga: 1, three_pm: 1, three_pa: 1 })) === 3);
rec('PTS: free throws add one each', points(line({ fgm: 2, fga: 4, ftm: 3, fta: 4 })) === 7);
rec('PTS: an empty line is 0, not null', points(line()) === 0);

// ---- REB = OREB + DREB
rec('REB: 3 + 5 is 8', rebounds(line({ off_reb: 3, def_reb: 5 })) === 8);
rec('REB: 0 + 0 is 0', rebounds(line()) === 0);

// ---- FG%: only when FGA > 0
rec('FG%: 5/10 is 50.0', percentage(5, 10) === 50);
rec('FG%: 1/3 is 33.3', percentage(1, 3) === 33.3);
rec('FG%: 0 attempts is not available (null), not 0', percentage(0, 0) === null);
rec('FG%: 0 makes from 6 attempts is 0.0, not null', percentage(0, 6) === 0);
rec('FG%: zero and missing stay distinguishable', percentage(0, 6) === 0 && percentage(0, 0) === null);

// ---- describeLine
const d = describeLine(line({ fgm: 5, fga: 9, three_pm: 2, three_pa: 4, ftm: 3, fta: 4, off_reb: 1, def_reb: 2 }));
rec('describeLine: PTS 15, REB 3, FG% 55.6', d.pts === 15 && d.reb === 3 && d.fg_pct === 55.6, d);
rec('describeLine: 3P% 50.0 and FT% 75.0', d.three_pct === 50 && d.ft_pct === 75);
rec('describeLine: 3P% null when no three attempts', describeLine(line({ three_pm: 0, three_pa: 0 })).three_pct === null);

// ---- sumLines: percentages from summed makes and attempts
const totals = sumLines([line({ fgm: 5, fga: 10 }), line({ fgm: 1, fga: 2 })]);
rec('sumLines: 6/12 is 50.0, not the mean of 50 and 50', totals.fg_pct === 50, totals.fg_pct);
const totals2 = sumLines([line({ fgm: 1, fga: 1 }), line({ fgm: 0, fga: 9 })]);
rec('sumLines: 1/10 is 10.0 (not the mean of 100 and 0)', totals2.fg_pct === 10, totals2.fg_pct);
rec('sumLines: empty set has no percentage', sumLines([]).fg_pct === null);
rec('sumLines: counts lines', totals.lines === 2);

// ---- averages: null when nothing played
rec('averages: no line means null averages, not zeros', averages(sumLines([])).pts === null);
rec('averages: 30 points in 2 games is 15.0', averages(sumLines([line({ fgm: 5, fga: 10, three_pm: 2, ftm: 3 }), line({ fgm: 6, fga: 12, three_pm: 1, ftm: 2 })])).pts === 15);

// ---- result
rec('result: W / L / D', matchResult(52, 47) === 'W' && matchResult(40, 44) === 'L' && matchResult(50, 50) === 'D');

// ---- attendance: (present + late) / recorded, missing is not absence
const att = attendanceSummary([
  { status: 'present' }, { status: 'late' }, { status: 'absent' }, { status: 'excused' },
]);
rec('attendance: (2 of 4) is 50.0', att.rate_pct === 50 && att.recorded === 4, att);
rec('attendance: no rows means null rate, not 0', attendanceSummary([]).rate_pct === null);
rec('attendance: a late player counts as attended', attendanceSummary([{ status: 'late' }]).rate_pct === 100);

// ---- evaluations: missing criteria stay null
const ev = evaluationSummary([
  { date: '2026-12-01', shooting: 4, passing: null },
  { date: '2026-12-15', shooting: 5 },
]);
rec('evaluation: average of 4 and 5 is 4.5', ev.averages.shooting === 4.5);
rec('evaluation: a criterion nobody scored stays null', ev.averages.passing === null && ev.averages.behaviour === null);
rec('evaluation: latest is the newest date', ev.latest.date === '2026-12-15');

// ---- validateLine
rec('validate: fgm > fga is rejected', validateLine({ fgm: 5, fga: 3 }).some((e) => e.field === 'fgm' && e.code === 'fgm_gt_fga'));
rec('validate: three_pm > fgm is rejected', validateLine({ fgm: 1, three_pm: 2, three_pa: 3 }).some((e) => e.code === 'three_pm_gt_fgm'));
rec('validate: a clean line passes', validateLine(line({ fgm: 3, fga: 5, three_pm: 1, three_pa: 2 })).length === 0);
rec('validate: negative numbers are rejected', validateLine({ minutes: -2 }).some((e) => e.field === 'minutes'));

// ---- report builders
const team = { id: 't1', name: 'U14', age_group: '2012' };
const players = [
  { id: 'p1', team_id: 't1', name: 'أحمد', jersey: 7, position: 'PG', active: true },
  { id: 'p2', team_id: 't1', name: 'كريم', jersey: 9, position: 'C', active: true },
];
const games = [
  { id: 'g1', team_id: 't1', date: '2026-12-10', opponent: 'الزمالك', our_score: 15, their_score: 12, status: 'final' },
  { id: 'g2', team_id: 't1', date: '2026-12-17', opponent: 'الأهلي', our_score: 20, their_score: 20, status: 'final' },
  { id: 'g3', team_id: 't1', date: '2026-12-20', opponent: 'سبورتنج', our_score: 0, their_score: 0, status: 'scheduled' },
];
const lines = [
  { game_id: 'g1', player_id: 'p1', minutes: 20, fgm: 5, fga: 9, three_pm: 2, three_pa: 4, ftm: 3, fta: 4, off_reb: 1, def_reb: 2, assists: 4, steals: 1, blocks: 0, turnovers: 2, fouls: 1 },
];
const sessions = [
  { id: 's1', team_id: 't1', date: '2026-12-05', title: 'حصة', kind: 'training' },
  { id: 's2', team_id: 't1', date: '2026-12-12', title: 'حصة', kind: 'training' },
];
const attendance = [
  { session_id: 's1', player_id: 'p1', status: 'present' },
  { session_id: 's1', player_id: 'p2', status: 'absent' },
];

const teamReport = buildTeamReport({ team, players, games, lines, sessions, attendance });
rec('team report: record is 1W 0L 1D', teamReport.matches.wins === 1 && teamReport.matches.losses === 0 && teamReport.matches.draws === 1, teamReport.matches);
rec('team report: points for/against', teamReport.matches.points_for === 35 && teamReport.matches.points_against === 32);
rec('team report: a player with no line has null averages, not zeros', teamReport.players[1].pts_avg === null && teamReport.players[1].games_played === 0);
rec('team report: missing lines are counted', teamReport.players[1].missing_games === 2);
rec('team report: players without lines are named', teamReport.missing.players_without_lines.includes('كريم'));
rec('team report: a session with no attendance is missing, not zero attendance', teamReport.missing.sessions_without_attendance === 1);
rec('team report: match results carry opponent, score and W/L/D', teamReport.games[1].result === 'D' && teamReport.games[2].result === 'W', teamReport.games.map((r) => [r.date, r.result]));
rec('team report: a scheduled match has no result', teamReport.games[0].result === null);

const playerReport = buildPlayerReport({ player: players[0], team, games, lines, attendance, evaluations: [] });
rec('player report: totals 15 points, 3 rebounds', playerReport.totals.pts === 15 && playerReport.totals.reb === 3);
rec('player report: one game without a line is counted', playerReport.missing.games_without_line === 1);
rec('player report: no evaluations means null averages', playerReport.evaluation_summary.averages.shooting === null && playerReport.evaluation_summary.count === 0);
rec('player report: date range filters games', buildPlayerReport({ player: players[0], team, games, lines, attendance, from: '2026-12-15' }).averages.played === 0);

const attReport = buildAttendanceReport({ team, players, sessions, attendance });
rec('attendance report: player rate 100 / 0', attReport.players[0].rate_pct === 100 && attReport.players[1].rate_pct === 0);
rec('attendance report: unrecorded session counted as missing', attReport.missing.sessions_without_records === 1);

// ---- CSV: zero and missing stay distinguishable, Arabic survives, BOM present
const csv = teamReportCsv(teamReport, t);
rec('csv: starts with a UTF-8 BOM', csv.charCodeAt(0) === 0xFEFF);
const rows = csv.replace(/^\uFEFF/, '').split('\r\n');
const headerIdx = rows.findIndex((r) => r.startsWith('اللاعب,'));
rec('csv: has a player table header', headerIdx > 0, rows.slice(0, 6));
const p1Row = rows.find((r) => r.includes('أحمد'));
const p2Row = rows.find((r) => r.includes('كريم'));
const p2Cells = p2Row.split(',');
rec('csv: a player with no line has empty stat cells, never 0', p2Cells[5] === '' && p2Cells[6] === '' && p2Cells[7] === '', p2Row);
rec('csv: his zero starts is a real 0, next to the empty stat cells', p2Cells[4] === '0', p2Row);
rec('csv: his recorded attendance 0 is still a real 0', p2Cells[p2Cells.length - 1] === '0', p2Row);
rec('csv: Arabic names are not mangled', csv.includes('كريم'));

const pcsv = playerReportCsv(playerReport, t);
rec('csv: player report has the totals row', pcsv.includes('الإجمالي'));
const p1LineRow = pcsv.split('\r\n').find((r) => r.startsWith('2026-12-10'));
rec('csv: a recorded zero stays 0 in a line (blocks)', p1LineRow && p1LineRow.split(',')[19] === '0', p1LineRow);
const p2Report = buildPlayerReport({ player: players[1], team, games, lines, attendance, evaluations: [] });
const p2csv = playerReportCsv(p2Report, t);
const p2Line = p2csv.split('\r\n').find((r) => r.startsWith('لم يلعب'));
rec('csv: a player with no line says so instead of writing zeros', Boolean(p2Line) && p2Line.split(',').slice(3, 8).every((c) => c === ''), p2Line);

// ---- HTML document for print: RTL, numbers isolated, missing marked
const html = renderReportHtml(teamReport, { lang: 'ar', academyName: 'أكاديمية تجريبية', t });
rec('html: document is RTL Arabic', html.includes('dir="rtl"') && html.includes('lang="ar"'));
rec('html: numbers are wrapped in an ltr bdi', html.includes('<bdi dir="ltr" class="v">'));
rec('html: missing values are marked, not zeroed', html.includes('غير متاح'));
rec('html: carries the academy name', html.includes('أكاديمية تجريبية'));

const ok = summary();
process.exit(ok.ok ? 0 : 1);
