// CSV export for the three reports.
// Rules: UTF-8 with a BOM so Excel opens Arabic correctly, RFC 4180 quoting,
// CRLF line endings, and an empty cell for "not available" so a missing value
// can never be read as a zero. Header labels carry their unit.

import { EVAL_CRITERIA } from './formulas.mjs';

function esc(value) {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(rows, { bom = true } = {}) {
  const body = rows.map((r) => r.map(esc).join(',')).join('\r\n');
  return (bom ? '\uFEFF' : '') + body + '\r\n';
}

/** null stays empty; 0 stays "0". The distinction survives the export. */
function cell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? '1' : '0';
  return v;
}

function fmtDate(iso) {
  if (!iso) return '';
  return String(iso).slice(0, 10);
}

function stamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function head(report, t, title, extra = []) {
  const rows = [];
  rows.push([title]);
  const range = report.period && (report.period.from || report.period.to)
    ? `${t('label.from')}: ${report.period.from || '—'} | ${t('label.to')}: ${report.period.to || '—'}`
    : `${t('label.period')}: —`;
  rows.push([range, `${t('label.generated')}: ${stamp(report.generated_at)}`]);
  rows.push([t('msg.csvNote')]);
  if (extra.length) rows.push(extra);
  rows.push([]);
  return rows;
}

