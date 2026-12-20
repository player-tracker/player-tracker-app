// Print document for the three reports: one standalone HTML page, RTL, A4.
// The browser prints it (Ctrl+P / window.print()) or saves it as PDF, so the
// shaping and the bidi order come from the layout engine itself, not from a
// hand-rolled PDF writer. The same function is used by the app and by the
// PDF test, so what the test inspects is what a coach gets.

import { EVAL_CRITERIA } from './formulas.mjs';

const esc = (s) => String(s === null || s === undefined ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Numbers are wrapped in a bdi with dir=ltr so digits and ratios keep their
 *  order inside an RTL line. A null is "not available", never a 0. */
function num(v, t) {
  if (v === null || v === undefined || v === '') return `<span class="na">${esc(t('msg.notAvailable'))}</span>`;
  return `<bdi dir="ltr" class="v">${esc(v)}</bdi>`;
}

/** A fraction like 6 / 14 must be one LTR run: if the slash sits between two
 *  separate bdi elements in an RTL paragraph, the two numbers swap sides and
 *  the PDF shows 14 / 6. */
function frac(a, b, t) {
  if (a === null || a === undefined || b === null || b === undefined) {
    return `<span class="na">${esc(t('msg.notAvailable'))}</span>`;
  }
  return `<bdi dir="ltr" class="v">${esc(a)} / ${esc(b)}</bdi>`;
}

/** Legend item: the Latin abbreviation must stay LTR inside the Arabic line. */
function legendItem(abbr, label) {
  // the column labels already carry their unit in brackets; the legend only
  // needs the plain word next to the abbreviation
  const plainLabel = String(label).replace(/\s*\([^)]*\)\s*$/, '');
  return `<span class="legend-item">${esc(plainLabel)} = <bdi dir="ltr" class="v">${esc(abbr)}</bdi></span>`;
}

function periodText(periods, t) {
  if (!periods || !periods.length) return '—';
  return periods.map((p) => `${p.label || 'Q' + p.period} ${p.our_score}-${p.their_score}`).join(' · ');
}

function plain(v) {
  if (v === null || v === undefined || v === '') return '';
  return `<bdi dir="ltr" class="v">${esc(v)}</bdi>`;
}

function stamp(iso, lang) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return esc(iso);
  const p = (n) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const time = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return `<bdi dir="ltr">${date} ${time}</bdi>`;
}

function period(report, t) {
  if (!report.period || (!report.period.from && !report.period.to)) return t('label.noData');
  const from = report.period.from || '—';
  const to = report.period.to || '—';
  return `${esc(t('label.from'))} <bdi dir="ltr">${esc(from)}</bdi> — ${esc(t('label.to'))} <bdi dir="ltr">${esc(to)}</bdi>`;
}

function table(headers, rows, opts = {}) {
  const cls = ['rep-table', opts.className || ''].filter(Boolean).join(' ');
  const th = headers.map((h) => `<th${h.num ? ' class="num"' : ''}><bdi>${esc(h.label)}</bdi></th>`).join('');
  const body = rows.map((r) => {
    const tds = r.map((c, i) => {
      const isNum = headers[i] && headers[i].num;
      return `<td${isNum ? ' class="num"' : ''}>${c === null || c === undefined ? '' : c}</td>`;
    }).join('');
    return `<tr>${tds}</tr>`;
  }).join('\n');
  return `<table class="${cls}"><thead><tr>${th}</tr></thead><tbody>\n${body}\n</tbody></table>`;
}

function metrics(items) {
  const cells = items.map(([label, value, na]) => `<div class="metric"><span class="m-label">${esc(label)}</span><span class="m-value">${na ? `<span class="na">${esc(value)}</span>` : value}</span></div>`).join('');
  return `<div class="metrics">${cells}</div>`;
}

function notes(lines, t) {
  if (!lines.length) return '';
  return `<section class="notes"><h2>${esc(t('msg.missingData'))}</h2><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>`;
}

