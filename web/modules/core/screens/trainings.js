// Trainings: sessions per day, with their parts (name + minutes).
// Attendance is taken per session, so this screen is where a session is created.

import {
  h,
  card,
  emptyState,
  button,
  iconButton,
  field,
  textInput,
  timeInput,
  select,
  pill,
  confirmDialog,
  formDialog,
  toast,
  segmented,
  dateInput,
  fmtDate,
  fmtTime,
  todayIso,
  addDaysIso,
} from '../ui.js';
import { createView } from '../view.js';
import { count } from '../i18n.js';

const KINDS = ['training', 'match', 'other'];
const WEEK = 7;

export const trainingsScreen = {
  id: 'trainings',
  icon: 'whistle',
  titleKey: 'nav.trainings',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'trainings.title', iconName: 'whistle' });
    const state = { anchor: todayIso(), teams: [], courts: [], sessions: [], holidays: [] };

    async function load() {
      const from = state.anchor;
      const to = addDaysIso(from, WEEK - 1);
      const [teams, courts, sessions] = await Promise.all([
        ctx.api.teams.list({ select: 'id,name', order: 'name.asc' }),
        ctx.api.courts.list({ select: 'id,name', order: 'name.asc' }),
        ctx.api.trainings.inRange(from, to),
      ]);
      state.teams = teams || [];
      state.courts = courts || [];
      try {
        state.holidays = (await ctx.api.holidays.list()) || [];
      } catch {
        state.holidays = []; // the screen still works if the holidays table is not there yet
      }
      state.sessions = (sessions || []).map((session) => ({
        ...session,
        session_parts: (session.session_parts || []).slice().sort((a, b) => (a.position || 0) - (b.position || 0)),
      }));
      return state;
    }

    function teamName(id) {
      return state.teams.find((team) => team.id === id)?.name || '';
    }
    function courtName(id) {
      return state.courts.find((court) => court.id === id)?.name || '';
    }

    function sessionCard(session) {
      const t = view.t.bind(view);
      const totalMinutes = session.session_parts.reduce((sum, part) => sum + (part.minutes || 0), 0);
      const partsHost = h('ul', { class: 'ptc-parts' });

      function renderParts() {
        partsHost.replaceChildren(
          ...(session.session_parts.length
            ? session.session_parts.map((part) =>
                h(
                  'li',
                  { class: 'ptc-part' },
                  h('span', { class: 'ptc-part-name', text: part.name }),
                  h('span', { class: 'ptc-part-min', text: `${part.minutes} ${t('common.min')}` }),
                  iconButton('trash', t('common.delete'), async () => {
                    try {
                      await ctx.api.parts.remove(part.id);
                      session.session_parts = session.session_parts.filter((p) => p.id !== part.id);
                      renderParts();
                      toast(t('common.deleted'));
                    } catch (err) {
                      view.showError(err);
                    }
                  }, 'danger'),
                ),
              )
            : [h('li', { class: 'ptc-muted', text: t('trainings.noParts') })]),
        );
        totalNode.textContent = totalMinutes ? `${t('trainings.totalMinutes')}: ${count(view.locale, 'minute', totalMinutes)}` : '';
      }
      const totalNode = h('span', { class: 'ptc-total' });

      const partDraft = { name: '', minutes: '' };
      const partForm = h(
        'form',
        {
          class: 'ptc-part-form',
          onSubmit: async (e) => {
            e.preventDefault();
            if (!partDraft.name.trim() || !Number(partDraft.minutes)) {
              toast(t('trainings.partName'), 'bad');
              return;
            }
            try {
              const created = await ctx.api.parts.create({
                session_id: session.id,
                name: partDraft.name.trim(),
                minutes: Number(partDraft.minutes),
                position: session.session_parts.length,
              });
              session.session_parts.push(created);
              partDraft.name = '';
              partDraft.minutes = '';
              partForm.reset();
              renderParts();
            } catch (err) {
              view.showError(err);
            }
          },
        },
        textInput({ placeholder: t('trainings.partName'), onInput: (v) => (partDraft.name = v) }),
        textInput({ type: 'number', min: 1, placeholder: t('trainings.minutes'), onInput: (v) => (partDraft.minutes = v) }),
        button(t('trainings.addPart'), { kind: 'ghost', type: 'submit', iconName: 'plus' }),
      );

      renderParts();

      return card(
        h(
          'div',
          { class: 'ptc-card-head' },
          h(
            'div',
            { class: 'ptc-card-title' },
            h('h2', { class: 'ptc-h2', text: `${fmtTime(session.start_at)} – ${fmtTime(session.end_at)} · ${teamName(session.team_id)}` }),
            pill(t(`trainings.kind.${session.kind}`), session.kind === 'match' ? 'warn' : 'navy'),
            session.status && session.status !== 'scheduled'
              ? pill(t(`session.status.${session.status}`), session.status === 'cancelled' ? 'warn' : session.status === 'completed' ? 'navy' : 'warn')
              : null,
          ),
          h(
            'div',
            { class: 'ptc-card-actions' },
            button(t('sched.editTitle'), { kind: 'ghost', onClick: () => openEdit(session) }),
            session.status === 'scheduled'
              ? button(t('sched.cancelTitle'), { kind: 'ghost', onClick: () => cancelSession(session) })
              : null,
            typeof ctx.onNavigate === 'function'
              ? button(t('dashboard.openAttendance'), {
                  kind: 'ghost',
                  onClick: () => ctx.onNavigate('attendance', { sessionId: session.id, teamId: session.team_id }),
                })
              : null,
            iconButton('trash', t('common.delete'), () => removeSession(session), 'danger'),
          ),
        ),
        h(
          'div',
          { class: 'ptc-row-meta' },
          session.title ? h('span', { text: session.title }) : null,
          session.court_id ? h('span', { text: courtName(session.court_id) }) : h('span', { class: 'ptc-muted', text: t('common.notSet') }),
        ),
        h('h3', { class: 'ptc-h3', text: t('trainings.parts') }),
        h('p', { class: 'ptc-hint', text: t('trainings.partsHint') }),
        partsHost,
        totalNode,
        partForm,
      );
    }

    function paint() {
      const t = view.t.bind(view);
      const from = state.anchor;
      const to = addDaysIso(from, WEEK - 1);
      const byDate = new Map();
      for (const session of state.sessions) {
        if (!byDate.has(session.date)) byDate.set(session.date, []);
        byDate.get(session.date).push(session);
      }

      const nav = h(
        'div',
        { class: 'ptc-weeknav' },
        iconButton('chevron', t('trainings.prev'), () => {
          state.anchor = addDaysIso(state.anchor, -WEEK);
          controller.refresh();
        }),
        h('div', { class: 'ptc-weeklabel' }, h('strong', { text: `${fmtDate(from, view.locale)} – ${fmtDate(to, view.locale)}` })),
        iconButton('chevron', t('trainings.next'), () => {
          state.anchor = addDaysIso(state.anchor, WEEK);
          controller.refresh();
        }),
        button(t('common.today'), {
          kind: 'ghost',
          onClick: () => {
            state.anchor = todayIso();
            controller.refresh();
          },
        }),
      );

      const head = view.header([button(t('trainings.add'), { onClick: () => openForm(), iconName: 'plus' })]);

      const holidayDraft = { day: '' };
      const holidaysCard = card(
        h('h2', { class: 'ptc-h2', text: t('holidays.title') }),
        h('p', { class: 'ptc-muted', text: t('holidays.hint') }),
        state.holidays.length
          ? h(
              'div',
              { class: 'ptc-chips' },
              state.holidays.map((holiday) =>
                h(
                  'span',
                  { class: 'ptc-chip' },
                  `${fmtDate(holiday.day, view.locale)}${holiday.name ? ` · ${holiday.name}` : ''} `,
                  h('button', {
                    type: 'button',
                    class: 'ptc-chip-x',
                    attrs: { 'aria-label': t('holidays.remove') },
                    text: '×',
                    onClick: async () => {
                      try {
                        await ctx.api.holidays.remove(holiday.id);
                        controller.refresh();
                      } catch (err) {
                        view.showError(err);
                      }
                    },
                  }),
                ),
              ),
            )
          : h('p', { class: 'ptc-muted', text: t('holidays.none') }),
        h(
          'div',
          { class: 'ptc-inline-form' },
          dateInput({ value: '', locale: view.locale, onInput: (v) => (holidayDraft.day = v) }),
          button(t('holidays.add'), {
            kind: 'ghost',
            iconName: 'plus',
            onClick: async () => {
              if (!holidayDraft.day) return toast(t('holidays.pickDay'), 'bad');
              try {
                await ctx.api.holidays.create({ day: holidayDraft.day, name: '' });
                controller.refresh();
              } catch (err) {
                view.showError(err);
              }
            },
          }),
        ),
      );

      if (!state.sessions.length) {
        view.paint(
          head,
          nav,
          holidaysCard,
          card(
            emptyState({
              title: t('trainings.emptyTitle'),
              body: t('trainings.emptyBody'),
              actionLabel: t('trainings.add'),
              onAction: () => openForm(),
              iconName: 'whistle',
            }),
          ),
        );
        return;
      }

      const days = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
      view.paint(
        head,
        nav,
        holidaysCard,
        ...days.map(([date, sessions]) =>
          h(
            'section',
            { class: 'ptc-day' },
            h(
              'header',
              { class: 'ptc-day-head' },
              h('h2', { class: 'ptc-h2', text: fmtDate(date, view.locale, { weekday: 'long', day: 'numeric', month: 'long' }) }),
              date === todayIso() ? pill(t('common.today'), 'ok') : null,
            ),
            h('div', { class: 'ptc-grid' }, sessions.map((session) => sessionCard(session))),
          ),
        ),
      );
    }

    function openEdit(session) {
      const t = view.t.bind(view);
      const draft = { scope: 'one', date: session.date, start_at: String(session.start_at || '17:00').slice(0, 5), reason: '', postpone: false };
      const scopeField = session.schedule_id
        ? field({
            label: t('sched.scope'),
            input: segmented({
              name: 'scope',
              value: 'one',
              onChange: (v) => { draft.scope = v; },
              options: [
                { value: 'one', label: t('sched.scopeOne') },
                { value: 'future', label: t('sched.scopeFuture') },
                { value: 'all', label: t('sched.scopeAll') },
              ],
            }),
          })
        : null;

      formDialog({
        title: t('sched.editTitle'),
        submitLabel: t('common.save'),
        cancelLabel: t('common.cancel'),
        build: () => h('div', { class: 'ptc-form-body' },
          h('p', { class: 'ptc-muted', text: t('sched.editHint') }),
          scopeField,
          field({ label: t('sched.newDate'), input: dateInput({ value: draft.date, locale: view.locale, onInput: (v) => { draft.date = v; } }) }),
          field({ label: t('sched.newTime'), input: timeInput({ value: draft.start_at, onInput: (v) => { draft.start_at = v; } }) }),
          field({ label: t('sched.reason'), hint: t('sched.reasonHint'), input: textInput({ value: '', placeholder: t('sched.reasonHint'), onInput: (v) => { draft.reason = v; } }) }),
          field({ label: t('sched.postpone'), input: h('input', { type: 'checkbox', onChange: (e) => { draft.postpone = e.target.checked; } }) }),
        ),
        onSubmit: async () => {
          try {
            if (draft.postpone && draft.scope === 'one') {
              await ctx.api.schedules.postpone({ session_id: session.id, new_date: draft.date, new_start: draft.start_at, reason: draft.reason });
              toast(t('sched.postponed'), 'ok');
            } else {
              const result = await ctx.api.schedules.edit({ session_id: session.id, scope: draft.scope, changes: { date: draft.date, start_at: draft.start_at }, reason: draft.reason });
              toast(t('sched.edited', { n: result.affected || 0 }), 'ok');
            }
            refresh();
          } catch (err) {
            throw new Error(view.errorText(err));
          }
        },
      });
    }

    async function cancelSession(session) {
      const t = view.t.bind(view);
      const ok = await confirmDialog({ title: t('sched.cancelTitle'), body: t('sched.cancelBody'), confirmLabel: t('sched.cancelTitle'), cancelLabel: t('common.cancel') });
      if (!ok) return;
      try {
        await ctx.api.schedules.cancel({ session_id: session.id, reason: t('sched.cancelBody') });
        toast(t('sched.cancelled'), 'ok');
        refresh();
      } catch (err) {
        view.showError(err);
      }
    }

    function openForm() {
      const t = view.t.bind(view);
      if (!state.teams.length) {
        view.showError({ code: 'invalid_request', status: 400 }, t('players.noTeamBody'));
        return;
      }
      const draft = {
        team_id: state.teams[0].id,
        court_id: state.courts[0]?.id || '',
        date: state.anchor,
        start_at: '17:00',
        end_at: '18:30',
        title: '',
        kind: 'training',
      };
      formDialog({
        title: t('trainings.add'),
        submitLabel: t('common.save'),
        cancelLabel: t('common.cancel'),
        build: () =>
          h(
            'div',
            { class: 'ptc-form-body ptc-form-2' },
            field({
              label: t('trainings.team'),
              input: select({
                value: draft.team_id,
                options: state.teams.map((team) => ({ value: team.id, label: team.name })),
                onChange: (v) => (draft.team_id = v),
              }),
            }),
            field({
              label: t('trainings.court'),
              input: select({
                value: draft.court_id,
                options: [{ value: '', label: t('common.none') }, ...state.courts.map((c) => ({ value: c.id, label: c.name }))],
                onChange: (v) => (draft.court_id = v),
              }),
            }),
            field({
              label: t('trainings.date'),
              input: textInput({ type: 'date', value: draft.date, onInput: (v) => (draft.date = v) }),
            }),
            field({
              label: t('trainings.kind'),
              input: select({
                value: draft.kind,
                options: KINDS.map((k) => ({ value: k, label: t(`trainings.kind.${k}`) })),
                onChange: (v) => (draft.kind = v),
              }),
            }),
            field({
              label: t('trainings.start'),
              input: textInput({ type: 'time', value: draft.start_at, onInput: (v) => (draft.start_at = v) }),
            }),
            field({
              label: t('trainings.end'),
              input: textInput({ type: 'time', value: draft.end_at, onInput: (v) => (draft.end_at = v) }),
            }),
            field({
              label: t('trainings.titleField'),
              hint: t('trainings.titleHint'),
              input: textInput({ value: draft.title, onInput: (v) => (draft.title = v) }),
            }),
          ),
        onSubmit: async () => {
          if (!draft.team_id) throw new Error(t('trainings.teamRequired'));
          if (!draft.date) throw new Error(t('trainings.dateRequired'));
          if (draft.start_at && draft.end_at && draft.end_at <= draft.start_at) throw new Error(t('trainings.endAfterStart'));
          const body = {
            team_id: draft.team_id,
            court_id: draft.court_id || null,
            date: draft.date,
            start_at: draft.start_at || null,
            end_at: draft.end_at || null,
            title: draft.title.trim(),
            kind: draft.kind,
          };
          try {
            await ctx.api.trainings.create(body);
          } catch (err) {
            throw new Error(err.code === 'session_conflict' ? t('trainings.conflict') : view.errorText(err));
          }
          controller.refresh();
          toast(t('common.saved'));
        },
      });
    }

    async function removeSession(session) {
      const t = view.t.bind(view);
      const ok = await confirmDialog({
        title: t('trainings.deleteTitle'),
        body: t('trainings.deleteBody'),
        confirmLabel: t('common.delete'),
        cancelLabel: t('common.cancel'),
      });
      if (!ok) return;
      try {
        await ctx.api.trainings.remove(session.id);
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