export function playerReportCsv(report, t) {
  const p = report.subject;
  const rows = head(report, t, `${t('label.playerReport')}: ${p.name}`);
  rows.push([t('label.player'), p.name, t('label.jersey'), cell(p.jersey), t('label.team'), p.team_name || '']);
  rows.push([t('col.starts'), cell(report.starts), t('col.gamesPlayed'), cell(report.averages.played)]);
  rows.push([]);

  rows.push([
    t('col.date'), t('col.opponent'), t('col.result'), t('col.minutes'),
    t('col.fgm'), t('col.fga'), t('col.fgPct'),
    t('col.threePm'), t('col.threePa'), t('col.threePct'),
    t('col.ftm'), t('col.fta'), t('col.ftPct'),
    t('col.oreb'), t('col.dreb'), t('col.reb'), t('col.pts'),
    t('col.ast'), t('col.stl'), t('col.blk'), t('col.to'), t('col.pf'),
  ]);
  for (const l of report.games) {
    rows.push([
      fmtDate(l.date), l.opponent, l.result || t('status.' + l.status),
      cell(l.minutes), cell(l.fgm), cell(l.fga), cell(l.fg_pct),
      cell(l.three_pm), cell(l.three_pa), cell(l.three_pct),
      cell(l.ftm), cell(l.fta), cell(l.ft_pct),
      cell(l.off_reb), cell(l.def_reb), cell(l.reb), cell(l.pts),
      cell(l.assists), cell(l.steals), cell(l.blocks), cell(l.turnovers), cell(l.fouls),
    ]);
  }
  const tot = report.totals;
  if (report.games.length) {
    rows.push([
      t('msg.totalRow'), '', '', cell(tot.minutes),
      cell(tot.fgm), cell(tot.fga), cell(tot.fg_pct),
      cell(tot.three_pm), cell(tot.three_pa), cell(tot.three_pct),
      cell(tot.ftm), cell(tot.fta), cell(tot.ft_pct),
      cell(tot.off_reb), cell(tot.def_reb), cell(tot.reb), cell(tot.pts),
      cell(tot.assists), cell(tot.steals), cell(tot.blocks), cell(tot.turnovers), cell(tot.fouls),
    ]);
    const avg = report.averages;
    rows.push([t('label.average'), '', '', cell(avg.minutes), '', '', '', '', '', '', '', '', '', '', '', cell(avg.reb), cell(avg.pts), cell(avg.assists), '', '', '', '']);
  } else {
    rows.push([t('msg.noLine'), '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  }
  rows.push([]);
  rows.push([t('label.attendanceRate'), t('col.present'), t('col.absent'), t('col.late'), t('col.excused'), t('col.recorded'), t('col.rate')]);
  const a = report.attendance;
  rows.push([t('label.attendanceRate'), a.present, a.absent, a.late, a.excused, a.recorded, cell(a.pct)]);

  rows.push([]);
  rows.push([t('label.evaluations'), `${t('col.criterion')}`, `${t('label.latest')}`, `${t('label.average')}`]);
  for (const c of EVAL_CRITERIA) {
    rows.push([t('crit.' + c), t('crit.' + c), cell(report.evaluation_summary.latest ? report.evaluation_summary.latest[c] : null), cell(report.evaluation_summary.averages[c])]);
  }
  return toCsv(rows);
}

export function teamReportCsv(report, t) {
  const rows = head(report, t, `${t('label.teamReport')}: ${report.subject.name}`);
  rows.push([
    t('label.games'), report.matches.played,
    t('label.wins'), report.matches.wins,
    t('label.draws'), report.matches.draws,
    t('label.losses'), report.matches.losses,
    t('label.pointsFor'), report.matches.points_for,
    t('label.pointsAgainst'), report.matches.points_against,
  ]);
  rows.push([]);

  rows.push([t('col.date'), t('col.opponent'), t('col.score'), t('col.periods'), t('col.result')]);
  for (const m of report.games) {
    const quarters = (m.periods || []).map((q) => `${q.label || 'Q' + q.period} ${q.our_score}-${q.their_score}`).join(' | ');
    rows.push([fmtDate(m.date), m.opponent, `${m.our_score} - ${m.their_score}`, quarters, m.result || t('status.' + m.status)]);
  }
  rows.push([]);

  rows.push([
    t('col.name'), t('col.jersey'), t('col.position'), t('col.gamesPlayed'), t('col.starts'),
    t('col.pts'), t('col.ptsAvg'), t('col.reb'), t('col.rebAvg'),
    t('col.astAvg'), t('col.fgPct'), t('col.attendance'),
  ]);
  for (const p of report.players) {
    rows.push([
      p.name, cell(p.jersey), t('pos.' + (p.position || 'غير محدد')),
      p.games_played, p.starts,
      cell(p.pts_total), cell(p.pts_avg), cell(p.reb_total), cell(p.reb_avg),
      cell(p.ast_avg), cell(p.fg_pct), cell(p.attendance_pct),
    ]);
  }
  return toCsv(rows);
}

export function attendanceReportCsv(report, t) {
  const rows = head(report, t, `${t('label.attendanceReport')}${report.team ? ': ' + report.subject.name : ''}`);
  rows.push([t('label.sessions'), report.totals.sessions, t('label.attendanceRate'), cell(report.totals.pct)]);
  rows.push([]);

  rows.push([t('col.session'), t('col.date'), t('col.present'), t('col.absent'), t('col.late'), t('col.excused'), t('col.recorded'), t('col.rate')]);
  for (const s of report.sessions) {
    rows.push([s.title || t('col.session'), fmtDate(s.date), s.present, s.absent, s.late, s.excused, s.recorded, cell(s.pct)]);
  }
  rows.push([]);

  rows.push([t('col.name'), t('col.jersey'), t('col.present'), t('col.absent'), t('col.late'), t('col.excused'), t('col.recorded'), t('col.rate')]);
  for (const p of report.players) {
    rows.push([p.name, cell(p.jersey), p.present, p.absent, p.late, p.excused, p.recorded, cell(p.pct)]);
  }
  return toCsv(rows);
}

export function reportCsv(report, t) {
  if (report.report === 'player') return playerReportCsv(report, t);
  if (report.report === 'team') return teamReportCsv(report, t);
  if (report.report === 'attendance') return attendanceReportCsv(report, t);
  throw new Error('unknown report type: ' + report.report);
}

export function csvFileName(report) {
  const who = report.report === 'player' ? report.subject.name : report.subject ? report.subject.name : 'academy';
  const range = report.period && (report.period.from || report.period.to)
    ? `_${report.period.from || 'start'}_${report.period.to || 'now'}`
    : '';
  const safe = String(who).replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '');
  return `${report.report}-${safe}${range}.csv`;
}