const CSS = `
  @page { size: A4 portrait; margin: 12mm 10mm 14mm 10mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Noto Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
    color: #14213a; font-size: 11px; line-height: 1.5;
    background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .doc-head { display: flex; align-items: flex-start; gap: 12px; border-bottom: 3px solid #0f2540; padding-bottom: 8px; margin-bottom: 12px; }
  .brand { background: #0f2540; color: #fff; border-radius: 8px; padding: 6px 10px; font-weight: 700; font-size: 12px; letter-spacing: .3px; }
  .brand em { color: #f2711c; font-style: normal; }
  .doc-title { flex: 1; }
  .doc-title h1 { margin: 0; font-size: 19px; color: #0f2540; }
  .doc-title .sub { margin: 2px 0 0; color: #4a5878; font-size: 12px; }
  .doc-meta { text-align: left; font-size: 10px; color: #4a5878; line-height: 1.7; }
  h2 { font-size: 13px; color: #0f2540; margin: 14px 0 6px; border-inline-start: 4px solid #f2711c; padding-inline-start: 8px; }
  .metrics { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 12px; }
  .metric { border: 1px solid #d6dded; border-radius: 8px; padding: 6px 10px; min-width: 92px; background: #f6f8fc; }
  .m-label { display: block; font-size: 9.5px; color: #5a6885; }
  .m-value { display: block; font-size: 15px; font-weight: 700; color: #0f2540; }
  table.rep-table { width: 100%; border-collapse: collapse; margin: 4px 0 10px; font-size: 9.5px; }
  table.rep-table th, table.rep-table td { border: 1px solid #c9d3e6; padding: 3px 4px; vertical-align: middle; }
  table.rep-table thead th { background: #e8edf7; color: #0f2540; font-size: 9px; font-weight: 700; text-align: start; }
  table.rep-table thead { display: table-header-group; }
  table.rep-table tr { page-break-inside: avoid; }
  table.rep-table tbody tr:nth-child(even) td { background: #fafbfe; }
  table.rep-table td { text-align: start; }
  table.rep-table td.num, table.rep-table th.num { text-align: center; white-space: nowrap; }
  table.rep-table tfoot td { font-weight: 700; background: #eef2f9; border-top: 2px solid #0f2540; }
  .v { unicode-bidi: isolate; }
  .na { color: #8a93a8; font-style: italic; font-size: 9px; }
  .tag { display: inline-block; padding: 1px 6px; border-radius: 999px; font-size: 9px; font-weight: 700; }
  .tag.W { background: #e3f4e8; color: #1c7a3d; }
  .tag.L { background: #fdeaea; color: #a52a2a; }
  .tag.D { background: #eef0f5; color: #4a5878; }
  .tag.scheduled { background: #eef1fb; color: #34477a; }
  .tag.cancelled { background: #f4eefb; color: #6b3fa0; }
  .legend { font-size: 8.5px; color: #5a6885; margin: -4px 0 10px; display: flex; flex-wrap: wrap; gap: 2px 10px; }
  .legend-item { white-space: nowrap; }
  .notes { margin-top: 10px; border-top: 1px dashed #c9d3e6; padding-top: 6px; }
  .notes h2 { font-size: 11px; border: 0; padding: 0; margin: 0 0 4px; }
  .notes ul { margin: 0; padding-inline-start: 16px; font-size: 9.5px; color: #4a5878; }
  .doc-foot { margin-top: 12px; border-top: 1px solid #d6dded; padding-top: 5px; font-size: 8.5px; color: #6b7897; display: flex; justify-content: space-between; }
  .identity { border: 1px solid #d6dded; border-radius: 8px; padding: 8px 10px; margin-bottom: 10px; font-size: 10.5px; }
  .identity b { color: #0f2540; }
`;

function header(report, { academyName = '', title = '', subtitle = '' } = {}, t) {
  return `<header class="doc-head">
  <div class="brand">Player <em>Tracker</em></div>
  <div class="doc-title"><h1>${esc(title)}</h1><p class="sub">${esc(subtitle)}</p></div>
  <div class="doc-meta">${academyName ? `<div><b>${esc(academyName)}</b></div>` : ''}<div>${t('label.period')}: ${period(report, t)}</div><div>${t('label.generated')}: ${stamp(report.generated_at, 'ar')}</div></div>
</header>`;
}

function footer(t) {
  return `<div class="doc-foot"><span>Player Tracker</span><span>${esc(t('msg.csvNote'))}</span></div>`;
}

function resultTag(r, t) {
  if (!r) return '';
  return `<span class="tag ${r}">${esc(t('result.' + r))}</span>`;
}

/** Attendance rate with its denominator, matching the PDF. */
function rateText(att, t) {
  if (!att || att.pct === null || att.pct === undefined) return num(null, t);
  const hit = (att.present || 0) + (att.late || 0);
  return plain(`${att.pct}% (${hit} ${t('msg.ofRecords')} ${att.recorded})`);
}

