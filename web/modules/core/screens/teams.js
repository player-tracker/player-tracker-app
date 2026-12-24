// Teams: the unit everything else hangs on (players, sessions, evaluations).

import { h, card, emptyState, button, iconButton, field, textInput, select, pill, confirmDialog, formDialog, toast } from '../ui.js';
import { createView } from '../view.js';
import { count } from '../i18n.js';

export const teamsScreen = {
  id: 'teams',
  icon: 'team',
  titleKey: 'nav.teams',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'teams.title', subtitleKey: 'teams.subtitle', iconName: 'team' });
    // the branch list the form's picker is built from; paint() receives it but openForm() runs
    // outside paint, so it is kept here as well
    let branchList = [];

    async function load() {
      const [teams, players, branches] = await Promise.all([
        ctx.api.teams.list({ select: '*', order: 'name.asc' }),
        ctx.api.players.list({ select: 'id,team_id,active' }),
        // the branch list is small and it is what the form's picker is built from; a build that
        // has not got the branches table yet must still open this screen, so a failure is empty
        ctx.api.branches.list().catch(() => []),
      ]);
      const counts = new Map();
      for (const player of players || []) {
        counts.set(player.team_id, (counts.get(player.team_id) || 0) + 1);
      }
      const branchName = new Map((branches || []).map((b) => [b.id, b.name]));
      branchList = branches || [];
      return { teams: teams || [], counts, branches: branches || [], branchName };
    }

    function paint({ teams, counts, branches, branchName }) {
      const t = view.t.bind(view);
      const head = view.header([
        button(t('teams.add'), { onClick: () => openForm(null), iconName: 'plus' }),
      ]);

      if (!teams.length) {
        view.paint(
          head,
          card(
            emptyState({
              title: t('teams.emptyTitle'),
              body: t('teams.emptyBody'),
              actionLabel: t('teams.add'),
              onAction: () => openForm(null),
              iconName: 'team',
            }),
          ),
        );
        return;
      }

      const grid = h(
        'div',
        { class: 'ptc-grid' },
        teams.map((team) =>
          card(
            h(
              'div',
              { class: 'ptc-card-head' },
              h(
                'div',
                { class: 'ptc-card-title' },
                h('h2', { class: 'ptc-h2', text: team.name }),
                team.age_group ? pill(team.age_group, 'navy') : null,
              ),
              h(
                'div',
                { class: 'ptc-card-actions' },
                iconButton('edit', t('common.edit'), () => openForm(team)),
                iconButton('trash', t('common.delete'), () => remove(team), 'danger'),
              ),
            ),
            h('p', { class: 'ptc-muted', text: count(view.locale, 'player', counts.get(team.id) || 0) }),
            h('p', {
              class: `ptc-muted${team.branch_id ? '' : ' ptc-muted-soft'}`,
              text: team.branch_id ? branchName.get(team.branch_id) || t('teams.noBranch') : t('teams.noBranch'),
            }),
          ),
        ),
      );
      view.paint(head, grid);
    }

    function openForm(team) {
      const t = view.t.bind(view);
      const draft = { name: team?.name || '', age_group: team?.age_group || '', branch_id: team?.branch_id || '' };
      formDialog({
        title: team ? t('teams.edit') : t('teams.add'),
        submitLabel: t('common.save'),
        cancelLabel: t('common.cancel'),
        build: () =>
          h(
            'div',
            { class: 'ptc-form-body' },
            field({
              label: t('teams.name'),
              input: textInput({ value: draft.name, onInput: (v) => (draft.name = v) }),
            }),
            field({
              label: t('teams.ageGroup'),
              hint: t('teams.ageGroupHint'),
              input: textInput({ value: draft.age_group, onInput: (v) => (draft.age_group = v) }),
            }),
            // The branch is optional: a coach can write the team now and say where it trains later,
            // and the branches screen shows how many are still waiting for one.
            branchList.length
              ? field({
                  label: t('teams.branch'),
                  hint: t('teams.branchHint'),
                  input: select({
                    name: 'branch_id',
                    value: draft.branch_id,
                    onChange: (v) => (draft.branch_id = v),
                    options: [
                      { value: '', label: t('teams.noBranch') },
                      ...branchList.map((b) => ({ value: b.id, label: b.name })),
                    ],
                  }),
                })
              : null,
          ),
        onSubmit: async () => {
          if (!draft.name.trim()) throw new Error(t('teams.nameRequired'));
          try {
            const payload = { name: draft.name.trim(), age_group: draft.age_group.trim(), branch_id: draft.branch_id || null };
            if (team) await ctx.api.teams.update(team.id, payload);
            else await ctx.api.teams.create(payload);
          } catch (err) {
            throw new Error(err.code === 'plan_limit_teams' ? t('teams.planLimit') : view.errorText(err));
          }
          controller.refresh();
          toast(t('common.saved'));
        },
      });
    }

    async function remove(team) {
      const t = view.t.bind(view);
      const ok = await confirmDialog({
        title: t('teams.deleteTitle'),
        body: t('teams.deleteBody'),
        confirmLabel: t('common.delete'),
        cancelLabel: t('common.cancel'),
      });
      if (!ok) return;
      try {
        await ctx.api.teams.remove(team.id);
        controller.refresh();
        toast(t('common.deleted'));
      } catch (err) {
        view.showError(err);
      }
    }

    const controller = {
      refresh: () => view.run(load, paint),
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
