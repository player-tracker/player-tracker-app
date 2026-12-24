// Box score entry for one match, with the live score check the finalize step
// enforces. A player with the "played" box unchecked has no line at all: he is
// shown as "did not play", never as a line of zeros.
//
// Two layouts from one state: a wide table from 900px up, and one card per
// player below that, where the key numbers are visible and the full line opens
// on a tap. Both write to the same row objects, so nothing can drift.

import { h, clear, statusTag, message } from './dom.mjs';
import { describeLine } from '../core/formulas.mjs';

const NUM_FIELDS = [
  ['minutes', 'col.minutes'],
  ['fgm', 'col.fgm'], ['fga', 'col.fga'],
  ['three_pm', 'col.threePm'], ['three_pa', 'col.threePa'],
  ['ftm', 'col.ftm'], ['fta', 'col.fta'],
  ['off_reb', 'col.oreb'], ['def_reb', 'col.dreb'],
  ['assists', 'col.ast'], ['steals', 'col.stl'], ['blocks', 'col.blk'],
  ['turnovers', 'col.to'], ['fouls', 'col.pf'],
];
const ABBR = ['MIN', 'FGM', 'FGA', '3PM', '3PA', 'FTM', 'FTA', 'OREB', 'DREB', 'AST', 'STL', 'BLK', 'TO', 'PF'];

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

  // one editable row per player, shared by both layouts
  const state = new Map();
  for (const p of players) {
    const line = lineByPlayer.get(p.id) || null;
    const values = {};
    for (const [f] of NUM_FIELDS) values[f] = line ? Number(line[f] || 0) : 0;
    state.set(p.id, {
      player: p, line, played: Boolean(line), starter: line ? Boolean(line.is_starter) : false,
      values, dirty: false, inputs: {}, playedBoxes: [], starterBoxes: [], derived: [],
    });
  }

  const checkLine = h('div', { class: 'score-check' });

  /** Every stat input of a row is bound to the same value; typing in one
   *  mirrors the other layout so the two never disagree. */
  function bindInput(row, f) {
    const inp = h('input', {
      type: 'number', min: 0, class: 'stat-input', value: row.values[f], disabled: !row.played,
      oninput: (e) => {
        const v = Number(e.target.value);
        row.values[f] = Number.isFinite(v) && v >= 0 ? v : 0;
        for (const other of row.inputs[f] || []) if (other !== e.target) other.value = row.values[f];
        row.dirty = true;
        recompute();
      },
    });
    (row.inputs[f] = row.inputs[f] || []).push(inp);
    return inp;
  }

  function bindPlayed(row) {
    const box = h('input', {
      type: 'checkbox', checked: row.played,
      onchange: (e) => {
        row.played = e.target.checked;
        row.dirty = true;
        for (const b of row.playedBoxes) b.checked = row.played;
        for (const s of row.starterBoxes) s.disabled = !row.played;
        for (const f of NUM_FIELDS.map(([k]) => k)) for (const inp of row.inputs[f] || []) inp.disabled = !row.played;
        recompute();
      },
    });
    row.playedBoxes.push(box);
    return box;
  }

  function bindStarter(row) {
    const box = h('input', {
      type: 'checkbox', checked: row.starter, disabled: !row.played,
      onchange: (e) => {
        row.starter = e.target.checked;
        row.dirty = true;
        for (const b of row.starterBoxes) b.checked = row.starter;
      },
    });
    row.starterBoxes.push(box);
    return box;
  }

  function derivedGroup(row) {
    const g = { pts: h('span'), reb: h('span'), fg: h('span') };
    row.derived.push(g);
    return g;
  }

  function recompute() {
    let boxTotal = 0;
    let playedCount = 0;
    for (const row of state.values()) {
      if (!row.played) {
        for (const el of row.derived) {
          el.pts.textContent = t('msg.noLine');
          el.pts.classList.add('na');
          el.reb.textContent = '—';
          el.fg.textContent = '—';
          el.fg.classList.remove('na');
        }
        continue;
      }
      const d = describeLine(row.values);
      boxTotal += d.pts;
      playedCount += 1;
      for (const el of row.derived) {
        el.pts.textContent = String(d.pts);
        el.pts.classList.remove('na');
        el.reb.textContent = String(d.reb);
        el.fg.textContent = d.fg_pct === null ? t('msg.notAvailable') : String(d.fg_pct);
        el.fg.classList.toggle('na', d.fg_pct === null);
      }
    }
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

  // ---------- wide table (900px and up) ----------
  const table = h('table', { class: 'grid boxscore desk-only' },
    h('thead', {}, h('tr', {},
      h('th', { class: 'center' }, t('label.played')),
      h('th', { class: 'center' }, t('label.starter')),
      h('th', {}, t('col.name')),
      h('th', { class: 'num' }, t('col.jersey')),
      ...NUM_FIELDS.map(([, key], i) => h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, ABBR[i]))),
      h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, 'PTS')),
      h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, 'REB')),
      h('th', { class: 'num' }, h('bdi', { dir: 'ltr' }, 'FG%')),
    )),
  );
  const tbody = h('tbody');
  for (const row of state.values()) {
    const g = derivedGroup(row);
    tbody.append(h('tr', {},
      h('td', { class: 'center' }, bindPlayed(row)),
      h('td', { class: 'center' }, bindStarter(row)),
      h('td', { class: 'name' }, row.player.name),
      h('td', { class: 'num' }, h('bdi', { dir: 'ltr' }, String(row.player.jersey ?? '—'))),
      ...NUM_FIELDS.map(([f]) => h('td', { class: 'num' }, bindInput(row, f))),
      h('td', { class: 'num' }, g.pts),
      h('td', { class: 'num' }, g.reb),
      h('td', { class: 'num' }, g.fg),
    ));
  }
  table.append(tbody);

  // ---------- phone cards (below 900px) ----------
  const cards = h('div', { class: 'box-cards phone-only' });
  for (const row of state.values()) {
    const g = derivedGroup(row);
    const details = h('details', { class: 'player-card' },
      h('summary', {},
        h('span', { class: 'pc-name' }, row.player.name),
        h('span', { class: 'pc-jersey' }, h('bdi', { dir: 'ltr' }, `#${row.player.jersey ?? '—'}`)),
        h('span', { class: 'pc-key' }, h('bdi', { dir: 'ltr' }, 'PTS'), ' ', g.pts),
        h('span', { class: 'pc-key' }, h('bdi', { dir: 'ltr' }, 'REB'), ' ', g.reb),
        h('span', { class: 'pc-key' }, h('bdi', { dir: 'ltr' }, 'FG%'), ' ', g.fg),
      ),
      h('div', { class: 'pc-body' },
        h('div', { class: 'pc-toggles' },
          h('label', {}, bindPlayed(row), ' ', t('label.played')),
          h('label', {}, bindStarter(row), ' ', t('label.starter')),
        ),
        h('div', { class: 'pc-grid' },
          ...NUM_FIELDS.map(([f, key], i) => h('label', { class: 'pc-field' },
            h('span', {}, h('bdi', { dir: 'ltr' }, ABBR[i])),
            bindInput(row, f),
          )),
        ),
      ),
    );
    cards.append(details);
  }

  wrap.append(h('div', { class: 'table-wrap wide desk-only' }, table), cards);
  wrap.append(h('div', { class: 'legend' },
    ...NUM_FIELDS.map(([, key], i) => h('span', { class: 'legend-item' },
      h('bdi', { dir: 'ltr' }, ABBR[i]), ' = ', t(key))),
    h('span', { class: 'legend-item' }, h('bdi', { dir: 'ltr' }, 'PTS'), ' = ', t('col.pts')),
    h('span', { class: 'legend-item' }, h('bdi', { dir: 'ltr' }, 'REB'), ' = ', t('col.reb')),
    h('span', { class: 'legend-item' }, h('bdi', { dir: 'ltr' }, 'FG%'), ' = ', t('col.fgPct')),
  ));
  wrap.append(checkLine);

  // ---------- quarters and overtime ----------
  const existingPeriods = await shell.api.request(`/api/game_periods?select=*&game_id=eq.${encodeURIComponent(id)}&order=period.asc`);
  const periodState = new Map();
  for (const per of existingPeriods || []) {
    periodState.set(per.period, { id: per.id, label: per.label || '', our: per.our_score, their: per.their_score, deleted: false });
  }
  const defaultLabel = (n) => (n <= 4 ? 'Q' + n : 'OT' + (n - 4));
  for (let n = 1; n <= 4; n += 1) {
    if (!periodState.has(n)) periodState.set(n, { id: null, label: defaultLabel(n), our: 0, their: 0, deleted: false });
  }

  const periodsBox = h('section', { class: 'periods' });
  const periodsBody = h('div', { class: 'periods-grid' });
  const periodsSum = h('div', { class: 'score-check' });
  const periodActions = h('div', { class: 'actions' },
    h('button', {
      class: 'btn small',
      onclick: () => {
        const next = Math.max(...periodState.keys()) + 1;
        if (next > 8) return;
        periodState.set(next, { id: null, label: defaultLabel(next), our: 0, their: 0, deleted: false });
        drawPeriods();
      },
    }, t('btn.addPeriod')),
    h('button', {
      class: 'btn small primary',
      onclick: async (e) => {
        e.target.disabled = true;
        try {
          for (const [n, row] of periodState) {
            if (row.deleted) {
              if (row.id) await shell.api.request(`/api/game_periods/${row.id}`, { method: 'DELETE' });
              periodState.delete(n);
              continue;
            }
            const body = { period: n, label: row.label || defaultLabel(n), our_score: Number(row.our || 0), their_score: Number(row.their || 0) };
            if (!row.id && !body.our_score && !body.their_score) continue;
            if (row.id) {
              if (row.dirty) { await shell.api.request(`/api/game_periods/${row.id}`, { method: 'PATCH', body }); row.dirty = false; }
            } else {
              const made = await shell.api.request('/api/game_periods', { method: 'POST', body: { game_id: id, ...body } });
              row.id = made.id; row.dirty = false;
            }
          }
          shell.notify('ok', t('msg.saved'));
          shell.navigate(`matches/${id}/box`);
        } catch (err) {
          if (err.code === 'period_total_mismatch') {
            const d = err.details || {};
            message(status, 'err', t('msg.periodMismatch', { our: d.our_total, their: d.their_total, match: `${d.our_score}-${d.their_score}` }));
          } else {
            message(status, 'err', t('msg.error', { message: err.message }));
          }
          e.target.disabled = false;
        }
      },
    }, t('btn.savePeriods')),
  );

  function recomputePeriods() {
    let our = 0; let their = 0; let rows = 0;
    for (const row of periodState.values()) {
      if (row.deleted) continue;
      our += Number(row.our || 0);
      their += Number(row.their || 0);
      if (row.id || Number(row.our || 0) || Number(row.their || 0)) rows += 1;
    }
    clear(periodsSum);
    const ok = rows === 0 || (our === Number(match.our_score) && their === Number(match.their_score));
    periodsSum.className = 'score-check ' + (ok ? 'ok' : 'warn');
    periodsSum.append(
      h('span', {}, `${t('label.total')}: `, h('bdi', { dir: 'ltr' }, `${our} - ${their}`)),
      h('span', {}, `${t('label.ourScore')} / ${t('label.theirScore')}: `, h('bdi', { class: 'score-big', dir: 'ltr' }, `${match.our_score} - ${match.their_score}`)),
      h('span', {}, rows === 0 ? t('msg.noPeriods') : ok ? t('msg.periodsMatch') : t('msg.periodsDiffer')),
    );
  }

  function drawPeriods() {
    clear(periodsBody);
    for (const [n, row] of [...periodState.entries()].sort((a, b) => a[0] - b[0])) {
      if (row.deleted) continue;
      periodsBody.append(h('div', { class: 'period-row' },
        h('span', { class: 'period-label' }, row.label || defaultLabel(n)),
        h('input', {
          type: 'number', min: 0, value: row.our, class: 'stat-input',
          oninput: (e) => { row.our = Number(e.target.value) || 0; row.dirty = true; recomputePeriods(); },
        }),
        h('span', { class: 'muted' }, '-'),
        h('input', {
          type: 'number', min: 0, value: row.their, class: 'stat-input',
          oninput: (e) => { row.their = Number(e.target.value) || 0; row.dirty = true; recomputePeriods(); },
        }),
        h('button', { class: 'btn small danger', onclick: () => { row.deleted = true; drawPeriods(); } }, t('btn.delete')),
      ));
    }
    recomputePeriods();
  }

  periodsBox.append(h('h3', {}, t('label.periods')), periodsBody, periodsSum, periodActions);
  wrap.append(periodsBox);
  drawPeriods();

  const actions = h('div', { class: 'actions' },
    h('button', {
      class: 'btn primary',
      onclick: async (e) => {
        e.target.disabled = true;
        try {
          let created = 0; let updated = 0; let removed = 0;
          for (const row of state.values()) {
            const hasLine = Boolean(row.line);
            if (!row.played && hasLine) {
              if (!confirm(t('msg.confirmDeleteLine', { name: row.player.name }))) continue;
              await shell.api.request(`/api/match_stats/${row.line.id}`, { method: 'DELETE' });
              row.line = null; row.dirty = false; removed += 1;
              continue;
            }
            if (!row.played) continue;
            const body = { minutes: row.values.minutes, is_starter: row.starter };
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
              } else if (err.code === 'player_not_on_game_team') {
                message(status, 'err', t('msg.error', { message: err.message }));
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
            } else if (err.code === 'period_total_mismatch') {
              const d = err.details || {};
              message(status, 'err', t('msg.periodMismatch', { our: d.our_total, their: d.their_total, match: `${d.our_score}-${d.their_score}` }));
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