function statusTag(s, t) {
  return `<span class="tag ${s}">${esc(t('status.' + s))}</span>`;
}

function playerDoc(report, ctx, t) {
  const p = report.subject;
  const g = report.games;
  const avg = report.averages;
  const att = report.attendance;

  const ident = `<div class="identity">
    <b>${esc(t('label.player'))}:</b> ${esc(p.name)}
    &nbsp;·&nbsp; <b>${esc(t('label.jersey'))}:</b> ${num(p.jersey, t)}
    &nbsp;·&nbsp; <b>${esc(t('label.position'))}:</b> ${esc(t('pos.' + (p.position || 'غير محدد')))}
    &nbsp;·&nbsp; <b>${esc(t('label.team'))}:</b> ${esc(p.team_name || '—')}
  </div>`;

  const summary = metrics([
    [t('col.gamesPlayed'), num(avg.played, t)],
    [t('col.ptsAvg'), num(avg.pts, t)],
    [t('col.rebAvg'), num(avg.reb, t)],
    [t('col.fgPct'), num(report.totals ? report.totals.fg_pct : null, t)],
    [t('col.starts'), num(report.starts, t)],
    [t('label.attendanceRate'), num(att.pct, t)],
  ]);

  const headers = [
    { label: t('col.date') }, { label: t('col.opponent') }, { label: t('col.result') },
    { label: 'MIN', num: true }, { label: 'PTS', num: true }, { label: 'REB', num: true },
    { label: 'FG', num: true }, { label: 'FG%', num: true }, { label: '3P', num: true },
    { label: 'FT', num: true }, { label: 'AST', num: true }, { label: 'STL', num: true },
    { label: 'BLK', num: true }, { label: 'TO', num: true }, { label: 'PF', num: true },
  ];
  const rows = g.map((l) => [
    plain(String(l.date).slice(0, 10)),
    esc(l.opponent),
    l.result ? resultTag(l.result, t) : statusTag(l.status, t),
    num(l.minutes, t), num(l.pts, t), num(l.reb, t),
    frac(l.fgm, l.fga, t),
    num(l.fg_pct, t),
    frac(l.three_pm, l.three_pa, t),
    frac(l.ftm, l.fta, t),
    num(l.assists, t), num(l.steals, t), num(l.blocks, t), num(l.turnovers, t), num(l.fouls, t),
  ]);
  if (!rows.length) {
    rows.push([`<span class="na">${esc(t('msg.noLine'))}</span>`, '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  }
  const tot = report.totals;
  const foot = g.length
    ? `<tfoot><tr>
        <td>${esc(t('msg.totalRow'))}</td><td></td><td></td>
        <td class="num">${num(tot.minutes, t)}</td><td class="num">${num(tot.pts, t)}</td><td class="num">${num(tot.reb, t)}</td>
        <td class="num">${frac(tot.fgm, tot.fga, t)}</td><td class="num">${num(tot.fg_pct, t)}</td>
        <td class="num">${frac(tot.three_pm, tot.three_pa, t)}</td>
        <td class="num">${frac(tot.ftm, tot.fta, t)}</td>
        <td class="num">${num(tot.assists, t)}</td><td class="num">${num(tot.steals, t)}</td>
        <td class="num">${num(tot.blocks, t)}</td><td class="num">${num(tot.turnovers, t)}</td><td class="num">${num(tot.fouls, t)}</td>
      </tr></tfoot>`
    : '';

  const gameTable = table(headers, rows, { className: 'boxscore' }).replace('</tbody>', `</tbody>${foot}`);

  const attTable = table(
    [{ label: t('col.present'), num: true }, { label: t('col.absent'), num: true }, { label: t('col.late'), num: true }, { label: t('col.excused'), num: true }, { label: t('col.notRecorded'), num: true }, { label: t('col.recorded'), num: true }, { label: t('col.rate'), num: true }],
    [[num(att.present, t), num(att.absent, t), num(att.late, t), num(att.excused, t), num(att.not_recorded, t), num(att.recorded, t), rateText(att, t)]],
    { className: 'attendance' },
  );

  const evalRows = EVAL_CRITERIA.map((c) => [
    esc(t('crit.' + c)),
    num(report.evaluation_summary.latest ? report.evaluation_summary.latest[c] : null, t),
    num(report.evaluation_summary.averages[c], t),
  ]);
  const evalTable = table(
    [{ label: t('col.criterion') }, { label: t('label.latest') + ' ' + t('col.score5'), num: true }, { label: t('label.average'), num: true }],
    evalRows,
    { className: 'evals' },
  );

  const noteLines = [];
  if (!g.length) noteLines.push(t('msg.noLine'));
  if (g.missing_lines) noteLines.push(t('msg.missingGames', { n: g.missing_lines }));
  if (!att.recorded) noteLines.push(t('msg.missingSessions', { n: 1 }));
  if (!report.evaluation_summary.count) noteLines.push(t('label.evaluations') + ': ' + t('label.noData'));
  if (report.evaluation_summary.criteria_without_scores.length) {
    noteLines.push(`${t('label.evaluations')}: ${report.evaluation_summary.criteria_without_scores.map((c) => t('crit.' + c)).join('، ')} — ${t('msg.notAvailable')}`);
  }

  return `${ident}${summary}
    <h2>${esc(t('label.games'))}</h2>${gameTable}
    <div class="legend">${[
      legendItem('MIN', t('col.minutes')), legendItem('PTS', t('col.pts')), legendItem('REB', t('col.reb')),
      legendItem('FG', t('col.fgm') + ' / ' + t('col.fga')), legendItem('FG%', t('col.fgPct')),
      legendItem('3P', t('col.threePm') + ' / ' + t('col.threePa')), legendItem('FT', t('col.ftm') + ' / ' + t('col.fta')),
      legendItem('AST', t('col.ast')), legendItem('STL', t('col.stl')), legendItem('BLK', t('col.blk')),
      legendItem('TO', t('col.to')), legendItem('PF', t('col.pf')),
    ].join('')}</div>
    <h2>${esc(t('label.attendanceRate'))}</h2>${attTable}
    <h2>${esc(t('label.evaluations'))}</h2>${evalTable}
    ${notes(noteLines, t)}`;
}

function teamDoc(report, ctx, t) {
  const m = report.matches;
  const summary = metrics([
    [t('col.gamesPlayed'), num(m.played, t)],
    [t('label.wins'), num(m.wins, t)],
    [t('label.draws'), num(m.draws, t)],
    [t('label.losses'), num(m.losses, t)],
    [t('label.pointsFor'), num(m.points_for, t)],
    [t('label.pointsAgainst'), num(m.points_against, t)],
  ]);

  const resultsTable = table(
    [{ label: t('col.date') }, { label: t('col.opponent') }, { label: t('col.score'), num: true }, { label: t('col.periods') }, { label: t('label.status') }],
    report.games.map((r) => [
      plain(String(r.date).slice(0, 10)),
      esc(r.opponent),
      `<bdi dir="ltr">${esc(r.our_score)} - ${esc(r.their_score)}</bdi>`,
      `<span class="quarters">${esc(periodText(r.periods, t))}</span>`,
      r.result ? resultTag(r.result, t) : statusTag(r.status, t),
    ]),
    { className: 'results' },
  );

  const playersTable = table(
    [
      { label: t('col.name') }, { label: t('col.jersey'), num: true },
      { label: t('col.gamesPlayed'), num: true }, { label: t('col.starts'), num: true }, { label: 'PTS', num: true },
      { label: 'REB', num: true }, { label: 'AST', num: true },
      { label: 'FG%', num: true }, { label: t('col.attendance'), num: true },
    ],
    report.players.map((p) => [
      esc(p.name),
      num(p.jersey, t),
      num(p.games_played, t),
      num(p.starts, t),
      num(p.pts_avg, t),
      num(p.reb_avg, t),
      num(p.ast_avg, t),
      num(p.fg_pct, t),
      num(p.attendance_pct, t),
    ]),
    { className: 'players' },
  );

  const noteLines = [];
  if (report.missing.players_without_lines.length) {
    noteLines.push(t('msg.playersWithoutLines', { names: report.missing.players_without_lines.join('، ') }));
  }
  if (report.missing.matches_without_box_score) {
    noteLines.push(t('msg.missingGames', { n: report.missing.matches_without_box_score }));
  }
  if (report.missing.sessions_without_attendance) {
    noteLines.push(t('msg.missingSessions', { n: report.missing.sessions_without_attendance }));
  }

  return `${summary}
    <h2>${esc(t('label.games'))}</h2>${resultsTable}
    <h2>${esc(t('label.player'))}</h2>${playersTable}
    <div class="legend">${[
      legendItem('PTS', t('col.ptsAvg')), legendItem('REB', t('col.rebAvg')),
      legendItem('AST', t('col.astAvg')), legendItem('FG%', t('col.fgPct')),
    ].join('')}</div>
    <h2>${esc(t('label.attendanceRate'))}</h2>
    ${table(
      [{ label: t('label.sessions'), num: true }, { label: t('col.recorded'), num: true }, { label: t('col.present'), num: true }, { label: t('col.absent'), num: true }, { label: t('col.late'), num: true }, { label: t('col.excused'), num: true }, { label: t('col.rate'), num: true }],
      [[num(report.attendance.sessions, t), num(report.attendance.recorded, t), num(report.attendance.present, t), num(report.attendance.absent, t), num(report.attendance.late, t), num(report.attendance.excused, t), rateText(report.attendance, t)]],
      { className: 'attendance' },
    )}
    ${notes(noteLines, t)}`;
}

function attendanceDoc(report, ctx, t) {
  const summary = metrics([
    [t('label.sessions'), num(report.totals.sessions, t)],
    [t('col.present'), num(report.totals.present, t)],
    [t('col.absent'), num(report.totals.absent, t)],
    [t('col.late'), num(report.totals.late, t)],
    [t('col.excused'), num(report.totals.excused, t)],
    [t('label.attendanceRate'), num(report.totals.pct, t)],
  ]);

  const sessionTable = table(
    [{ label: t('col.date') }, { label: t('col.session') }, { label: t('col.present'), num: true }, { label: t('col.absent'), num: true }, { label: t('col.late'), num: true }, { label: t('col.excused'), num: true }, { label: t('col.recorded'), num: true }, { label: t('col.rate'), num: true }],
    report.sessions.map((s) => [
      plain(String(s.date).slice(0, 10)),
      esc(s.title || t('col.session')),
      num(s.present, t), num(s.absent, t), num(s.late, t), num(s.excused, t), num(s.recorded, t), rateText(s, t),
    ]),
    { className: 'sessions' },
  );

  const playerTable = table(
    [{ label: t('col.name') }, { label: t('col.jersey'), num: true }, { label: t('col.present'), num: true }, { label: t('col.absent'), num: true }, { label: t('col.late'), num: true }, { label: t('col.excused'), num: true }, { label: t('col.recorded'), num: true }, { label: t('col.rate'), num: true }],
    report.players.map((p) => [
      esc(p.name), num(p.jersey, t), num(p.present, t), num(p.absent, t), num(p.late, t), num(p.excused, t), num(p.recorded, t), rateText(p, t),
    ]),
    { className: 'players' },
  );

  const noteLines = [];
  if (report.missing.sessions_without_records) noteLines.push(t('msg.missingSessions', { n: report.missing.sessions_without_records }));
  if (report.missing.players_without_rows) noteLines.push(`${t('col.name')}: ${report.players.filter((p) => p.recorded === 0).map((p) => p.name).join('، ')} — ${t('label.noData')}`);

  return `${summary}
    <h2>${esc(t('label.sessions'))}</h2>${sessionTable}
    <h2>${esc(t('label.player'))}</h2>${playerTable}
    ${notes(noteLines, t)}`;
}

/** Full standalone document. `t` comes from makeT(lang). */
export function renderReportHtml(report, { lang = 'ar', academyName = '', t } = {}) {
  if (!t) throw new Error('renderReportHtml needs a t() function');
  let title = '';
  let subtitle = '';
  let body = '';
  if (report.report === 'player') {
    title = t('label.playerReport');
    subtitle = `${report.subject.name}${report.subject.team_name ? ' — ' + report.subject.team_name : ''}`;
    body = playerDoc(report, { academyName }, t);
  } else if (report.report === 'team') {
    title = t('label.teamReport');
    subtitle = report.subject.name + (report.subject.age_group ? ' — ' + report.subject.age_group : '');
    body = teamDoc(report, { academyName }, t);
  } else if (report.report === 'attendance') {
    title = t('label.attendanceReport');
    subtitle = report.team ? report.subject.name : (academyName || '');
    body = attendanceDoc(report, { academyName }, t);
  } else {
    throw new Error('unknown report type: ' + report.report);
  }

  return `<!doctype html>
<html lang="${esc(lang)}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — ${esc(subtitle)}</title>
<style>${CSS}</style>
</head>
<body>
${header(report, { academyName, title, subtitle }, t)}
${body}
${footer(t)}
</body>
</html>`;
}
