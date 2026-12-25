// Teams: the unit everything else hangs on (players, sessions, evaluations).

import { h, card, emptyState, button, iconButton, field, textInput, select, pill, confirmDialog, formDialog, toast, dateInput } from '../ui.js';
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
    let courtList = [];

    async function load() {
      const [teams, players, branches, schedules, courts] = await Promise.all([
        ctx.api.teams.list({ select: '*', order: 'name.asc' }),
        ctx.api.players.list({ select: 'id,team_id,active' }),
        ctx.api.branches.list().catch(() => []),
        ctx.api.schedules.list().catch(() => []),
        ctx.api.courts.list().catch(() => []),
      ]);
      const counts = new Map();
      for (const player of players || []) {
        counts.set(player.team_id, (counts.get(player.team_id) || 0) + 1);
      }
      const branchName = new Map((branches || []).map((b) => [b.id, b.name]));
      branchList = branches || [];
      courtList = courts || [];
      const byTeam = new Map((schedules || []).map((row) => [row.team_id, row]));
      return { teams: teams || [], counts, branches: branches || [], branchName, schedules: byTeam, courts: courts || [] };
    }

    function paint({ teams, counts, branches, branchName, schedules }) {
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
            h('p', {
              class: `ptc-muted${schedules.get(team.id) ? '' : ' ptc-muted-soft'}`,
              text: schedules.get(team.id) ? weeklyLine(schedules.get(team.id)) : t('sched.none'),
            }),
            h('div', { class: 'ptc-card-actions' },
              button(t('sched.open'), { kind: 'ghost', onClick: () => openSchedule(team, schedules.get(team.id) || null) }),
            ),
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
            let created = null;
            if (team) await ctx.api.teams.update(team.id, payload);
            else created = await ctx.api.teams.create(payload);
          } catch (err) {
            throw new Error(err.code === 'plan_limit_teams' ? t('teams.planLimit') : view.errorText(err));
          }
          controller.refresh();
          toast(t('common.saved'));
          // a new team asks for its week right away: days, time, and the end of the season
          if (created && created.id) openSchedule(created, null);
        },
      });
    }

    const DAY_KEYS = [0, 1, 2, 3, 4, 5, 6];

    function dayName(dow) {
      const base = new Date(Date.UTC(2026, 11, 27));
      const d = new Date(base.getTime() + dow * 86400000);
      return new Intl.DateTimeFormat(view.locale === 'en' ? 'en-GB' : 'ar-EG', { weekday: 'long' }).format(d);
    }

    function timeText(hhmm) {
      const [hh, mm] = String(hhmm || '17:00').split(':').map(Number);
      const d = new Date(Date.UTC(2026, 0, 1, hh, mm));
      return new Intl.DateTimeFormat(view.locale === 'en' ? 'en-GB' : 'ar-EG', {
        hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC',
      }).format(d);
    }

    function weeklyLine(row) {
      const days = [...(row.weekdays || [])].sort().map(dayName).join(view.locale === 'en' ? ', ' : ' و');
      return view.t('sched.weekly', { days, time: timeText(row.start_time) });
    }

    function todayIso() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function seasonEndDefault() {
      const d = new Date();
      d.setMonth(d.getMonth() + 10);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function openSchedule(team, existing) {
      const t = view.t.bind(view);
      const draft = {
        weekdays: new Set(existing ? existing.weekdays || [] : []),
        start_time: (existing && existing.start_time) || '17:00',
        duration_minutes: (existing && existing.duration_minutes) || 90,
        season_start: (existing && existing.season_start) || todayIso(),
        season_end: (existing && existing.season_end) || seasonEndDefault(),
        court_id: (existing && existing.court_id) || '',
      };

      const chips = h('div', { class: 'ptc-day-chips' });
      const paintChips = () => {
        chips.replaceChildren(...DAY_KEYS.map((dow) => {
          const on = draft.weekdays.has(dow);
          const chip = h('button', {
            class: `ptc-chip${on ? ' is-on' : ''}`, type: 'button', text: dayName(dow),
            attrs: { 'aria-pressed': String(on) },
          });
          chip.addEventListener('click', () => {
            if (draft.weekdays.has(dow)) draft.weekdays.delete(dow); else draft.weekdays.add(dow);
            paintChips();
          });
          return chip;
        }));
      };
      paintChips();

      formDialog({
        title: `${t('sched.title')} — ${team.name}`,
        submitLabel: t('common.save'),
        cancelLabel: existing ? t('common.cancel') : t('sched.skip'),
        build: () => h('div', { class: 'ptc-form-body' },
          h('p', { class: 'ptc-muted', text: t('sched.subtitle') }),
          field({ label: t('sched.days'), input: chips }),
          field({ label: t('sched.time'), input: textInput({ type: 'time', value: draft.start_time, onInput: (v) => (draft.start_time = v) }) }),
          field({ label: t('sched.duration'), input: textInput({ type: 'number', min: 15, max: 300, value: String(draft.duration_minutes), onInput: (v) => (draft.duration_minutes = Number(v) || 90) }) }),
          field({ label: t('sched.seasonStart'), input: dateInput({ value: draft.season_start, locale: view.locale, onInput: (v) => (draft.season_start = v) }) }),
          field({ label: t('sched.seasonEnd'), input: dateInput({ value: draft.season_end, locale: view.locale, onInput: (v) => (draft.season_end = v) }) }),
          field({
            label: t('sched.court'),
            input: select({
              value: draft.court_id,
              onChange: (v) => (draft.court_id = v),
              options: [{ value: '', label: t('sched.noCourt') }, ...courtList.map((c) => ({ value: c.id, label: c.name }))],
            }),
          }),
        ),
        onSubmit: async () => {
          if (!draft.weekdays.size) throw new Error(t('sched.pickDay'));
          if (draft.season_end < draft.season_start) throw new Error(t('sched.badSeason'));
          const payload = {
            weekdays: [...draft.weekdays].sort(),
            start_time: draft.start_time,
            duration_minutes: draft.duration_minutes,
            season_start: draft.season_start,
            season_end: draft.season_end,
            court_id: draft.court_id || null,
          };
          let scheduleId = existing && existing.id;
          try {
            if (scheduleId) await ctx.api.schedules.update(scheduleId, payload);
            else {
              const created = await ctx.api.schedules.create({ team_id: team.id, ...payload });
              scheduleId = created && created.id;
            }
            const result = await ctx.api.schedules.generate(scheduleId);
            controller.refresh();
            toast(t('sched.generated', {
              created: count(view.locale, 'session', result.created || 0),
              start: fmtDate(draft.season_start),
              end: fmtDate(draft.season_end),
            }));
            if (result.kept) toast(t('sched.kept', { kept: count(view.locale, 'session', result.kept) }), 'info');
            await reportClashes(draft.season_start, draft.season_end);
          } catch (err) {
            throw new Error(view.errorText(err));
          }
        },
      });
    }

    async function reportClashes(from, to) {
      const t = view.t.bind(view);
      try {
        const rows = await ctx.api.schedules.clashes(from, to);
        if (!rows || !rows.length) return;
        const first = rows[0];
        toast(t('sched.clash', {
          teamA: first.team_a_name, teamB: first.team_b_name, court: first.court_name, day: fmtDate(first.day),
        }), 'bad');
      } catch (err) { /* a clash report is a courtesy, never a reason the save fails */ }
    }

    function fmtDate(iso) {
      if (!iso) return '';
      const d = new Date(`${iso}T00:00:00`);
      return new Intl.DateTimeFormat(view.locale === 'en' ? 'en-GB' : 'ar-EG', {
        weekday: 'short', day: 'numeric', month: 'short',
      }).format(d);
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
