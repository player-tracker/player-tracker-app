// Evaluations: 1-5 per skill, behaviour in its own column, discipline never scored,
// the coach and the date always attached.

import { h, card, emptyState, button, field, textInput, textArea, select, pill, toast, fmtDate, todayIso } from '../ui.js';
import { createView } from '../view.js';
import { CRITERIA, CRITERIA_LABEL, SCORE_MAX, SCORE_MIN, buildEvaluation, averageScore, emptyScores } from '../models/evaluations.js';

export const evaluationsScreen = {
  id: 'evaluations',
  icon: 'chart',
  titleKey: 'nav.evaluations',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'evaluations.title', iconName: 'chart' });
    const state = {
      teams: [],
      teamId: ctx.params?.teamId || null,
      players: [],
      playerId: ctx.params?.playerId || null,
      history: [],
      scores: emptyScores(),
      behaviour: null,
      note: '',
      date: todayIso(),
    };

    async function load() {
      state.teams = (await ctx.api.teams.list({ select: 'id,name', order: 'name.asc' })) || [];
      if (!state.teamId && state.teams.length) state.teamId = state.teams[0].id;
      if (state.teamId && !state.teams.some((team) => team.id === state.teamId)) state.teamId = state.teams[0]?.id || null;
      state.players = state.teamId ? (await ctx.api.players.byTeam(state.teamId)) || [] : [];
      if (!state.playerId || !state.players.some((p) => p.id === state.playerId)) state.playerId = state.players[0]?.id || null;
      state.history = state.playerId ? (await ctx.api.evaluations.byPlayer(state.playerId, 20)) || [] : [];
      return state;
    }

    function scoreRow(labelKey, value, onPick) {
      const group = h('div', { class: 'ptc-seg ptc-seg-score', attrs: { role: 'radiogroup', 'aria-label': view.t(labelKey) } });
      for (let score = SCORE_MIN; score <= SCORE_MAX; score += 1) {
        group.append(
          h(
            'button',
            {
              type: 'button',
              class: `ptc-seg-btn${value === score ? ' is-active' : ''}`,
              attrs: { role: 'radio', 'aria-checked': value === score ? 'true' : 'false' },
              onClick: () => onPick(score),
            },
            String(score),
          ),
        );
      }
      group.append(
        h(
          'button',
          {
            type: 'button',
            class: `ptc-seg-btn ptc-seg-clear${value == null ? ' is-active' : ''}`,
            attrs: { role: 'radio', 'aria-checked': value == null ? 'true' : 'false' },
            title: view.t('common.none'),
            onClick: () => onPick(null),
          },
          '—',
        ),
      );
      return h('div', { class: 'ptc-score-row' }, h('span', { class: 'ptc-score-label', text: view.t(labelKey) }), group);
    }

    function paint() {
      const t = view.t.bind(view);

      if (!state.teams.length) {
        view.paint(
          view.header(),
          card(
            emptyState({
              title: t('players.noTeamTitle'),
              body: t('players.noTeamBody'),
              actionLabel: t('teams.add'),
              onAction: () => (typeof ctx.onNavigate === 'function' ? ctx.onNavigate('teams') : null),
              iconName: 'team',
            }),
          ),
        );
        return;
      }

      const teamChips = h(
        'div',
        { class: 'ptc-chips', attrs: { role: 'tablist', 'aria-label': t('players.team') } },
        state.teams.map((team) =>
          h(
            'button',
            {
              type: 'button',
              class: `ptc-chip${team.id === state.teamId ? ' is-active' : ''}`,
              attrs: { role: 'tab', 'aria-selected': team.id === state.teamId ? 'true' : 'false' },
              onClick: () => {
                state.teamId = team.id;
                state.playerId = null;
                controller.refresh();
              },
            },
            team.name,
          ),
        ),
      );

      if (!state.players.length) {
        view.paint(
          view.header(),
          teamChips,
          card(
            emptyState({
              title: t('players.emptyTitle'),
              body: t('players.emptyBody'),
              actionLabel: t('players.add'),
              onAction: () => (typeof ctx.onNavigate === 'function' ? ctx.onNavigate('players', { teamId: state.teamId }) : null),
              iconName: 'player',
            }),
          ),
        );
        return;
      }

      const playerPicker = h(
        'select',
        {
          class: 'ptc-input',
          attrs: { 'aria-label': t('evaluations.pickPlayer') },
          onChange: (e) => {
            state.playerId = e.target.value;
            state.scores = emptyScores();
            state.behaviour = null;
            state.note = '';
            controller.refresh();
          },
        },
        ...state.players.map((player) => {
          const option = h('option', { value: player.id, text: player.jersey != null ? `#${player.jersey} ${player.name}` : player.name });
          if (player.id === state.playerId) option.selected = true;
          return option;
        }),
      );

      const scoresHost = h('div', { class: 'ptc-scores' });
      const averageHost = h('span', { class: 'ptc-avg' });

      function renderScores() {
        scoresHost.replaceChildren(
          ...CRITERIA.map((key) =>
            scoreRow(CRITERIA_LABEL[key], state.scores[key], (value) => {
              state.scores[key] = value;
              renderScores();
              renderAverage();
            }),
          ),
        );
        renderAverage();
      }
      function renderAverage() {
        const avg = averageScore(state.scores);
        averageHost.textContent = avg == null ? '' : `${view.t('evaluations.average')}: ${avg} ${view.t('evaluations.ofFive')}`;
      }
      renderScores();

      const coachName = ctx.me?.display_name || ctx.me?.email || t('evaluations.noCoach');

      const behaviourHost = h('div', { class: 'ptc-behaviour' });
      function renderBehaviour() {
        behaviourHost.replaceChildren(
          scoreRow('evaluations.behaviour', state.behaviour, (value) => {
            state.behaviour = value;
            renderBehaviour();
          }),
        );
      }
      renderBehaviour();

      const saveBtn = button(t('evaluations.save'), {
        onClick: async () => {
          const invalid = CRITERIA.some((key) => state.scores[key] != null && !(state.scores[key] >= 1 && state.scores[key] <= 5));
          if (invalid) {
            toast(t('evaluations.invalidScore'), 'bad');
            return;
          }
          if (!state.playerId) {
            toast(t('evaluations.playerRequired'), 'bad');
            return;
          }
          try {
            const body = buildEvaluation({
              playerId: state.playerId,
              teamId: state.teamId,
              coachId: ctx.me?.user_id || null,
              date: state.date || todayIso(),
              scores: state.scores,
              behaviour: state.behaviour,
              note: state.note,
            });
            await ctx.api.evaluations.create(body);
            toast(t('evaluations.saved'));
            state.scores = emptyScores();
            state.behaviour = null;
            state.note = '';
            state.date = todayIso();
            controller.refresh();
          } catch (err) {
            view.showError(err, view.errorText(err));
          }
        },
      });

      const history = state.history.length
        ? h(
            'ul',
            { class: 'ptc-list' },
            state.history.map((row) =>
              h(
                'li',
                { class: 'ptc-row' },
                h(
                  'div',
                  { class: 'ptc-row-main' },
                  h(
                    'div',
                    { class: 'ptc-row-title' },
                    h('strong', { text: fmtDate(row.date, view.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) }),
                    averageScore(row) != null ? pill(`${averageScore(row)} ${t('evaluations.ofFive')}`, 'navy') : null,
                    row.behaviour != null ? pill(`${t('evaluations.behaviour')}: ${row.behaviour}`, 'info') : null,
                  ),
                  row.note ? h('p', { class: 'ptc-note', text: row.note }) : null,
                  h(
                    'div',
                    { class: 'ptc-row-meta' },
                    ...CRITERIA.filter((key) => row[key] != null).map((key) => h('span', { text: `${t(CRITERIA_LABEL[key])}: ${row[key]}` })),
                  ),
                ),
              ),
            ),
          )
        : emptyState({ title: t('evaluations.emptyTitle'), body: t('evaluations.emptyBody'), iconName: 'chart' });

      view.paint(
        view.header(),
        teamChips,
        card(h('div', { class: 'ptc-form-body' }, h('label', { class: 'ptc-field' }, h('span', { class: 'ptc-label', text: t('evaluations.pickPlayer') }), playerPicker))),
        card(
          h('div', { class: 'ptc-card-head' }, h('h2', { class: 'ptc-h2', text: t('evaluations.newFor') }), averageHost),
          h('h3', { class: 'ptc-h3', text: t('evaluations.criteria') }),
          h('p', { class: 'ptc-hint', text: t('evaluations.weights') }),
          scoresHost,
          h('h3', { class: 'ptc-h3', text: t('evaluations.behaviour') }),
          h('p', { class: 'ptc-hint', text: t('evaluations.behaviourHint') }),
          behaviourHost,
          h(
            'div',
            { class: 'ptc-form-body ptc-form-2' },
            field({ label: t('evaluations.date'), input: textInput({ type: 'date', value: state.date, onInput: (v) => (state.date = v) }) }),
            field({ label: t('evaluations.coach'), input: h('div', { class: 'ptc-readonly', text: coachName }) }),
          ),
          field({ label: t('evaluations.note'), input: textArea({ value: state.note, rows: 2, onInput: (v) => (state.note = v) }) }),
          h('div', { class: 'ptc-actions-end' }, saveBtn),
        ),
        card(h('h2', { class: 'ptc-h2', text: t('evaluations.history') }), history),
      );
    }

    const controller = {
      refresh: () => view.run(load, () => paint()),
      setLocale(locale) {
        view.setLocale(locale);
        controller.refresh();
      },
      destroy() {},
    };
    controller.refresh();
    return controller;
  },
};
