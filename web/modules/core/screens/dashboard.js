// Dashboard: one call to GET /api/dashboard (final shape, docs/API-CONTRACTS.md §10).
// Every number comes from the server; a missing measurement is shown as "—" with a
// reason, never as 0. Nothing here recomputes totals from lists.

import { h, card, emptyState, button, statCard, fmtDate, fmtTime, pill, moneyKpi, trendBars, egp, icon } from '../ui.js';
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

    // Quick tiles: one tap into every screen. The drawer holds the same list, grouped; this is the
    // short version a coach uses on the way to a court, and it is the dashboard's own map of the app.
    const SHORTCUTS = [
      { id: 'trainings', key: 'nav.trainings', icon: 'whistle' },
      { id: 'attendance', key: 'nav.attendance', icon: 'check' },
      { id: 'practice', key: 'nav.practice', icon: 'chart' },
      { id: 'players', key: 'nav.players', icon: 'player' },
      { id: 'teams', key: 'nav.teams', icon: 'team' },
      { id: 'courts', key: 'nav.courts', icon: 'court' },
      { id: 'evaluations', key: 'nav.evaluations', icon: 'chart' },
      { id: 'matches', key: 'nav.matches', icon: 'grid' },
    ];

    function shortcutTiles(t) {
      return h(
        'section',
        { class: 'ptc-shortcuts', attrs: { 'aria-label': t('dashboard.shortcuts') } },
        ...SHORTCUTS.map((item) =>
          h(
            'button',
            { class: 'ptc-shortcut', type: 'button', onClick: () => go(item.id) },
            h('span', { class: 'ptc-shortcut-icon' }, icon(item.icon, 20)),
            h('span', { class: 'ptc-shortcut-label', text: t(item.key) }),
          ),
        ),
      );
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
          // 100% off a single record is true and misleading. The server sends the
          // denominator, so the number carries how thin its evidence is.
          hint:
            data.attendance_pct === null
              ? t('dashboard.noRecords')
              : data.attendance_records > 0
                ? t('dashboard.fromRecords', { n: String(data.attendance_records) })
                : null,
          tone: data.attendance_pct === null ? 'muted' : data.attendance_pct >= 80 ? 'ok' : 'warn',
        }),
        statCard({
          label: t('dashboard.statEvaluation'),
          value: data.evaluation_avg === null ? h('span', { class: 'ptc-stat-value-text', text: t('dashboard.noEvaluations') }) : num(`${data.evaluation_avg}/5`),
          hint: `${data.evaluated_players_this_month}/${data.active_players} ${t('dashboard.evaluated')}`,
          tone: 'navy',
        }),
        data.pending_approvals
          ? statCard({ label: t('dashboard.pending'), value: num(data.pending_approvals), tone: 'warn' })
          : null,
        data.overdue_invoices === null || (!data.overdue_invoices && !data.invoices)
          ? null
          : statCard({
              label: t('dashboard.statOverdue'),
              value: num(data.overdue_invoices),
              hint: data.invoices ? `${data.invoices} ${t('dashboard.statInvoices')}` : null,
              tone: data.overdue_invoices > 0 ? 'warn' : 'ok',
            }),
      );

      const moneyIsSilent =
        !data.money ||
        (!data.money.billed_piasters && !data.money.collected_piasters && !data.money.outstanding_piasters && !data.invoices);
      const money =
        data.money === null || moneyIsSilent
          ? null
          : card(
              h('h2', { class: 'ptc-h2', text: t('dashboard.money') }),
              h(
                'div',
                { class: 'ptc-stats ptc-stats-3' },
                statCard({ label: t('dashboard.billed'), value: moneyKpi(data.money.billed_piasters, view.locale), tone: 'navy' }),
                statCard({ label: t('dashboard.collected'), value: moneyKpi(data.money.collected_piasters, view.locale), tone: 'ok' }),
                statCard({
                  label: t('dashboard.outstanding'),
                  value: moneyKpi(data.money.outstanding_piasters, view.locale),
                  tone: data.money.outstanding_piasters > 0 ? 'warn' : 'muted',
                }),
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
                      // Every row here is upcoming by construction (the query filters
                      // date >= today and status = scheduled), so a status pill would
                      // only ever repeat the card's own title. It said 'منتهية' once.
                      pill(t('dashboard.matchUpcoming'), 'info'),
                    ),
                  ),
                ),
              ),
            )
          : h('p', { class: 'ptc-muted', text: t('dashboard.noMatches') });

      const trend = (data.attendance_trend || []).length
        ? trendBars(
            data.attendance_trend.map((week) => ({
              week: week.week,
              pct: week.pct,
              label: fmtDate(week.week, view.locale, { day: 'numeric', month: 'numeric' }),
            })),
            { aria: t('dashboard.trend'), locale: view.locale },
          )
        : null;

      const subscription = data.subscription
        ? h(
            'p',
            { class: 'ptc-muted' },
            `${t('dashboard.subscription')}: ${data.subscription.plan === 'pro' ? t('dashboard.planPro') : t('dashboard.planFree')}`,
            data.subscription.renews_on ? ` · ${t('dashboard.renews')} ${fmtDate(data.subscription.renews_on, view.locale, { day: 'numeric', month: 'long', year: 'numeric' })}` : '',
            data.subscription.plan === 'pro' && data.subscription.price_piasters
              ? ` · ${egp(data.subscription.price_piasters, view.locale)} / ${t('dashboard.perMonth')}`
              : '',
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
        shortcutTiles(t),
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
            trend
              ? card(
                  h('h2', { class: 'ptc-h2', text: t('dashboard.trend') }),
                  h('p', { class: 'ptc-muted', text: t('dashboard.trendWeeks', { n: data.attendance_trend.length }) }),
                  trend,
                )
              : null,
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
