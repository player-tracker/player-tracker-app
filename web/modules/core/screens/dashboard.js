// Dashboard: today at a glance. Numbers come from GET /api/dashboard when it exists,
// otherwise they are composed from the documented list endpoints and labelled as such.

import { h, statCard, card, emptyState, button, fmtDate, fmtTime, pill, notice } from '../ui.js';
import { createView } from '../view.js';
import { loadDashboard } from '../models/dashboard.js';
import { todayIso } from '../ui.js';

export const dashboardScreen = {
  id: 'dashboard',
  icon: 'grid',
  titleKey: 'nav.dashboard',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'dashboard.title', iconName: 'grid' });

    async function load() {
      return loadDashboard(ctx.api, { today: todayIso() });
    }

    function go(moduleId, params) {
      if (typeof ctx.onNavigate === 'function') ctx.onNavigate(moduleId, params);
    }

    function paint({ source, data }) {
      const t = view.t.bind(view);
      const planLabel = data.plan?.code === 'pro' ? t('dashboard.planPro') : t('dashboard.planFree');
      const today = data.date || todayIso();
      const attendance = data.attendance_today || { recorded: 0, total: 0, unrecorded: 0 };
      const sessions = data.sessions_today || [];

      const head = view.header([
        pill(`${t('dashboard.planLabel')}: ${planLabel}`, data.plan?.code === 'pro' ? 'ok' : 'neutral'),
      ]);

      if (!data.counts || data.counts.teams === 0) {
        view.paint(
          head,
          source === 'composed' ? notice({ text: t('dashboard.composed') }) : null,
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

      const stats = h(
        'div',
        { class: 'ptc-stats' },
        statCard({ label: t('dashboard.statTeams'), value: data.counts.teams, tone: 'navy' }),
        statCard({ label: t('dashboard.statPlayers'), value: data.counts.players_active }),
        statCard({ label: t('dashboard.statSessions'), value: sessions.length }),
        statCard({
          label: t('dashboard.statRecorded'),
          value: `${attendance.recorded}/${attendance.total}`,
          hint: attendance.unrecorded ? `${attendance.unrecorded} ${t('dashboard.unrecorded')}` : null,
          tone: attendance.unrecorded ? 'warn' : 'ok',
        }),
      );

      const sessionList = sessions.length
        ? h(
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
                    h('strong', { text: session.team_name || t('common.noData') }),
                    session.title ? h('span', { class: 'ptc-row-sub', text: session.title }) : null,
                  ),
                  h(
                    'div',
                    { class: 'ptc-row-meta' },
                    h('span', { text: `${fmtTime(session.start_at)} – ${fmtTime(session.end_at)}` }),
                    session.court_name ? h('span', { text: session.court_name }) : null,
                    pill(
                      `${session.attendance.recorded}/${session.attendance.total}`,
                      session.attendance.unrecorded ? 'warn' : 'ok',
                    ),
                  ),
                ),
                button(t('dashboard.openAttendance'), {
                  kind: 'ghost',
                  onClick: () => go('attendance', { sessionId: session.id, teamId: session.team_id }),
                }),
              ),
            ),
          )
        : emptyState({
            title: t('dashboard.noSessionsToday'),
            body: null,
            actionLabel: t('dashboard.addSession'),
            onAction: () => go('trainings'),
            iconName: 'whistle',
          });

      const evaluations = (data.recent_evaluations || []).length
        ? h(
            'ul',
            { class: 'ptc-list' },
            data.recent_evaluations.map((row) =>
              h(
                'li',
                { class: 'ptc-row' },
                h(
                  'div',
                  { class: 'ptc-row-main' },
                  h('div', { class: 'ptc-row-title' }, h('strong', { text: row.player_name || '—' })),
                  h(
                    'div',
                    { class: 'ptc-row-meta' },
                    h('span', { text: fmtDate(row.date, view.locale) }),
                    row.average != null ? pill(`${row.average} ${t('evaluations.ofFive')}`, 'navy') : null,
                    row.behaviour != null ? pill(`${t('evaluations.behaviour')}: ${row.behaviour}`, 'info') : null,
                  ),
                ),
              ),
            ),
          )
        : h('p', { class: 'ptc-muted', text: t('dashboard.noEvaluations') });

      view.paint(
        head,
        source === 'composed' ? notice({ text: t('dashboard.composed') }) : null,
        h('p', { class: 'ptc-today', text: `${t('dashboard.today')} · ${fmtDate(today, view.locale, { weekday: 'long', day: 'numeric', month: 'long' })}` }),
        stats,
        attendance.unrecorded
          ? notice({ text: `${attendance.unrecorded} ${t('dashboard.unrecorded')} — ${t('dashboard.unrecordedNote')}`, kind: 'warn' })
          : null,
        card(h('h2', { class: 'ptc-h2', text: t('dashboard.todaySessions') }), sessionList),
        card(h('h2', { class: 'ptc-h2', text: t('dashboard.recentEvaluations') }), evaluations),
      );
    }

    const controller = {
      refresh: () => view.run(load, paint),
      setLocale(locale) {
        view.setLocale(locale);
        view.run(load, paint);
      },
      destroy() {},
    };
    controller.refresh();
    return controller;
  },
};
