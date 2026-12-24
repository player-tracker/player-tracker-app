// Branches: the places the academy runs from.
//
// One row per place, with how many teams sit there. The write is the database's to allow: the owner
// and the accountant open and rename a branch, a coach reads them so he knows where a session is.

import { h, card, emptyState, button, iconButton, field, textInput, confirmDialog, formDialog, toast, pill } from '../ui.js';
import { createView } from '../view.js';
import { count } from '../i18n.js';

export const branchesScreen = {
  id: 'branches',
  icon: 'team',
  titleKey: 'nav.branches',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'branches.title', subtitleKey: 'branches.subtitle', iconName: 'team' });

    async function load() {
      const [branches, teams] = await Promise.all([
        ctx.api.branches.list(),
        ctx.api.request('GET', '/api/teams', { query: { select: 'id,branch_id' } }),
      ]);
      const counts = new Map();
      for (const team of teams || []) {
        if (!team.branch_id) continue;
        counts.set(team.branch_id, (counts.get(team.branch_id) || 0) + 1);
      }
      return { branches: branches || [], counts, unplaced: (teams || []).filter((team) => !team.branch_id).length };
    }

    function paint({ branches, counts, unplaced }) {
      const t = view.t.bind(view);
      const head = view.header([button(t('branches.add'), { onClick: () => openForm(null), iconName: 'plus' })]);
      if (!branches.length) {
        view.paint(
          head,
          card(
            emptyState({
              title: t('branches.emptyTitle'),
              body: t('branches.emptyBody'),
              actionLabel: t('branches.add'),
              onAction: () => openForm(null),
              iconName: 'team',
            }),
          ),
        );
        return;
      }
      view.paint(
        head,
        unplaced ? h('p', { class: 'ptc-hint', text: t('branches.unplaced').replace('{n}', count(view.locale, 'team', unplaced)) }) : null,
        card(
          h(
            'ul',
            { class: 'ptc-list' },
            branches.map((branch) =>
              h(
                'li',
                { class: 'ptc-row' },
                h(
                  'div',
                  { class: 'ptc-row-main' },
                  h(
                    'div',
                    { class: 'ptc-row-title' },
                    h('strong', { text: branch.name }),
                    branch.active === false ? pill(t('branches.closed'), 'warn') : null,
                  ),
                  h(
                    'div',
                    { class: 'ptc-row-meta' },
                    // a phone number is a number: it must not reverse inside an Arabic line
                    branch.phone ? h('bdi', { attrs: { dir: 'ltr' }, text: branch.phone }) : null,
                    branch.phone && branch.address ? ' · ' : null,
                    branch.address || null,
                  ),
                  h(
                    'div',
                    { class: 'ptc-row-meta' },
                    t('branches.teams').replace('{n}', count(view.locale, 'team', counts.get(branch.id) || 0)),
                  ),
                ),
                h(
                  'div',
                  { class: 'ptc-card-actions' },
                  iconButton('edit', t('common.edit'), () => openForm(branch)),
                  iconButton('trash', t('common.delete'), () => remove(branch), 'danger'),
                ),
              ),
            ),
          ),
        ),
      );
    }

    function openForm(branch) {
      const t = view.t.bind(view);
      const draft = {
        name: branch?.name || '',
        address: branch?.address || '',
        phone: branch?.phone || '',
        note: branch?.note || '',
        active: branch ? branch.active !== false : true,
      };
      formDialog({
        title: branch ? t('common.edit') : t('branches.add'),
        submitLabel: t('common.save'),
        cancelLabel: t('common.cancel'),
        build: () => [
          field({ label: t('branches.name'), input: textInput({ value: draft.name, onInput: (v) => (draft.name = v) }) }),
          field({ label: t('branches.address'), input: textInput({ value: draft.address, onInput: (v) => (draft.address = v) }) }),
          field({
            label: t('branches.phone'),
            input: textInput({ value: draft.phone, type: 'tel', onInput: (v) => (draft.phone = v) }),
          }),
          field({ label: t('branches.note'), input: textInput({ value: draft.note, onInput: (v) => (draft.note = v) }) }),
          h(
            'label',
            { class: 'ptc-check' },
            h('input', {
              type: 'checkbox',
              checked: draft.active,
              onChange: (event) => (draft.active = event.target.checked),
            }),
            h('span', { text: t('branches.active') }),
          ),
        ],
        onSubmit: async () => {
          if (!draft.name.trim()) throw new Error(t('branches.nameRequired'));
          const body = {
            name: draft.name.trim(),
            address: draft.address.trim(),
            phone: draft.phone.trim(),
            note: draft.note.trim(),
            active: draft.active,
          };
          try {
            if (branch) await ctx.api.request('PATCH', `/api/branches/${branch.id}`, { body });
            else await ctx.api.request('POST', '/api/branches', { body });
          } catch (err) {
            throw new Error(view.errorText(err));
          }
          controller.refresh();
          toast(t('common.saved'));
        },
      });
    }

    async function remove(branch) {
      const t = view.t.bind(view);
      const ok = await confirmDialog({
        title: t('branches.deleteTitle'),
        body: t('branches.deleteBody').replace('{name}', branch.name),
        confirmLabel: t('common.delete'),
        cancelLabel: t('common.cancel'),
      });
      if (!ok) return;
      try {
        await ctx.api.request('DELETE', `/api/branches/${branch.id}`);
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
