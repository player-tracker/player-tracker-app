// Matches list and the match form (create / edit).
//
// Two layouts from the same rows: a table from 900px up, and one card per match
// below that, where the actions sit in a row under the score instead of behind
// a sideways scroll.

import { h, clear, numCell, textCell, statusTag, resultTag, message, formatStamp } from './dom.mjs';

const STATUSES = ['scheduled', 'finished', 'cancelled'];

export async function renderMatches(shell, { query }) {
  const t = shell.t;
  const wrap = h('section', { class: 'panel' });
  wrap.append(h('div', { class: 'panel-head' },
    h('h1', {}, t('nav.matches')),
    h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: '#/matches/new' }, t('btn.newMatch'))),
  ));

  const teams = await shell.teams();
  const teamFilter = query.get('team') || '';
  const statusFilter = query.get('status') || '';

  wrap.append(h('div', { class: 'filters' },
    h('label', {}, t('label.team'),
      h('select', {
        onchange: (e) => {
          const u = new URLSearchParams(location.hash.split('?')[1] || '');
          if (e.target.value) u.set('team', e.target.value); else u.delete('team');
          shell.navigate('matches' + (u.toString() ? '?' + u.toString() : ''));
        },
      },
        h('option', { value: '' }, t('label.allTeams')),
        ...teams.map((tm) => h('option', { value: tm.id, selected: tm.id === teamFilter }, tm.name)),
      ),
    ),
    h('label', {}, t('label.status'),
      h('select', {
        onchange: (e) => {
          const u = new URLSearchParams(location.hash.split('?')[1] || '');
          if (e.target.value) u.set('status', e.target.value); else u.delete('status');
          shell.navigate('matches' + (u.toString() ? '?' + u.toString() : ''));
        },
      },
        h('option', { value: '' }, '—'),
        ...STATUSES.map((s) => h('option', { value: s, selected: s === statusFilter }, t('status.' + (s === 'finished' ? 'final' : s)))),
      ),
    ),
  ));

  const status = h('div', { class: 'msg', role: 'status', 'aria-live': 'polite' });
  wrap.append(status);

  let path = '/api/matches?select=*&order=date.desc';
  if (teamFilter) path += `&team_id=eq.${encodeURIComponent(teamFilter)}`;
  if (statusFilter) path += `&status=eq.${statusFilter === 'finished' ? 'final' : statusFilter}`;
  const rows = await shell.api.request(path);
  const list = Array.isArray(rows) ? rows : [];
  const teamName = new Map(teams.map((tm) => [tm.id, tm.name]));

  if (!list.length) {
    wrap.append(h('p', { class: 'muted' }, t('msg.emptyMatches')));
    return wrap;
  }

  async function finalize(m) {
    try {
      const res = await shell.api.request(`/api/matches/${m.id}/finalize`, { method: 'POST' });
      message(status, 'ok', t('msg.finalized') + ' ' + t('msg.scoreMatch', { pts: res.box_total }));
      shell.notify('ok', t('msg.finalized'));
      shell.navigate('matches');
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
    }
  }

  async function remove(m) {
    if (!confirm(t('msg.confirmDelete', { opponent: m.opponent, date: m.date }))) return;
    try {
      await shell.api.request(`/api/matches/${m.id}`, { method: 'DELETE' });
      shell.notify('ok', t('msg.deleted'));
      shell.navigate('matches');
    } catch (err) {
      message(status, 'err', t('msg.error', { message: err.message }));
    }
  }

  /** The same four actions, used by the table and by the phone card. */
  function actionsFor(m, result) {
    return h('div', { class: 'row-actions' },
      h('a', { class: 'btn small', href: `#/matches/${m.id}/box` }, t('btn.boxScore')),
      m.status === 'scheduled'
        ? h('button', { class: 'btn small primary', onclick: (e) => { e.target.disabled = true; finalize(m); } }, t('btn.finalize'))
        : null,
      h('a', { class: 'btn small', href: `#/matches/${m.id}/edit` }, t('btn.edit')),
      shell.role === 'owner'
        ? h('button', { class: 'btn small danger', onclick: () => remove(m) }, t('btn.delete'))
        : null,
    );
  }

  // ---------- table, 900px and up ----------
  const table = h('table', { class: 'grid desk-only' },
    h('thead', {}, h('tr', {},
      h('th', {}, t('col.date')),
      h('th', {}, t('label.team')),
      h('th', {}, t('col.opponent')),
      h('th', { class: 'num' }, t('col.matchScore')),
      h('th', {}, t('col.result')),
      h('th', {}, t('col.status')),
      h('th', {}, t('col.action')),
    )),
  );
  const tbody = h('tbody');

  // ---------- cards, below 900px ----------
  const cards = h('div', { class: 'match-cards phone-only' });

  for (const m of list) {
    const result = m.status === 'final' ? (m.our_score > m.their_score ? 'W' : m.our_score < m.their_score ? 'L' : 'D') : null;
    tbody.append(h('tr', {},
      textCell(m.date, { class: 'date' }),
      textCell(teamName.get(m.team_id) || '—'),
      textCell(m.opponent),
      h('td', { class: 'num' }, h('bdi', { dir: 'ltr' }, `${m.our_score} - ${m.their_score}`)),
      h('td', {}, resultTag(result, t)),
      h('td', {}, statusTag(m.status, t)),
      h('td', {}, actionsFor(m, result)),
    ));

    cards.append(h('article', { class: 'match-card' },
      h('header', { class: 'mc-head' },
        h('span', { class: 'mc-date' }, h('bdi', { dir: 'ltr' }, String(m.date).slice(0, 10))),
        statusTag(m.status, t),
      ),
      h('div', { class: 'mc-teams' },
        h('span', { class: 'mc-team' }, teamName.get(m.team_id) || '—'),
        h('span', { class: 'mc-vs' }, '×'),
        h('span', { class: 'mc-opp' }, m.opponent),
      ),
      h('div', { class: 'mc-score' },
        h('bdi', { dir: 'ltr', class: 'mc-numbers' }, `${m.our_score} - ${m.their_score}`),
        resultTag(result, t),
      ),
      actionsFor(m, result),
    ));
  }
  table.append(tbody);

  wrap.append(h('div', { class: 'table-wrap desk-only' }, table), cards);
  return wrap;
}

