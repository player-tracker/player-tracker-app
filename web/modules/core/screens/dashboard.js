// Dashboard: one call to GET /api/dashboard (final shape, docs/API-CONTRACTS.md §10).
// Every number comes from the server; a missing measurement is shown as "—" with a
// reason, never as 0. Nothing here recomputes totals from lists.

import { h, card, emptyState, button, statCard, fmtDate, fmtTime, pill, moneyKpi, trendBars, egp, icon } from '../ui.js';
import { createView } from '../view.js';
import { loadDashboard } from '../models/dashboard.js';
import { count } from '../i18n.js';

export const dashboardScreen = {
  id: 'dashboard',
  icon: 'grid',
  titleKey: 'nav.dashboard',

  mount(root, ctx) {
    // the faint court behind the cards belongs to this screen only
    root.classList.add('ptx-dash');
    const view = createView(root, ctx, { titleKey: 'dashboard.title', iconName: 'grid' });

    const load = () => loadDashboard(ctx.api);

    function go(moduleId, params) {
      if (typeof ctx.onNavigate === 'function') ctx.onNavigate(moduleId, params);
    }

    // A short summary of every area, readable without opening the module: players, attendance,
    // training, matches, money. Each card is the area's own numbers from GET /api/dashboard, and a
    // card opens its module when the module has a screen (money is a number, not a screen yet).
    function areaCard(t, { id, title, iconName, big, sub, onClick }) {
      const body = [
        h('span', { class: 'ptc-area-head' },
          h('span', { class: 'ptc-area-icon' }, icon(iconName, 16)),
          h('span', { class: 'ptc-area-title', text: title })),
        h('span', { class: 'ptc-area-big' }, big),
        sub ? (typeof sub === 'string' ? h('span', { class: 'ptc-area-sub', text: sub }) : sub) : null,
      ];
      return onClick
        ? h('button', { class: 'ptc-area', type: 'button', onClick }, ...body)
        : h('div', { class: 'ptc-area' }, ...body);
    }

    function areaSummary(t, data) {
      const pct = data.attendance_pct;
      const next = data.upcoming_sessions && data.upcoming_sessions[0];
      const match = data.upcoming_matches && data.upcoming_matches.rows && data.upcoming_matches.rows[0];
      const cards = [
        areaCard(t, {
          id: 'players',
          title: t('dashboard.areaPlayers'),
          iconName: 'player',
          big: num(data.active_players),
          sub: h('span', { class: 'ptc-area-sub', text: count(view.locale, 'team', data.teams) }),
          onClick: () => go('players'),
        }),
        areaCard(t, {
          id: 'attendance',
          title: t('dashboard.areaAttendance'),
          iconName: 'check',
          big: pct === null || pct === undefined ? h('span', { class: 'ptc-area-none', text: '—' }) : num(`${Math.round(pct)}%`),
          sub: pct === null || pct === undefined
            ? t('dashboard.areaNoRecords')
            : h('span', { class: 'ptc-area-sub' }, num(data.attendance_records), ' ', t('dashboard.areaRecords')),
          onClick: () => go('attendance'),
        }),
        areaCard(t, {
          id: 'training',
          title: t('dashboard.areaTraining'),
          iconName: 'whistle',
          big: num(data.sessions_this_month),
          sub: next
            ? `${fmtDate(next.date, view.locale, { day: 'numeric', month: 'short' })}${next.start_at ? ' · ' + fmtTime(next.start_at) : ''}`
            : t('dashboard.noUpcoming'),
          onClick: () => go('trainings'),
        }),
        areaCard(t, {
          id: 'matches',
          title: t('dashboard.areaMatches'),
          iconName: 'grid',
          big: num(data.upcoming_matches ? data.upcoming_matches.count : 0),
          sub: match ? `${match.team} × ${match.opponent}` : t('dashboard.areaNoMatches'),
          onClick: () => go('matches'),
        }),
        areaCard(t, {
          id: 'money',
          title: t('dashboard.areaMoney'),
          iconName: 'chart',
          big: h('span', { class: 'ptc-area-money' }, moneyKpi(data.money ? data.money.outstanding_piasters : 0, view.locale)),
          sub: data.money
            ? h('span', { class: 'ptc-area-sub' }, `${t('dashboard.areaCollected')}: `, h('bdi', { attrs: { dir: 'ltr' }, text: egp(data.money.collected_piasters, view.locale) }))
            : null,
        }),
      ];
      return h('section', { class: 'ptc-areas', attrs: { 'aria-label': t('dashboard.areas') } }, ...cards);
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

      const sessionList = (sessions) =>
        h(
            'ul',
            { class: 'ptc-list' },
            sessions.map((session) =>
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
          );

      const upcoming = data.upcoming_sessions.length
        ? sessionList(data.upcoming_sessions)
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
        areaSummary(t, data),
        h(
          'div',
          { class: 'ptc-cols' },
          h('div', { class: 'ptc-stack' },
            data.pending_attendance.length
              ? card(h('h2', { class: 'ptc-h2', text: t('dashboard.pendingAttendance') }), sessionList(data.pending_attendance))
              : null,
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
