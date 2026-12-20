// Courts: the conflict guard for sessions. Two sessions on the same court at the
// same time are rejected by the database (session_conflict), so this screen exists.

import { h, card, emptyState, button, iconButton, field, textInput, confirmDialog, formDialog, toast } from '../ui.js';
import { createView } from '../view.js';

export const courtsScreen = {
  id: 'courts',
  icon: 'court',
  titleKey: 'nav.courts',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'courts.title', subtitleKey: 'courts.subtitle', iconName: 'court' });

    async function load() {
      return (await ctx.api.courts.list({ select: '*', order: 'name.asc' })) || [];
    }

    function paint(courts) {
      const t = view.t.bind(view);
      const head = view.header([button(t('courts.add'), { onClick: () => openForm(null), iconName: 'plus' })]);
      if (!courts.length) {
        view.paint(
          head,
          card(
            emptyState({
              title: t('courts.emptyTitle'),
              body: t('courts.emptyBody'),
              actionLabel: t('courts.add'),
              onAction: () => openForm(null),
              iconName: 'court',
            }),
          ),
        );
        return;
      }
      view.paint(
        head,
        ctx.me?.plan === 'free' ? h('p', { class: 'ptc-banner ptc-banner-info', text: t('courts.proOnly') }) : null,
        card(
          h(
            'ul',
            { class: 'ptc-list' },
            courts.map((court) =>
              h(
                'li',
                { class: 'ptc-row' },
                h('div', { class: 'ptc-row-main' }, h('div', { class: 'ptc-row-title' }, h('strong', { text: court.name }))),
                h(
                  'div',
                  { class: 'ptc-card-actions' },
                  iconButton('edit', t('common.edit'), () => openForm(court)),
                  iconButton('trash', t('common.delete'), () => remove(court), 'danger'),
                ),
              ),
            ),
          ),
        ),
      );
    }

    function openForm(court) {
      const t = view.t.bind(view);
      const draft = { name: court?.name || '' };
      formDialog({
        title: court ? t('common.edit') : t('courts.add'),
        submitLabel: t('common.save'),
        cancelLabel: t('common.cancel'),
        build: () =>
          field({
            label: t('courts.name'),
            input: textInput({ value: draft.name, onInput: (v) => (draft.name = v) }),
          }),
        onSubmit: async () => {
          if (!draft.name.trim()) throw new Error(t('courts.nameRequired'));
          try {
            if (court) await ctx.api.courts.update(court.id, { name: draft.name.trim() });
            else await ctx.api.courts.create({ name: draft.name.trim() });
          } catch (err) {
            throw new Error(view.errorText(err));
          }
          controller.refresh();
          toast(t('common.saved'));
        },
      });
    }

    async function remove(court) {
      const t = view.t.bind(view);
      const ok = await confirmDialog({
        title: t('courts.deleteTitle'),
        body: t('courts.deleteBody'),
        confirmLabel: t('common.delete'),
        cancelLabel: t('common.cancel'),
      });
      if (!ok) return;
      try {
        await ctx.api.courts.remove(court.id);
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
