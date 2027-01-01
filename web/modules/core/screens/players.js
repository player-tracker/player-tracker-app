// Players: roster per team, with the fields the database actually has.

import {
  h,
  card,
  emptyState,
  button,
  iconButton,
  field,
  textInput,
  select,
  pill,
  confirmDialog,
  formDialog,
  toast,
  ageFrom,
  debounce,
} from '../ui.js';
import { createView } from '../view.js';

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];

export const playersScreen = {
  id: 'players',
  icon: 'player',
  titleKey: 'nav.players',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'players.title', iconName: 'player' });
    const state = { teamId: ctx.params?.teamId || null, search: '', activeOnly: false, teams: [], players: [] ,
        heightStatus: {},
        heightFilter: 'all'};

    async function load() {
      const teams = (await ctx.api.teams.list({ select: 'id,name', order: 'name.asc' })) || [];
      state.teams = teams;
      if (!state.teamId && teams.length) state.teamId = teams[0].id;
      if (state.teamId && !teams.some((team) => team.id === state.teamId)) state.teamId = teams[0]?.id || null;
      const players = state.teamId
        ? (await ctx.api.players.byTeam(state.teamId)) || []
        : (await ctx.api.players.list({ select: '*', order: 'name.asc' })) || [];
      state.players = players;
      // the federation height check, one call for the whole academy; a failure must not break the list
      try {
        const rows = (await ctx.api.players.heightStatus()) || [];
        state.heightStatus = Object.fromEntries(rows.map((r) => [r.player_id, r]));
      } catch (err) {
        state.heightStatus = {};
      }
      return { teams, players };
    }

    function filtered() {
      const term = state.search.trim().toLowerCase();
      return state.players.filter((player) => {
        if (state.activeOnly && player.active === false) return false;
        if (state.heightFilter && state.heightFilter !== 'all') {
          const st = (state.heightStatus || {})[player.id];
          const status = st ? st.status : 'unknown';
          if (state.heightFilter === 'noMeasure' && status !== 'unknown') return false;
          if (state.heightFilter === 'meets' && status !== 'meets') return false;
          if (state.heightFilter === 'below' && status !== 'below') return false;
        }
        if (!term) return true;
        return String(player.name || '').toLowerCase().includes(term) || String(player.jersey ?? '') === term;
      });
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
                view.run(load, paint);
              },
            },
            team.name,
          ),
        ),
      );

      const search = h('input', {
        class: 'ptc-input ptc-search',
        type: 'search',
        placeholder: t('players.search'),
        value: state.search,
        attrs: { 'aria-label': t('players.search') },
        onInput: debounce((value) => {
          state.search = value;
          renderList();
        }),
      });

      const activeToggle = h(
        'label',
        { class: 'ptc-check' },
        h('input', {
          type: 'checkbox',
          checked: state.activeOnly,
          onChange: (e) => {
            state.activeOnly = e.target.checked;
            renderList();
          },
        }),
        h('span', { text: t('players.activeOnly') }),
      );

      // the question a coach asks before a measurement day: who is below the minimum, and how many
      const countBy = (want) =>
        state.players.filter((p) => {
          const st = (state.heightStatus || {})[p.id];
          return (st ? st.status : 'unknown') === want;
        }).length;
      const belowCount = countBy('below');
      const chip = (id, label) =>
        h(
          'button',
          {
            type: 'button',
            class: `ptc-chip${state.heightFilter === id ? ' is-active' : ''}`,
            attrs: { role: 'tab', 'aria-selected': state.heightFilter === id ? 'true' : 'false' },
            onClick: () => {
              state.heightFilter = id;
              paint();
            },
          },
          label,
        );
      const heightChips = h(
        'div',
        { class: 'ptc-chips', attrs: { role: 'tablist', 'aria-label': t('players.minHeight') } },
        chip('all', t('players.filterAll')),
        chip('meets', t('players.filterMeets')),
        chip('below', `${t('players.filterBelow')} (${belowCount})`),
        chip('noMeasure', t('players.filterNoMeasure')),
      );
      const heightCaption = h('p', { class: 'ptc-muted', text: t('players.heightCaption') });

      const listHost = h('div', { class: 'ptc-list-host' });
      const summary = h('p', { class: 'ptc-muted' });

      function renderList() {
        const t2 = view.t.bind(view);
        const rows = filtered();
        summary.textContent = `${rows.length} / ${state.players.length}`;
        if (!rows.length) {
          listHost.replaceChildren(
            emptyState({
              title: state.players.length ? t2('players.noMatch') : t2('players.emptyTitle'),
              body: state.players.length ? null : t2('players.emptyBody'),
              actionLabel: state.players.length ? null : t2('players.add'),
              onAction: state.players.length ? null : () => openForm(null),
              iconName: 'player',
            }),
          );
          return;
        }
        listHost.replaceChildren(
          h(
            'ul',
            { class: 'ptc-list' },
            rows.map((player) =>
              h(
                'li',
                { class: 'ptc-row' },
                h(
                  'div',
                  { class: 'ptc-row-main' },
                  h(
                    'div',
                    { class: 'ptc-row-title' },
                    player.jersey !== null && player.jersey !== undefined
                      ? h('span', { class: 'ptc-jersey', text: `#${player.jersey}` })
                      : null,
                    h('strong', { text: player.name }),
                    player.active === false ? pill(t2('players.inactive'), 'bad') : null,
                  ),
                  h(
                    'div',
                    { class: 'ptc-row-meta' },
                    h('span', { text: player.position && player.position !== 'غير محدد' ? t2(`position.${player.position}`) : t2('position.none') }),
                    player.birth_date
                      ? h('span', { text: `${t2('players.age')}: ${ageFrom(player.birth_date) ?? '—'}` })
                      : null,
                    // current height and weight, shown when a coach has measured the child
                    player.height_cm != null || player.weight_kg != null
                      ? h('span', {
                          text: [
                            player.height_cm != null ? `${Number(player.height_cm)} ${t2('players.cm')}` : null,
                            player.weight_kg != null ? `${Number(player.weight_kg)} ${t2('players.kg')}` : null,
                          ].filter(Boolean).join(' · '),
                        })
                      : null,
                    (() => {
                      const std = (state.heightStatus || {})[player.id];
                      if (!std || std.status === 'unknown' || std.delta_cm == null) return null;
                      const above = Number(std.delta_cm) >= 0;
                      return h('span', {
                        class: `ptc-hint ${above ? 'is-ok' : 'is-warn'}`,
                        text: `${t2(above ? 'players.aboveMin' : 'players.belowMin')}${Math.abs(Number(std.delta_cm))} ${t2('players.cm')}`,
                      });
                    })(),
                    player.guardian_phone
                      ? h('a', { class: 'ptc-link', href: `tel:${player.guardian_phone}`, text: player.guardian_phone })
                      : null,
                  ),
                ),
                h(
                  'div',
                  { class: 'ptc-card-actions' },
                  iconButton('edit', t2('common.edit'), () => openForm(player)),
                  iconButton('trash', t2('common.delete'), () => remove(player), 'danger'),
                ),
              ),
            ),
          ),
        );
      }

      view.paint(
        view.header([]),
        teamChips,
        // The add button sits with the search box instead of in the screen header: one row the thumb
        // reaches without travelling, and one row less between the top of the screen and the list.
        h('div', { class: 'ptc-toolbar' }, search, button(t('players.add'), { onClick: () => openForm(null), iconName: 'plus' }), activeToggle, summary),
        heightChips,
        heightCaption,
        card(listHost),
      );
      renderList();
    }

    function openForm(player) {
      const t = view.t.bind(view);
      const draft = {
        name: player?.name || '',
        team_id: player?.team_id || state.teamId,
        birth_date: player?.birth_date || '',
        jersey: player?.jersey ?? '',
        position: player?.position && player.position !== 'غير محدد' ? player.position : '',
        guardian_name: player?.guardian_name || '',
        guardian_phone: player?.guardian_phone || '',
        gender: player?.gender || '',
        height_cm: player?.height_cm ?? '',
        weight_kg: player?.weight_kg ?? '',
        active: player ? player.active !== false : true,
      };

      formDialog({
        title: player ? t('players.edit') : t('players.add'),
        submitLabel: t('common.save'),
        cancelLabel: t('common.cancel'),
        build: () =>
          h(
            'div',
            { class: 'ptc-form-body ptc-form-2' },
            field({ label: t('players.name'), input: textInput({ value: draft.name, onInput: (v) => (draft.name = v) }) }),
            field({
              label: t('players.team'),
              input: select({
                value: draft.team_id,
                options: state.teams.map((team) => ({ value: team.id, label: team.name })),
                onChange: (v) => (draft.team_id = v),
              }),
            }),
            field({
              label: t('players.birthDate'),
              input: textInput({ type: 'date', value: draft.birth_date, onInput: (v) => (draft.birth_date = v) }),
            }),
            field({
              label: t('players.jersey'),
              input: textInput({ type: 'number', min: 0, max: 99, value: draft.jersey, onInput: (v) => (draft.jersey = v) }),
            }),
            field({
              label: t('players.position'),
              input: select({
                value: draft.position,
                options: [{ value: '', label: t('position.none') }, ...POSITIONS.map((p) => ({ value: p, label: t(`position.${p}`) }))],
                onChange: (v) => (draft.position = v),
              }),
            }),
            field({
              label: t('players.gender'),
              input: select({
                value: draft.gender,
                options: [
                  { value: '', label: t('gender.none') },
                  { value: 'male', label: t('gender.male') },
                  { value: 'female', label: t('gender.female') },
                ],
                onChange: (v) => (draft.gender = v),
              }),
            }),
            field({
              label: t('players.height'),
              input: textInput({ type: 'number', min: 50, max: 250, value: draft.height_cm, onInput: (v) => (draft.height_cm = v) }),
              hint: t('players.barefoot'),   // trainers add 2cm and change the answer
            }),
            field({
              label: t('players.weight'),
              input: textInput({ type: 'number', min: 10, max: 250, value: draft.weight_kg, onInput: (v) => (draft.weight_kg = v) }),
            }),
            field({
              label: t('players.guardianName'),
              input: textInput({ value: draft.guardian_name, onInput: (v) => (draft.guardian_name = v) }),
            }),
            field({
              label: t('players.guardianPhone'),
              input: textInput({ type: 'tel', value: draft.guardian_phone, onInput: (v) => (draft.guardian_phone = v) }),
            }),
            h(
              'label',
              { class: 'ptc-check' },
              h('input', {
                type: 'checkbox',
                checked: draft.active,
                onChange: (e) => (draft.active = e.target.checked),
              }),
              h('span', { text: t('players.active') }),
            ),
          ),
        onSubmit: async () => {
          if (!draft.name.trim()) throw new Error(t('players.nameRequired'));
          if (!draft.team_id) throw new Error(t('players.teamRequired'));
          const body = {
            name: draft.name.trim(),
            team_id: draft.team_id,
            birth_date: draft.birth_date || null,
            jersey: draft.jersey === '' ? null : Math.max(0, Math.min(99, Number(draft.jersey))),
            // the column is NOT NULL with a documented default; an empty choice is not null
            position: draft.position || 'غير محدد',
            guardian_name: draft.guardian_name.trim(),
            guardian_phone: draft.guardian_phone.trim(),
            // null means not measured, never 0: a child is not zero centimetres tall
            gender: draft.gender || null,
            height_cm: draft.height_cm === '' ? null : Number(draft.height_cm),
            weight_kg: draft.weight_kg === '' ? null : Number(draft.weight_kg),
            active: !!draft.active,
          };
          try {
            if (player) await ctx.api.players.update(player.id, body);
            else await ctx.api.players.create(body);
          } catch (err) {
            throw new Error(err.code === 'plan_limit_players' ? t('error.plan_limit_players') : view.errorText(err));
          }
          controller.refresh();
          toast(t('common.saved'));
        },
      });
    }

    async function remove(player) {
      const t = view.t.bind(view);
      const ok = await confirmDialog({
        title: t('players.deleteTitle'),
        body: t('players.deleteBody'),
        confirmLabel: t('common.delete'),
        cancelLabel: t('common.cancel'),
      });
      if (!ok) return;
      try {
        await ctx.api.players.remove(player.id);
        controller.refresh();
        toast(t('common.deleted'));
      } catch (err) {
        view.showError(err);
      }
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
