// Dashboard: one call to GET /api/dashboard (final shape, docs/API-CONTRACTS.md §10).
// Every number comes from the server; a missing measurement is shown as "—" with a
// reason, never as 0. Nothing here recomputes totals from lists.

import { h, card, emptyState, button, statCard, fmtDate, fmtTime, pill, egp } from '../ui.js';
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

    /** Numbers keep Latin digits and left-to-right order inside an Arabic page. */
    function num(value) {
      return h('span', { class: 'ptc-num', attrs: { dir: 'ltr' }, text: String(value) });
    }

    function paint(data) {
      const t = view.t.bind(view);
      const plan = data.subscription?.plan || ctx.me?.plan;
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
        statCard({ label: t('dashboard.statTeams'), value: num(data.teams), tone: 'navy' }),
        statCard({ label: t('dashboard.statPlayers'), value: num(data.active_players) }),
        statCard({ label: t('dashboard.statSessionsMonth'), value: num(data.sessions_this_month) }),
        statCard({
          label: t('dashboard.statAttendance'),
          value: data.attendance_pct === null ? '—' : num(`${data.attendance_pct}%`),
          hint: data.attendance_pct === null ? t('dashboard.noRecords') : null,
          tone: data.attendance_pct === null ? 'muted' : data.attendance_pct >= 80 ? 'ok' : 'warn',
        }),
        statCard({
          label: t('dashboard.statEvaluation'),
          value: data.evaluation_avg === null ? '—' : num(`${data.evaluation_avg}/5`),
          hint: data.evaluation_avg === null ? t('dashboard.noRecords') : t('dashboard.evaluated', { n: data.evaluated_players_this_month ?? 0 }),
          tone: 'navy',
        }),
        data.pending_approvals
          ? statCard({ label: t('dashboard.pending'), value: num(data.pending_approvals), tone: 'warn' })
          : null,
        data.overdue_invoices === null
          ? null
          : statCard({
              label: t('dashboard.statOverdue'),
              value: num(data.overdue_invoices),
              hint: data.invoices === null ? null : `${data.invoices} ${t('dashboard.statInvoices')}`,
              tone: data.overdue_invoices > 0 ? 'warn' : 'ok',
            }),
      );

      const money =
        data.money === null
          ? null
          : card(
              h('h2', { class: 'ptc-h2', text: t('dashboard.money') }),
              h(
                'dl',
                { class: 'ptc-money' },
                h('div', null, h('dt', { text: t('dashboard.billed') }), h('dd', null, num(egp(data.money.billed_piasters, view.locale)))),
                h('div', null, h('dt', { text: t('dashboard.collected') }), h('dd', null, num(egp(data.money.collected_piasters, view.locale)))),
                h('div', null, h('dt', { text: t('dashboard.outstanding') }), h('dd', null, num(egp(data.money.outstanding_piasters, view.locale)))),
              ),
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
                    h('strong', { text: session.title || t(`trainings.kind.${session.kind || 'training'}`) }),
                    session.team ? pill(session.team, 'navy') : null,
                  ),
                  h(
                    'div',
                    { class: 'ptc-row-meta' },
                    h('span', { text: fmtDate(session.date, view.locale, { weekday: 'short', day: 'numeric', month: 'short' }) }),
                    session.start_at ? h('span', null, num(fmtTime(session.start_at))) : null,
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

      const matches =
        data.upcoming_matches && data.upcoming_matches.count
          ? h(
              'ul',
              { class: 'ptc-list' },
              data.upcoming_matches.rows.map((match) =>
                h(
                  'li',
                  { class: 'ptc-row' },
                  h(
                    'div',
                    { class: 'ptc-row-main' },
                    h('div', { class: 'ptc-row-title' }, h('strong', { text: `${match.team || ''} × ${match.opponent}` })),
                    h(
                      'div',
                      { class: 'ptc-row-meta' },
                      h('span', { text: fmtDate(match.date, view.locale, { weekday: 'short', day: 'numeric', month: 'short' }) }),
                      match.court ? h('span', { text: match.court }) : null,
                      pill(t(`match.status.${match.status || 'scheduled'}`), match.status === 'final' ? 'ok' : 'info'),
                    ),
                  ),
                ),
              ),
            )
          : h('p', { class: 'ptc-muted', text: t('dashboard.noMatches') });

      const trend = (data.attendance_trend || []).length
        ? h(
            'div',
            { class: 'ptc-trend', attrs: { role: 'img', 'aria-label': t('dashboard.trend') } },
            data.attendance_trend.map((week) =>
              h(
                'div',
                { class: 'ptc-trend-col', title: `${fmtDate(week.week, view.locale)}: ${week.pct === null ? t('dashboard.noRecords') : `${week.pct}%`}` },
                h('div', { class: 'ptc-trend-bar' }, h('span', { style: { height: `${week.pct === null ? 0 : Math.max(4, week.pct)}%` } })),
                h('span', { class: 'ptc-trend-label', text: week.pct === null ? '—' : `${Math.round(week.pct)}%` }),
              ),
            ),
          )
        : null;

      const subscription = data.subscription
        ? h(
            'p',
            { class: 'ptc-muted' },
            `${t('dashboard.subscription')}: ${data.subscription.plan === 'pro' ? t('dashboard.planPro') : t('dashboard.planFree')}`,
            data.subscription.renews_on ? ` · ${t('dashboard.renews')} ${fmtDate(data.subscription.renews_on, view.locale, { day: 'numeric', month: 'long', year: 'numeric' })}` : '',
            data.subscription.price_piasters != null ? ` · ${egp(data.subscription.price_piasters, view.locale)} / ${t('dashboard.perMonth')}` : '',
          )
        : null;

      view.paint(
        head,
        h(
          'section',
          { class: 'ptc-hero' },
          h(
            'div',
            { class: 'ptc-hero-text' },
            h('span', { class: 'ptc-hero-eyebrow', text: ctx.me?.academy?.name || t('app.academy') }),
            h('h1', { class: 'ptc-hero-title', text: ctx.me?.display_name || t('dashboard.greeting') }),
            role ? h('p', { class: 'ptc-hero-sub', text: t(`role.${role}`) }) : null,
          ),
          h('div', { class: 'ptc-hero-actions' }, button(t('dashboard.addSession'), { onClick: () => go('trainings'), iconName: 'plus' })),
        ),
        kpis,
        h(
          'div',
          { class: 'ptc-cols' },
          h('div', { class: 'ptc-stack' },
            card(h('h2', { class: 'ptc-h2', text: t('dashboard.upcoming') }), upcoming),
            card(h('h2', { class: 'ptc-h2', text: t('dashboard.upcomingMatches') }), matches),
          ),
          h('div', { class: 'ptc-stack' },
            money,
            trend ? card(h('h2', { class: 'ptc-h2', text: t('dashboard.trend') }), trend) : null,
            subscription ? card(subscription) : null,
          ),
        ),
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
