// Dashboard: one call to GET /api/dashboard (final shape, docs/API-CONTRACTS.md §10).
// Every number comes from the server; a missing measurement is shown as "—" with a
// reason, never as 0. Nothing here recomputes totals from lists.

import { h, card, emptyState, button, statCard, fmtDate, fmtTime, pill, skeleton } from '../ui.js';
import { createView } from '../view.js';
import { loadDashboard } from '../models/dashboard.js';

export const dashboardScreen = {
  id: 'dashboard',
  icon: 'grid',
  titleKey: 'nav.dashboard',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'dashboard.title', iconName: 'grid' });

    const load = () => loadDashboard(ctx.api);

    function go(moduleId, params) {
      if (typeof ctx.onNavigate === 'function') ctx.onNavigate(moduleId, params);
    }

    function pct(value) {
      return value === null ? null : `${value}%`;
    }

    function paint(data) {
      const t = view.t.bind(view);
      const plan = ctx.me?.plan;
      const role = data.role || ctx.me?.role || null;

      const head = view.header([
        plan ? pill(`${t('dashboard.planLabel')}: ${plan === 'pro' ? t('dashboard.planPro') : t('dashboard.planFree')}`, plan === 'pro' ? 'ok' : 'neutral') : null,
      ]);

      if (!data.teams) {
        view.paint(
          head,
          card(
            emptyState({
              title: t('dashboard.startTitle'),
              body: t('dashboard.startBody'),
              actionLabel: t('dashboard.startAction'),
              onAction: () => go('teams'),
              iconName: 'team',
            }),
          ),
        );
        return;
      }

      const kpis = h(
        'div',
        { class: 'ptc-stats' },
        statCard({ label: t('dashboard.statTeams'), value: String(data.teams), tone: 'navy' }),
        statCard({ label: t('dashboard.statPlayers'), value: String(data.active_players) }),
        statCard({ label: t('dashboard.statSessionsMonth'), value: String(data.sessions_this_month) }),
        statCard({
          label: t('dashboard.statAttendance'),
          value: pct(data.attendance_pct) ?? '—',
          hint: data.attendance_pct === null ? t('dashboard.noRecords') : null,
          tone: data.attendance_pct === null ? 'muted' : data.attendance_pct >= 80 ? 'ok' : 'warn',
        }),
        statCard({
          label: t('dashboard.statEvaluation'),
          value: data.evaluation_avg === null ? '—' : `${data.evaluation_avg} / 5`,
          hint: data.evaluation_avg === null ? t('dashboard.noRecords') : null,
          tone: 'navy',
        }),
        data.overdue_invoices === null
          ? null
          : statCard({
              label: t('dashboard.statOverdue'),
              value: String(data.overdue_invoices),
              hint: data.invoices === null ? null : `${data.invoices} ${t('dashboard.statInvoices')}`,
              tone: data.overdue_invoices > 0 ? 'warn' : 'ok',
            }),
      );

      const upcoming = data.upcoming_sessions.length
        ? h(
            'ul',
            { class: 'ptc-list' },
            data.upcoming_sessions.map((session) =>
              h(
                'li',
                { class: 'ptc-row' },
                h(
                  'div',
                  { class: 'ptc-row-main' },
                  h(
                    'div',
                    { class: 'ptc-row-title' },
                    h('strong', { text: session.title || t('trainings.kind.training') }),
                  ),
                  h(
                    'div',
                    { class: 'ptc-row-meta' },
                    h('span', { text: fmtDate(session.date, view.locale, { weekday: 'short', day: 'numeric', month: 'short' }) }),
                    session.start_at ? h('span', { text: fmtTime(session.start_at) }) : null,
                  ),
                ),
                button(t('dashboard.openAttendance'), {
                  kind: 'ghost',
                  onClick: () => go('attendance', { sessionId: session.id }),
                }),
              ),
            ),
          )
        : emptyState({
            title: t('dashboard.noUpcoming'),
            body: null,
            actionLabel: t('dashboard.addSession'),
            onAction: () => go('trainings'),
            iconName: 'whistle',
          });

      view.paint(
        head,
        h(
          'section',
          { class: 'ptc-hero' },
          h(
            'div',
            { class: 'ptc-hero-text' },
            h('span', { class: 'ptc-hero-eyebrow', text: ctx.me?.academy?.name || t('app.academy') }),
            h('h1', { class: 'ptc-hero-title', text: `${t('dashboard.greeting')}${ctx.me?.display_name ? ` · ${ctx.me.display_name}` : ''}` }),
            role ? h('p', { class: 'ptc-hero-sub', text: t(`role.${role}`) }) : null,
          ),
        ),
        kpis,
        card(h('h2', { class: 'ptc-h2', text: t('dashboard.upcoming') }), upcoming),
      );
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
