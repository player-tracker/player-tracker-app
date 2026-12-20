// Box score entry for one match, with the live score check the finalize step
// enforces. A player with the "played" box unchecked has no line at all: he is
// shown as "did not play", never as a line of zeros.

import { h, clear, statusTag, message } from './dom.mjs';
import { describeLine, points, rebounds, percentage } from '../core/formulas.mjs';

const NUM_FIELDS = [
  ['minutes', 'col.minutes'],
  ['fgm', 'col.fgm'], ['fga', 'col.fga'],
  ['three_pm', 'col.threePm'], ['three_pa', 'col.threePa'],
  ['ftm', 'col.ftm'], ['fta', 'col.fta'],
  ['off_reb', 'col.oreb'], ['def_reb', 'col.dreb'],
  ['assists', 'col.ast'], ['steals', 'col.stl'], ['blocks', 'col.blk'],
  ['turnovers', 'col.to'], ['fouls', 'col.pf'],
];

export async function renderBoxScore(shell, { id }) {
  const t = shell.t;
  const wrap = h('section', { class: 'panel' });
  const match = await shell.api.request(`/api/matches/${id}`);
  const teams = await shell.teams();
  const team = teams.find((tm) => tm.id === match.team_id) || null;
  const players = await shell.players(match.team_id);
  const existing = await shell.api.request(`/api/match_stats?select=*&game_id=eq.${encodeURIComponent(id)}`);
  const lineByPlayer = new Map((existing || []).map((l) => [l.player_id, l]));

  wrap.append(h('div', { class: 'panel-head' },
    h('h1', {}, `${t('btn.boxScore')} — ${match.opponent}`),
    h('div', { class: 'actions' },
      h('a', { class: 'btn', href: '#/matches' }, t('btn.back')),
      h('a', { class: 'btn', href: `#/matches/${id}/edit` }, t('btn.edit')),
    ),
  ));

  wrap.append(h('div', { class: 'match-head' },
    h('div', {}, h('span', { class: 'muted' }, t('label.team') + ': '), team ? team.name : '—'),
    h('div', {}, h('span', { class: 'muted' }, t('label.date') + ': '), h('bdi', { dir: 'ltr' }, String(match.date).slice(0, 10))),
    h('div', {}, h('span', { class: 'muted' }, t('label.ourScore') + ': '), h('bdi', { dir: 'ltr' }, String(match.our_score)), ' / ',
      h('span', { class: 'muted' }, t('label.theirScore') + ': '), h('bdi', { dir: 'ltr' }, String(match.their_score))),
    h('div', {}, statusTag(match.status, t)),
  ));

  const status = h('div', { class: 'msg', role: 'status', 'aria-live': 'polite' });
  wrap.append(status);

  if (!players.length) {
    wrap.append(h('p', { class: 'muted' }, t('msg.emptyPlayers')));
    return wrap;
  }

  // one editable row per player
  const state = new Map();
  for (const p of players) {
    const line = lineByPlayer.get(p.id) || null;
    const values = {};
    for (const [f] of NUM_FIELDS) values[f] = line ? Number(line[f] || 0) : 0;
    state.set(p.id, { player: p, line, played: Boolean(line), values, dirty: false });
  }

  // Short column heads keep 18 columns on one screen; the legend under the
  // table spells them out in Arabic with their unit.
  const ABBR = ['MIN', 'FGM', 'FGA', '3PM', '3PA', 'FTM', 'FTA', 'OREB', 'DREB', 'AST', 'STL', 'BLK', 'TO', 'PF'];
  const table = h('table', { class: 'grid boxscore' });
  const thead = h('thead', {}, h('tr', {},
    h('th', { class: 'center' }, t('label.played')),
    h('th', {}, t('col.name')),
    h('th', { class: 'num' }, t('col.jersey')),
    ...NUM_FIELDS.map(([, key], i) => h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, ABBR[i]))),
    h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, 'PTS')),
    h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, 'REB')),
    h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, 'FG%')),
  ));
  table.append(thead);
  const tbody = h('tbody');
  const totalCell = h('tfoot');
  const checkLine = h('div', { class: 'score-check' });

  function recompute() {
    let boxTotal = 0;
    let playedCount = 0;
    for (const [, row] of state) {
      const el = row.derived;
      if (!row.played) {
        el.pts.textContent = t('msg.noLine');
        el.pts.classList.add('na');
        el.reb.textContent = '—';
        el.fg.textContent = '—';
        continue;
      }
      playedCount += 1;
      const d = describeLine(row.values);
      boxTotal += d.pts;
      el.pts.textContent = String(d.pts);
      el.pts.classList.remove('na');
      el.reb.textContent = String(d.reb);
      el.fg.textContent = d.fg_pct === null ? t('msg.notAvailable') : String(d.fg_pct);
      el.fg.classList.toggle('na', d.fg_pct === null);
    }
    totalCell.innerHTML = '';
    totalCell.append(h('tr', {},
      h('td', { colspan: 2 }, t('msg.totalRow')),
      h('td', { class: 'num' }, ''),
      ...NUM_FIELDS.map(() => h('td', { class: 'num' }, '')),
      h('td', { class: 'num' }, h('bdi', { dir: 'ltr' }, String(boxTotal))),
      h('td', { class: 'num' }, ''),
      h('td', { class: 'num' }, ''),
    ));
    const teamScore = Number(match.our_score);
    const diff = teamScore - boxTotal;
    clear(checkLine);
    checkLine.className = 'score-check ' + (diff === 0 ? 'ok' : 'warn');
    checkLine.append(
      h('span', {}, `${t('label.ourScore')}: `, h('bdi', { dir: 'ltr' }, String(teamScore))),
      h('span', {}, `${t('msg.totalRow')} (PTS): `, h('bdi', { dir: 'ltr' }, String(boxTotal))),
      h('span', {}, diff === 0 ? t('msg.scoreMatch', { pts: boxTotal }) : t('msg.scoreMismatch', { team: teamScore, box: boxTotal, diff: Math.abs(diff) })),
      h('span', { class: 'muted' }, `${t('label.player')}: ${playedCount}`),
    );
  }

  for (const [playerId, row] of state) {
    const p = row.player;
    const cells = [];
    const playedBox = h('input', {
      type: 'checkbox',
      checked: row.played,
      onchange: (e) => {
        row.played = e.target.checked;
        row.dirty = true;
        for (const inp of numInputs) inp.disabled = !row.played;
        recompute();
      },
    });
    const numInputs = [];
    for (const [f] of NUM_FIELDS) {
      const inp = h('input', {
        type: 'number', min: 0, class: 'stat-input', value: row.values[f], disabled: !row.played,
        oninput: (e) => {
          const v = Number(e.target.value);
          row.values[f] = Number.isFinite(v) && v >= 0 ? v : 0;
          row.dirty = true;
          recompute();
        },
      });
      numInputs.push(inp);
      cells.push(h('td', { class: 'num' }, inp));
    }
    const pts = h('td', { class: 'num' });
    const reb = h('td', { class: 'num' });
    const fg = h('td', { class: 'num' });
    row.derived = { pts, reb, fg };

    tbody.append(h('tr', {},
      h('td', {}, playedBox),
      h('td', { class: 'name' }, p.name),
      h('td', { class: 'num' }, h('bdi', { dir: 'ltr' }, String(p.jersey ?? '—'))),
      ...cells,
      pts, reb, fg,
    ));
  }
  table.append(tbody, totalCell);

  wrap.append(h('div', { class: 'table-wrap wide' }, table));
  wrap.append(h('div', { class: 'legend' },
    ...NUM_FIELDS.map(([, key], i) => h('span', { class: 'legend-item' },
      h('bdi', { dir: 'ltr' }, ABBR[i]), ' = ', t(key))),
    h('span', { class: 'legend-item' }, h('bdi', { dir: 'ltr' }, 'PTS'), ' = ', t('col.pts')),
    h('span', { class: 'legend-item' }, h('bdi', { dir: 'ltr' }, 'REB'), ' = ', t('col.reb')),
    h('span', { class: 'legend-item' }, h('bdi', { dir: 'ltr' }, 'FG%'), ' = ', t('col.fgPct')),
  ));
  wrap.append(checkLine);

  const actions = h('div', { class: 'actions' },
    h('button', {
      class: 'btn primary',
      onclick: async (e) => {
        e.target.disabled = true;
        try {
          let created = 0; let updated = 0; let removed = 0;
          for (const [, row] of state) {
            const hasLine = Boolean(row.line);
            if (!row.played && hasLine) {
              if (!confirm(t('msg.confirmDeleteLine', { name: row.player.name }))) continue;
              await shell.api.request(`/api/match_stats/${row.line.id}`, { method: 'DELETE' });
              row.line = null; row.dirty = false; removed += 1;
              continue;
            }
            if (!row.played) continue;
            const body = { minutes: row.values.minutes };
            for (const [f] of NUM_FIELDS.slice(1)) body[f] = row.values[f];
            try {
              if (!hasLine) {
                const made = await shell.api.request('/api/match_stats', { method: 'POST', body: { game_id: id, player_id: row.player.id, ...body } });
                row.line = made; row.dirty = false; created += 1;
              } else if (row.dirty) {
                const patched = await shell.api.request(`/api/match_stats/${row.line.id}`, { method: 'PATCH', body });
                row.line = patched; row.dirty = false; updated += 1;
              }
            } catch (err) {
              if (err.code === 'invalid_stat_line') {
                const fields = (err.details || []).map((d) => `${d.field} (${d.code})`).join('، ');
                message(status, 'err', t('msg.lineInvalid', { name: row.player.name, fields }));
              } else {
                message(status, 'err', t('msg.error', { message: err.message }));
              }
              e.target.disabled = false;
              return;
            }
          }
          shell.notify('ok', t('msg.savedLines', { n: created + updated }));
          if (!created && !updated && removed) shell.notify('ok', t('msg.deleted'));
          shell.invalidate('players');
          shell.navigate(`matches/${id}/box`);
        } catch (err) {
          message(status, 'err', t('msg.error', { message: err.message }));
          e.target.disabled = false;
        }
      },
    }, t('btn.saveLines')),
    match.status === 'scheduled'
      ? h('button', {
        class: 'btn primary',
        onclick: async (e) => {
          e.target.disabled = true;
          try {
            const res = await shell.api.request(`/api/matches/${id}/finalize`, { method: 'POST' });
            shell.notify('ok', t('msg.finalized') + ' ' + t('msg.scoreMatch', { pts: res.box_total }));
            shell.navigate(`matches/${id}/box`);
          } catch (err) {
            if (err.code === 'score_mismatch') {
              const d = err.details || {};
              message(status, 'err', t('msg.scoreMismatch', { team: d.our_score, box: d.box_total, diff: Math.abs(d.difference ?? 0) }));
            } else if (err.code === 'match_cancelled') {
              message(status, 'err', t('msg.cancelledMatch'));
            } else {
              message(status, 'err', t('msg.error', { message: err.message }));
            }
            e.target.disabled = false;
          }
        },
      }, t('btn.finalize'))
      : null,
    h('a', { class: 'btn', href: '#/matches' }, t('btn.back')),
  );
  wrap.append(actions);

  recompute();
  return wrap;
}