export async function renderMatchForm(shell, { mode, id }) {
  const t = shell.t;
  const teams = await shell.teams();
  const isEdit = mode === 'edit';
  let match = { team_id: teams[0] ? teams[0].id : '', date: new Date().toISOString().slice(0, 10), opponent: '', our_score: 0, their_score: 0, status: 'scheduled' };
  if (isEdit) match = await shell.api.request(`/api/matches/${id}`);

  const wrap = h('section', { class: 'panel' });
  wrap.append(h('div', { class: 'panel-head' },
    h('h1', {}, isEdit ? t('btn.edit') : t('btn.newMatch')),
    h('a', { class: 'btn', href: '#/matches' }, t('btn.back')),
  ));

  const status = h('div', { class: 'msg', role: 'status', 'aria-live': 'polite' });
  const fields = {
    team_id: h('select', { required: true }, ...teams.map((tm) => h('option', { value: tm.id, selected: tm.id === match.team_id }, tm.name))),
    date: h('input', { type: 'date', value: String(match.date).slice(0, 10), required: true }),
    opponent: h('input', { type: 'text', value: match.opponent || '', required: true, placeholder: t('label.opponent') }),
    our_score: h('input', { type: 'number', min: 0, value: match.our_score ?? 0 }),
    their_score: h('input', { type: 'number', min: 0, value: match.their_score ?? 0 }),
    status: h('select', {}, ...STATUSES.map((s) => h('option', { value: s, selected: (match.status === 'final' ? 'finished' : match.status) === s }, t('status.' + (s === 'finished' ? 'final' : s))))),
  };

  const form = h('form', {
    class: 'form-grid',
    onsubmit: async (e) => {
      e.preventDefault();
      const body = {
        team_id: fields.team_id.value,
        date: fields.date.value,
        opponent: fields.opponent.value.trim(),
        our_score: Number(fields.our_score.value || 0),
        their_score: Number(fields.their_score.value || 0),
        status: fields.status.value,
      };
      try {
        if (isEdit) {
          await shell.api.request(`/api/matches/${id}`, { method: 'PATCH', body });
          shell.notify('ok', t('msg.saved'));
          shell.navigate('matches');
        } else {
          const created = await shell.api.request('/api/matches', { method: 'POST', body });
          shell.notify('ok', t('msg.saved'));
          shell.navigate(`matches/${created.id}/box`);
        }
      } catch (err) {
        message(status, 'err', t('msg.error', { message: err.message }));
      }
    },
  },
    h('label', {}, t('label.team'), fields.team_id),
    h('label', {}, t('label.date'), fields.date),
    h('label', {}, t('label.opponent'), fields.opponent),
    h('label', {}, t('label.ourScore'), fields.our_score),
    h('label', {}, t('label.theirScore'), fields.their_score),
    h('label', {}, t('label.status'), fields.status),
    h('div', { class: 'form-actions' },
      h('button', { class: 'btn primary', type: 'submit' }, t('btn.save')),
      h('a', { class: 'btn', href: '#/matches' }, t('btn.cancel')),
    ),
  );
  wrap.append(status, form);
  return wrap;
}
