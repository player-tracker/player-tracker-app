// Attendance: per session, never per day. A player with no record is NOT absent;
// the summary counts "not recorded" separately and the screen says so.

import { h, card, emptyState, button, pill, toast, fmtDate, fmtTime, todayIso } from '../ui.js';
import { createView } from '../view.js';
import { STATUSES, summarize, saveAttendance, planChanges } from '../models/attendance.js';

export const attendanceScreen = {
  id: 'attendance',
  icon: 'check',
  titleKey: 'nav.attendance',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'attendance.title', iconName: 'check' });
    const state = {
      teams: [],
      teamId: ctx.params?.teamId || null,
      sessions: [],
      sessionId: ctx.params?.sessionId || null,
      roster: [],
      records: [],
      draft: {},
      saving: false,
    };

    async function load() {
      const teamsRequest = ctx.api.teams.list({ select: 'id,name', order: 'name.asc' });
      // A deep link can arrive with only a session id (from the dashboard).
      if (state.sessionId && !state.teamId) {
        try {
          const session = await ctx.api.trainings.get(state.sessionId);
          if (session && session.team_id) state.teamId = session.team_id;
        } catch {
          state.sessionId = null; // gone or not visible; fall back to the team picker
        }
      }
      state.teams = (await teamsRequest) || [];
      if (!state.teamId && state.teams.length) state.teamId = state.teams[0].id;
      if (state.teamId && !state.teams.some((team) => team.id === state.teamId)) state.teamId = state.teams[0]?.id || null;
      if (!state.teamId) return state;

      state.sessions = (await ctx.api.trainings.forTeam(state.teamId)) || [];
      if (!state.sessionId || !state.sessions.some((s) => s.id === state.sessionId)) {
        state.sessionId = pickSession(state.sessions);
      }
      if (!state.sessionId) {
        state.roster = [];
        state.records = [];
        return state;
      }
      const [roster, records] = await Promise.all([
        ctx.api.players.byTeam(state.teamId),
        ctx.api.attendance.bySession(state.sessionId),
      ]);
      state.roster = (roster || []).filter((player) => player.active !== false);
      state.records = records || [];
      state.draft = {};
      for (const row of state.records) state.draft[row.player_id] = row.status;
      return state;
    }

    /** Today's session first, then the nearest upcoming one, then the most recent past one. */
    function pickSession(sessions) {
      const today = todayIso();
      const exact = sessions.find((session) => session.date === today);
      if (exact) return exact.id;
      const upcoming = sessions.filter((session) => session.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];
      if (upcoming) return upcoming.id;
      return sessions[0]?.id || null;
    }

    function currentSession() {
      return state.sessions.find((session) => session.id === state.sessionId) || null;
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
        { class: 'ptc-chips', attrs: { role: 'tablist', 'aria-label': t('attendance.pickTeam') } },
        state.teams.map((team) =>
          h(
            'button',
            {
              type: 'button',
              class: `ptc-chip${team.id === state.teamId ? ' is-active' : ''}`,
              attrs: { role: 'tab', 'aria-selected': team.id === state.teamId ? 'true' : 'false' },
              onClick: () => {
                state.teamId = team.id;
                state.sessionId = null;
                controller.refresh();
              },
            },
            team.name,
          ),
        ),
      );

      if (!state.sessions.length) {
        view.paint(
          view.header(),
          teamChips,
          card(
            emptyState({
              title: t('attendance.noSessions'),
              body: t('attendance.noSessionsBody'),
              actionLabel: t('trainings.add'),
              onAction: () => (typeof ctx.onNavigate === 'function' ? ctx.onNavigate('trainings') : null),
              iconName: 'whistle',
            }),
          ),
        );
        return;
      }

      const sessionPicker = h(
        'select',
        {
          class: 'ptc-input',
          attrs: { 'aria-label': t('attendance.pickSession') },
          onChange: (e) => {
            state.sessionId = e.target.value;
            controller.refresh();
          },
        },
        ...state.sessions.map((session) => {
          const option = h('option', {
            value: session.id,
            text: `${fmtDate(session.date, view.locale)} · ${fmtTime(session.start_at)}${session.title ? ` · ${session.title}` : ''}`,
          });
          if (session.id === state.sessionId) option.selected = true;
          return option;
        }),
      );

      const session = currentSession();
      const sessionStatus = session && session.status && session.status !== 'scheduled'
        ? pill(view.t(`session.status.${session.status}`), session.status === 'cancelled' ? 'warn' : 'navy')
        : null;
      const progressHost = h('p', { class: 'ptc-progress', attrs: { role: 'status', 'aria-live': 'polite' } });
      const summaryHost = h('div', { class: 'ptc-summary' });
      const rosterHost = h('ul', { class: 'ptc-list ptc-roster' });

      function renderSummary() {
        const t2 = view.t.bind(view);
        const sum = summarize(state.roster, state.records);
        // How far down the sheet the coach is. The pills below count states; this counts the work
        // that is still open, which is the question a coach actually asks while walking the line.
        if (progressHost) {
          const done = state.roster.filter((player) => state.draft[player.id]).length;
          progressHost.textContent = t2('attendance.progress')
            .replace('{done}', String(done))
            .replace('{total}', String(state.roster.length));
          progressHost.dataset.done = String(done);
        }
        // appended in reverse of the reading order so RTL starts with the rate
        summaryHost.replaceChildren(
          ...(sessionStatus ? [sessionStatus] : []),
          pill(`${t2('attendance.notRecorded')}: ${sum.unrecorded}`, 'neutral'),
          pill(`${t2('status.excused')}: ${sum.excused}`, 'info'),
          pill(`${t2('status.late')}: ${sum.late}`, 'warn'),
          pill(`${t2('status.absent')}: ${sum.absent}`, 'bad'),
          pill(`${t2('status.present')}: ${sum.present}`, 'ok'),
          pill(`${t2('attendance.recorded')}: ${sum.recorded}/${sum.total}`, 'navy'),
          pill(`${t2('attendance.rate')}: ${sum.pct === null ? '—' : `${sum.pct}%`}`, sum.pct === null ? 'neutral' : sum.pct >= 80 ? 'ok' : 'warn'),
        );
      }

      function renderRoster() {
        const t2 = view.t.bind(view);
        if (!state.roster.length) {
          rosterHost.replaceChildren(
            h(
              'li',
              { class: 'ptc-empty-inline' },
              h('div', { text: t2('attendance.emptyRosterTitle') }),
              h('div', { class: 'ptc-muted', text: t2('attendance.emptyRosterBody') }),
              button(t2('attendance.addPlayers'), {
                kind: 'ghost',
                onClick: () => (typeof ctx.onNavigate === 'function' ? ctx.onNavigate('players', { teamId: state.teamId }) : null),
              }),
            ),
          );
          return;
        }
        rosterHost.replaceChildren(
          ...state.roster.map((player) => {
            const value = state.draft[player.id] || null;
            const group = h('div', { class: 'ptc-seg ptc-seg-status', attrs: { role: 'radiogroup', 'aria-label': player.name } });
            for (const status of STATUSES) {
              group.append(
                h(
                  'button',
                  {
                    type: 'button',
                    class: `ptc-seg-btn${value === status ? ' is-active' : ''} is-${status}`,
                    attrs: { role: 'radio', 'aria-checked': value === status ? 'true' : 'false' },
                    onClick: () => {
                      state.draft[player.id] = status;
                      renderRoster();
                      renderSummary();
                    },
                  },
                  t2(`status.${status}`),
                ),
              );
            }
            group.append(
              h(
                'button',
                {
                  type: 'button',
                  class: `ptc-seg-btn ptc-seg-clear${value === null ? ' is-active' : ''}`,
                  attrs: { role: 'radio', 'aria-checked': value === null ? 'true' : 'false' },
                  title: t2('attendance.notRecorded'),
                  onClick: () => {
                    delete state.draft[player.id];
                    renderRoster();
                    renderSummary();
                  },
                },
                '—',
              ),
            );
            return h(
              'li',
              { class: 'ptc-row ptc-row-stack' },
              h(
                'div',
                { class: 'ptc-row-main' },
                h(
                  'div',
                  { class: 'ptc-row-title' },
                  player.jersey !== null && player.jersey !== undefined ? h('span', { class: 'ptc-jersey', text: `#${player.jersey}` }) : null,
                  h('strong', { text: player.name }),
                ),
              ),
              group,
            );
          }),
        );
      }

      renderSummary();
      renderRoster();

      const saveBtn = button(t('attendance.save'), {
        onClick: async () => {
          // One save at a time: a second tap while the first is in flight would post the sheet twice
          if (state.saving) return;
          state.saving = true;
          saveBtn.disabled = true;
          const saveLabel = saveBtn.textContent;
          saveBtn.textContent = t('attendance.saving');
          try {
            let result;
            try {
              result = await saveAttendance(ctx.api, {
                sessionId: state.sessionId,
                roster: state.roster,
                records: state.records,
                draft: state.draft,
              });
            } catch (err) {
              // No signal on the court: the sheet stays on the device and goes when the
              // connection comes back. The API upserts on (session, player), so sending the same
              // sheet twice can never record a player twice.
              if (!err || err.code !== 'network_error' || !ctx.offline) throw err;
              const changes = planChanges({ roster: state.roster, records: state.records, draft: state.draft });
              const rows = [...changes.create, ...changes.update].map((row) => ({ player_id: row.player_id, status: row.status }));
              if (!rows.length) throw err;
              await ctx.offline.queue('attendance', { session_id: state.sessionId, records: rows });
              result = { saved: rows.length, cleared: 0, queued: true };
            }
            // Refresh first: it re-renders the card, so a toast anchored to the old
            // button would be wiped before anyone could read it.
            await controller.refresh();
            const anchor = root.querySelector('[data-ptc-save]') || saveBtn;
            if (result.queued) toast(t('attendance.queued'), 'info', { anchor });
            else if (!result.saved && !result.cleared) toast(t('attendance.noChanges'), 'info', { anchor });
            else toast(t('attendance.saved'), 'ok', { anchor });
          } catch (err) {
            view.showError(err);
          } finally {
            state.saving = false;
            saveBtn.disabled = false;
            saveBtn.textContent = saveLabel;
          }
        },
      });

      saveBtn.dataset.ptcSave = '';

      const markAll = button(t('attendance.markAllPresent'), {
        kind: 'ghost',
        onClick: () => {
          for (const player of state.roster) if (!state.draft[player.id]) state.draft[player.id] = 'present';
          renderRoster();
          renderSummary();
        },
      });

      view.paint(
        view.header(),
        teamChips,
        card(
          h('div', { class: 'ptc-form-body' }, h('label', { class: 'ptc-field' }, h('span', { class: 'ptc-label', text: t('attendance.pickSession') }), sessionPicker)),
          session
            ? h(
                'div',
                { class: 'ptc-row-meta' },
                session.title ? h('span', { text: session.title }) : null,
                session.kind ? h('span', { text: t(`trainings.kind.${session.kind}`) }) : null,
              )
            : null,
          h('p', { class: 'ptc-hint', text: t('attendance.notAbsentNote') }),
        ),
        card(
          h('div', { class: 'ptc-card-head' }, h('h2', { class: 'ptc-h2', text: t('attendance.roster') }), h('div', { class: 'ptc-card-actions' }, markAll)),
          progressHost,
          summaryHost,
          rosterHost,
          // Pinned above the bottom navigation on a phone: the coach saves with the thumb that is
          // already there, without scrolling to the end of a twelve-name list first.
          h('div', { class: 'ptc-save-dock' }, h('div', { class: 'ptc-actions-end' }, saveBtn)),
        ),
      );
    }

    const controller = {
      // Asked by the shell before it leaves this screen. The sheet on the device is the only copy of
      // work the coach did on the court, so leaving with unsaved marks needs a yes.
      confirmLeave() {
        if (!state.sessionId || state.saving) return true;
        const changes = planChanges({ roster: state.roster, records: state.records, draft: state.draft });
        const pending = changes.create.length + changes.update.length + changes.remove.length;
        if (!pending) return true;
        return window.confirm(t('attendance.unsaved'));
      },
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
