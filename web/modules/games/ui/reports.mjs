// Reports screen: player, team and attendance, each with CSV export and the
// Arabic RTL PDF (printed from the same report document the test renders).

import { h, clear, numCell, textCell, resultTag, statusTag, message } from './dom.mjs';
import { renderReportHtml } from '../core/report-html.mjs';
import { reportCsv, csvFileName } from '../core/csv.mjs';

function periodText(periods, t) {
  if (!periods || !periods.length) return '—';
  return periods.map((p) => `${p.label || 'Q' + p.period} ${p.our_score}-${p.their_score}`).join(' · ');
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function printDocument(html) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch { /* the user can still print from the window */ } }, 350);
  return true;
}

function metrics(items) {
  return h('div', { class: 'metrics' },
    ...items.map(([label, value, na]) => h('div', { class: 'metric' },
      h('span', { class: 'm-label' }, label),
      h('span', { class: 'm-value' + (na ? ' na' : '') }, value === null || value === undefined ? '—' : String(value)),
    )),
  );
}

function missingNotes(lines, t) {
  if (!lines.length) return null;
  return h('div', { class: 'missing' },
    h('h3', {}, t('msg.missingData')),
    h('ul', {}, ...lines.map((l) => h('li', {}, l))),
  );
}

export async function renderReports(shell, { kind = 'player', id = null, query }) {
  const t = shell.t;
  const wrap = h('section', { class: 'panel' });
  const teams = await shell.teams();
  const teamId = query.get('team') || (teams[0] ? teams[0].id : '');
  const from = query.get('from') || '';
  const to = query.get('to') || '';
  const playerId = id || query.get('player') || '';

  const tabs = h('div', { class: 'tabs' },
    ...['player', 'team', 'attendance'].map((k) => h('a', {
      class: 'tab' + (kind === k ? ' active' : ''),
      href: `#/reports/${k}`,
    }, t(k === 'player' ? 'label.playerReport' : k === 'team' ? 'label.teamReport' : 'label.attendanceReport'))),
  );
  wrap.append(h('div', { class: 'panel-head' }, h('h1', {}, t('nav.reports'))), tabs);

  const status = h('div', { class: 'msg', role: 'status', 'aria-live': 'polite' });
  wrap.append(status);

  function navigateWith(patch) {
    const u = new URLSearchParams(query);
    for (const [k, v] of Object.entries(patch)) {
      if (v) u.set(k, v); else u.delete(k);
    }
    shell.navigate(`reports/${kind}` + (u.toString() ? '?' + u.toString() : ''));
  }

  const teamSelect = h('select', { onchange: (e) => navigateWith({ team: e.target.value, player: '' }) },
    ...teams.map((tm) => h('option', { value: tm.id, selected: tm.id === teamId }, tm.name)),
  );
  const fromInput = h('input', { type: 'date', value: from, onchange: (e) => navigateWith({ from: e.target.value }) });
  const toInput = h('input', { type: 'date', value: to, onchange: (e) => navigateWith({ to: e.target.value }) });

  const filters = h('div', { class: 'filters' },
    kind !== 'attendance' || teams.length ? h('label', {}, t('label.team'), teamSelect) : null,
    h('label', {}, t('label.from'), fromInput),
    h('label', {}, t('label.to'), toInput),
  );

  let playerSelect = null;
  if (kind === 'player') {
    const players = teamId ? await shell.players(teamId) : [];
    playerSelect = h('select', { onchange: (e) => navigateWith({ player: e.target.value }) },
      h('option', { value: '' }, t('label.selectPlayer')),
      ...players.map((p) => h('option', { value: p.id, selected: p.id === playerId }, `${p.name}${p.jersey !== null ? ' #' + p.jersey : ''}`)),
    );
    filters.prepend(h('label', {}, t('label.player'), playerSelect));
  }
  wrap.append(filters);

  const range = (from || to) ? `?${from ? 'from=' + from : ''}${from && to ? '&' : ''}${to ? 'to=' + to : ''}` : '';

  let report = null;
  try {
    if (kind === 'player') {
      if (!playerId) {
        wrap.append(h('p', { class: 'muted' }, t('label.selectPlayer')));
        return wrap;
      }
      report = await shell.api.request(`/api/reports/player/${playerId}${range}`);
    } else if (kind === 'team') {
      if (!teamId) {
        wrap.append(h('p', { class: 'muted' }, t('label.selectTeam')));
        return wrap;
      }
      report = await shell.api.request(`/api/reports/team/${teamId}${range}`);
    } else {
      report = await shell.api.request(`/api/reports/attendance${range ? range + '&' : '?'}${teamId ? 'team_id=' + teamId : ''}`);
    }
  } catch (err) {
    message(status, 'err', t('msg.error', { message: err.message }));
    return wrap;
  }

  const academyName = (report.academy && report.academy.name) || shell.academyName || '';
  const docHtml = () => renderReportHtml(report, { lang: shell.lang, academyName, t });

  const actions = h('div', { class: 'actions' },
    h('button', {
      class: 'btn',
      onclick: () => {
        try {
          download(csvFileName(report), reportCsv(report, t), 'text/csv;charset=utf-8');
        } catch (err) {
          message(status, 'err', t('msg.error', { message: err.message }));
        }
      },
    }, t('btn.csv')),
    h('button', {
      class: 'btn primary',
      onclick: () => {
        if (!printDocument(docHtml())) message(status, 'err', t('msg.error', { message: 'popup blocked' }));
      },
    }, t('btn.pdf')),
  );
  wrap.append(actions);

  const body = h('div', { class: 'report-body' });
  wrap.append(body);

  if (report.report === 'player') {
    const p = report.subject;
    body.append(h('h2', {}, `${t('label.playerReport')} — ${p.name}`));
    body.append(h('div', { class: 'identity' },
      h('span', {}, `${t('label.jersey')}: `, h('bdi', { dir: 'ltr' }, String(p.jersey ?? '—'))),
      h('span', {}, `${t('label.position')}: `, t('pos.' + (p.position || 'غير محدد'))),
      h('span', {}, `${t('label.team')}: `, p.team_name || '—'),
    ));
    body.append(metrics([
      [t('col.gamesPlayed'), report.averages.played],
      [t('col.ptsAvg'), report.averages.pts],
      [t('col.rebAvg'), report.averages.reb],
      [t('col.fgPct'), report.totals ? report.totals.fg_pct : null],
      [t('col.starts'), report.starts],
      [t('label.attendanceRate'), report.attendance.pct],
    ]));

    const COLS = [
      ['MIN', 'col.minutes'], ['PTS', 'col.pts'], ['REB', 'col.reb'], ['FG%', 'col.fgPct'],
      ['3PM', 'col.threePm'], ['FTM', 'col.ftm'], ['AST', 'col.ast'], ['STL', 'col.stl'],
      ['BLK', 'col.blk'], ['TO', 'col.to'], ['PF', 'col.pf'],
    ];
    const table = h('table', { class: 'grid' },
      h('thead', {}, h('tr', {},
        h('th', {}, t('col.date')), h('th', {}, t('col.opponent')), h('th', {}, t('col.result')),
        ...COLS.map(([abbr]) => h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, abbr))),
      )),
    );
    const tb = h('tbody');
    if (!report.games.length) {
      tb.append(h('tr', {}, h('td', { colspan: 15, class: 'muted' }, t('msg.noLine'))));
    }
    for (const l of report.games) {
      tb.append(h('tr', {},
        textCell(String(l.date).slice(0, 10), { class: 'date' }),
        textCell(l.opponent),
        h('td', {}, l.result ? resultTag(l.result, t) : statusTag(l.status, t)),
        numCell(l.minutes, t), numCell(l.pts, t), numCell(l.reb, t), numCell(l.fg_pct, t),
        numCell(l.three_pm, t), numCell(l.ftm, t), numCell(l.assists, t),
        numCell(l.steals, t), numCell(l.blocks, t), numCell(l.turnovers, t), numCell(l.fouls, t),
      ));
    }
    table.append(tb);
    if (report.games.length) {
      const tot = report.totals;
      table.append(h('tfoot', {}, h('tr', {},
        h('td', { colspan: 3 }, t('msg.totalRow')),
        numCell(tot.minutes, t), numCell(tot.pts, t), numCell(tot.reb, t), numCell(tot.fg_pct, t),
        numCell(tot.three_pm, t), numCell(tot.ftm, t), numCell(tot.assists, t),
        numCell(tot.steals, t), numCell(tot.blocks, t), numCell(tot.turnovers, t), numCell(tot.fouls, t),
      )));
    }
    body.append(h('div', { class: 'table-wrap' }, table));
    body.append(h('div', { class: 'legend' },
      ...COLS.map(([abbr, key]) => h('span', { class: 'legend-item' }, h('bdi', { dir: 'ltr' }, abbr), ' = ', t(key))),
    ));

    body.append(h('h3', {}, t('label.attendanceRate')));
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'grid' },
      h('thead', {}, h('tr', {},
        ...['col.present', 'col.absent', 'col.late', 'col.excused', 'col.recorded', 'col.rate'].map((k) => h('th', { class: 'num' }, t(k))),
      )),
      h('tbody', {}, h('tr', {},
        numCell(report.attendance.present, t), numCell(report.attendance.absent, t),
        numCell(report.attendance.late, t), numCell(report.attendance.excused, t),
        numCell(report.attendance.recorded, t), numCell(report.attendance.pct, t),
      )),
    )));

    body.append(h('h3', {}, t('label.evaluations')));
    const et = h('table', { class: 'grid' },
      h('thead', {}, h('tr', {}, h('th', {}, t('col.criterion')), h('th', { class: 'num' }, t('label.latest')), h('th', { class: 'num' }, t('label.average')))),
    );
    const eb = h('tbody');
    for (const c of Object.keys(report.evaluation_summary.averages)) {
      eb.append(h('tr', {},
        textCell(t('crit.' + c)),
        numCell(report.evaluation_summary.latest ? report.evaluation_summary.latest[c] : null, t),
        numCell(report.evaluation_summary.averages[c], t),
      ));
    }
    et.append(eb);
    body.append(h('div', { class: 'table-wrap' }, et));

    const notes = [];
    if (report.missing.games_without_line) notes.push(t('msg.missingGames', { n: report.missing.games_without_line }));
    if (!report.attendance.recorded) notes.push(t('msg.missingSessions', { n: 1 }));
    if (report.evaluation_summary.criteria_without_scores.length) {
      notes.push(`${t('label.evaluations')}: ${report.evaluation_summary.criteria_without_scores.map((c) => t('crit.' + c)).join('، ')} — ${t('msg.notAvailable')}`);
    }
    const n = missingNotes(notes, t);
    if (n) body.append(n);
  }

  if (report.report === 'team') {
    const m = report.matches;
    body.append(h('h2', {}, `${t('label.teamReport')} — ${report.subject.name}`));
    body.append(metrics([
      [t('col.gamesPlayed'), m.played],
      [t('label.wins'), m.wins],
      [t('label.draws'), m.draws],
      [t('label.losses'), m.losses],
      [t('label.pointsFor'), m.points_for],
      [t('label.pointsAgainst'), m.points_against],
      [t('label.attendanceRate'), report.attendance.pct],
    ]));

    body.append(h('h3', {}, t('label.games')));
    const rt = h('table', { class: 'grid' },
      h('thead', {}, h('tr', {},
        h('th', {}, t('col.date')), h('th', {}, t('col.opponent')),
        h('th', { class: 'num' }, t('col.score')), h('th', {}, t('col.periods')), h('th', {}, t('col.result')),
      )),
    );
    const rb = h('tbody');
    for (const r of report.games) {
      rb.append(h('tr', {},
        textCell(String(r.date).slice(0, 10), { class: 'date' }),
        textCell(r.opponent),
        h('td', { class: 'num' }, h('bdi', { dir: 'ltr' }, `${r.our_score} - ${r.their_score}`)),
        h('td', { class: 'quarters' }, periodText(r.periods, t)),
        h('td', {}, r.result ? resultTag(r.result, t) : statusTag(r.status, t)),
      ));
    }
    rt.append(rb);
    body.append(h('div', { class: 'table-wrap' }, rt));

    body.append(h('h3', {}, t('label.player')));
    const pt = h('table', { class: 'grid compact-names' },
      h('thead', {}, h('tr', {},
        h('th', {}, t('col.name')), h('th', { class: 'num' }, t('col.jersey')),
        h('th', { class: 'num' }, t('col.gamesPlayed')), h('th', { class: 'num' }, t('col.starts')), h('th', { class: 'num' }, 'PTS'),
        h('th', { class: 'num' }, 'REB'), h('th', { class: 'num' }, 'AST'),
        h('th', { class: 'num' }, 'FG%'), h('th', { class: 'num' }, t('col.attendance')),
      )),
    );
    const pb = h('tbody');
    for (const p of report.players) {
      pb.append(h('tr', {},
        textCell(p.name, { class: 'name' }),
        numCell(p.jersey, t),
        numCell(p.games_played, t),
        numCell(p.starts, t),
        numCell(p.pts_avg, t),
        numCell(p.reb_avg, t),
        numCell(p.ast_avg, t),
        numCell(p.fg_pct, t),
        numCell(p.attendance_pct, t),
      ));
    }
    pt.append(pb);
    body.append(h('div', { class: 'table-wrap' }, pt));

    const notes = [];
    if (report.missing.players_without_lines.length) notes.push(t('msg.playersWithoutLines', { names: report.missing.players_without_lines.join('، ') }));
    if (report.missing.matches_without_box_score) notes.push(t('msg.missingGames', { n: report.missing.matches_without_box_score }));
    if (report.missing.sessions_without_attendance) notes.push(t('msg.missingSessions', { n: report.missing.sessions_without_attendance }));
    const n = missingNotes(notes, t);
    if (n) body.append(n);
  }

  if (report.report === 'attendance') {
    body.append(h('h2', {}, t('label.attendanceReport') + (report.team ? ' — ' + report.subject.name : '')));
    body.append(metrics([
      [t('label.sessions'), report.totals.sessions],
      [t('col.present'), report.totals.present],
      [t('col.absent'), report.totals.absent],
      [t('col.late'), report.totals.late],
      [t('col.excused'), report.totals.excused],
      [t('label.attendanceRate'), report.totals.pct],
    ]));

    body.append(h('h3', {}, t('label.sessions')));
    const st = h('table', { class: 'grid' },
      h('thead', {}, h('tr', {},
        h('th', {}, t('col.date')), h('th', {}, t('col.session')),
        ...['col.present', 'col.absent', 'col.late', 'col.excused', 'col.recorded', 'col.rate'].map((k) => h('th', { class: 'num' }, t(k))),
      )),
    );
    const sb = h('tbody');
    for (const s of report.sessions) {
      sb.append(h('tr', {},
        textCell(String(s.date).slice(0, 10), { class: 'date' }),
        textCell(s.title || '—'),
        numCell(s.present, t), numCell(s.absent, t), numCell(s.late, t),
        numCell(s.excused, t), numCell(s.recorded, t), numCell(s.pct, t),
      ));
    }
    st.append(sb);
    body.append(h('div', { class: 'table-wrap' }, st));

    body.append(h('h3', {}, t('label.player')));
    const pt = h('table', { class: 'grid' },
      h('thead', {}, h('tr', {},
        h('th', {}, t('col.name')), h('th', { class: 'num' }, t('col.jersey')),
        ...['col.present', 'col.absent', 'col.late', 'col.excused', 'col.recorded', 'col.rate'].map((k) => h('th', { class: 'num' }, t(k))),
      )),
    );
    const pb = h('tbody');
    for (const p of report.players) {
      pb.append(h('tr', {},
        textCell(p.name, { class: 'name' }), numCell(p.jersey, t),
        numCell(p.present, t), numCell(p.absent, t), numCell(p.late, t),
        numCell(p.excused, t), numCell(p.recorded, t), numCell(p.pct, t),
      ));
    }
    pt.append(pb);
    body.append(h('div', { class: 'table-wrap' }, pt));

    const notes = [];
    if (report.missing.sessions_without_records) notes.push(t('msg.missingSessions', { n: report.missing.sessions_without_records }));
    const n = missingNotes(notes, t);
    if (n) body.append(n);
  }

  return wrap;
}
