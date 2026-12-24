// Practice plan screen: one session's plan, edited in place.
//
// A plan is a session (date, team, start/end) plus its parts. The parts are the drills, in the
// order the coach wants them run, each with the part of the session it belongs to, the skill it
// trains, and its dose: minutes, sets, reps, rest, intensity.
//
// Two rules the screen enforces before the database has to:
//   * the minutes of the drills may not exceed the session's own length (0013 refuses it anyway),
//   * nothing is written until the coach saves, and the save is one pass: create, update, delete.

import { h, card, button, field, textInput, pill, toast, emptyState, dateInput, confirmDialog } from '../ui.js';
import { createView } from '../view.js';
import {
  PARTS, INTENSITIES, label, partById, totalMinutes, planTiming, moveItem, duplicateRows, suggestedSkeleton,
  BOARD, MAX_STROKES, MAX_POINTS, clampRating, normalizeDrawing, drawingIsEmpty, drawingPoints, strokeToPath, courtShapes,
} from '../models/practice.js';
import { parseVideoUrl, providerLabel } from '../models/video.js';
import { count } from '../i18n.js';

export const practiceScreen = {
  id: 'practice',
  icon: 'chart',
  titleKey: 'nav.practice',

  mount(root, ctx) {
    const view = createView(root, ctx, { titleKey: 'practice.title', subtitleKey: 'practice.subtitle', iconName: 'chart' });
    const state = {
      teams: [],
      teamId: '',
      date: new Date().toISOString().slice(0, 10),
      session: null,
      parts: [],
      duration: 90,
      objectives: '',
      notes: '',
      busy: false,
      notice: '',
    };

    const t = (key, vars) => view.t(key, vars);

    async function loadTeams() {
      state.teams = (await ctx.api.teams.list({ select: 'id,name', order: 'name.asc' })) || [];
      if (!state.teamId && state.teams.length) state.teamId = state.teams[0].id;
    }

    async function loadPlan() {
      if (!state.teamId || !state.date) return;
      const rows = await ctx.api.trainings.list({
        select: '*,session_parts(*)',
        team_id: `eq.${state.teamId}`,
        date: `eq.${state.date}`,
        kind: 'eq.training',
        order: 'start_at.asc',
        limit: 1,
      });
      const session = (rows && rows[0]) || null;
      state.session = session;
      state.objectives = session ? session.objectives || '' : '';
      state.notes = session ? session.plan_notes || '' : '';
      state.duration = session && session.start_at && session.end_at ? minutesBetween(session.start_at, session.end_at) : 90;
      state.parts = session ? sortParts(session.session_parts || []).map((row) => ({
        ...row,
        drawing: normalizeDrawing(row.drawing),
        rating: clampRating(row.rating),
        video_url: row.video_url || '',
      })) : [];
    }

    function minutesBetween(start, end) {
      const [sh, sm] = String(start).split(':').map(Number);
      const [eh, em] = String(end).split(':').map(Number);
      const diff = eh * 60 + em - (sh * 60 + sm);
      return diff > 0 ? diff : 90;
    }

    function sortParts(rows) {
      return [...rows].sort((a, b) => (a.position || 0) - (b.position || 0));
    }

    async function ensureSession() {
      if (state.session) return state.session;
      const start = '17:00';
      const end = addMinutes(start, state.duration);
      const created = await ctx.api.trainings.create({
        team_id: state.teamId,
        date: state.date,
        start_at: start,
        end_at: end,
        title: t('practice.defaultTitle'),
        kind: 'training',
        objectives: state.objectives,
        plan_notes: state.notes,
      });
      state.session = created;
      return created;
    }

    function addMinutes(hhmm, minutes) {
      const [hh, mm] = hhmm.split(':').map(Number);
      const total = hh * 60 + mm + minutes;
      return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    }

    // ---- painting ---------------------------------------------------------

    function paint() {
      const timing = planTiming(state.parts, state.duration);
      const head = view.header([
        button(t('practice.addDrill'), { onClick: () => addDrill(), iconName: 'plus' }),
        button(t('practice.save'), { kind: 'primary', onClick: () => save(), disabled: state.busy }),
      ]);

      const setup = card(
        h('div', { class: 'ptc-plan-setup' },
          field({
            label: t('practice.team'),
            input: selectEl(state.teams.map((team) => ({ value: team.id, text: team.name })), state.teamId, (value) => {
              state.teamId = value;
              state.session = null;
              refresh();
            }),
          }),
          field({
            label: t('practice.date'),
            input: dateInput({ value: state.date, locale: view.locale, onInput: (value) => {
              state.date = value;
              state.session = null;
              refresh();
            } }),
          }),
          field({
            label: t('practice.duration'),
            input: textInput({ type: 'number', value: String(state.duration), min: 15, max: 240, onInput: (value) => {
              state.duration = Number(value) || 0;
              repaintTiming();
            } }),
          }),
        ),
        field({
          label: t('practice.objectives'),
          input: textInput({ value: state.objectives, placeholder: t('practice.objectivesHint'), onInput: (value) => { state.objectives = value; } }),
        }),
        (timingHost = h('div', { class: 'ptc-plan-timing', id: 'ptc-plan-timing' }, timingNode(timing))),
      );

      const list = state.parts.length
        ? h('div', { class: 'ptc-plan-list' }, state.parts.map((row, index) => drillCard(row, index)))
        : card(emptyState({
          title: t('practice.emptyTitle'),
          body: t('practice.emptyBody'),
          actionLabel: t('practice.skeleton'),
          onAction: () => { state.parts = skeletonRows(); refresh(); },
          iconName: 'chart',
        }));

      const tools = card(
        h('div', { class: 'ptc-plan-tools' },
          button(t('practice.skeleton'), { kind: 'ghost', onClick: () => { state.parts = skeletonRows(); refresh(); } }),
          button(t('practice.duplicate'), { kind: 'ghost', onClick: () => duplicate(), disabled: !state.session || state.busy }),
          button(t('practice.pdf'), { kind: 'ghost', onClick: () => openPdf(), disabled: !state.session }),
          state.session ? button(t('practice.attendance'), { kind: 'ghost', onClick: () => ctx.onNavigate && ctx.onNavigate('attendance', { sessionId: state.session.id }) }) : null,
        ),
      );

      view.paint(head, setup, tools, list);
    }

    // the row the duration field repaints; held as a reference because a query can land on a
    // node from an earlier paint that is no longer on screen
    let timingHost = null;

    function repaintTiming() {
      if (timingHost) timingHost.replaceChildren(timingNode(planTiming(state.parts, state.duration)));
    }

    function timingNode(timing) {
      const tone = timing.fits ? (timing.left === 0 ? 'ok' : 'info') : 'bad';
      return h('div', { class: 'ptc-plan-timing-row' },
        pill(t('practice.total', { total: timing.total, budget: count(view.locale, 'minute', timing.budget) }), tone),
        timing.over ? h('span', { class: 'ptc-plan-warn', text: t('practice.over', { over: timing.over }) }) : null,
        !timing.over && timing.left ? h('span', { class: 'ptc-plan-left', text: t('practice.left', { left: count(view.locale, 'minute', timing.left) }) }) : null,
      );
    }

    function selectEl(options, value, onChange) {
      const node = h('select', { class: 'ptc-input' }, options.map((option) => h('option', { value: option.value, text: option.text })));
      node.value = value || '';
      node.addEventListener('change', (event) => onChange(event.target.value));
      return node;
    }

    function drillCard(row, index) {
      const partOptions = PARTS.map((part) => ({ value: part.id, text: label(PARTS, part.id, view.locale) }));
      const skills = (partById(row.category)?.skills || []).map(([id]) => ({ value: id, text: label(partById(row.category).skills.map(([sid, ar, en]) => ({ id: sid, ar, en })), id, view.locale) }));

      const node = h('div', { class: 'ptc-plan-row', draggable: 'true', 'data-index': String(index) },
        h('div', { class: 'ptc-plan-row-head' },
          h('span', { class: 'ptc-plan-order', text: String(index + 1) }),
          textInput({ value: row.name || '', placeholder: t('practice.drillName'), onInput: (value) => { row.name = value; } }),
          h('div', { class: 'ptc-plan-row-actions' },
            iconBtn('▲', t('practice.up'), () => { state.parts = moveItem(state.parts, index, index - 1); refresh(); }),
            iconBtn('▼', t('practice.down'), () => { state.parts = moveItem(state.parts, index, index + 1); refresh(); }),
            iconBtn('✕', t('practice.delete'), () => { state.parts = state.parts.filter((_, i) => i !== index).map((r, i) => ({ ...r, position: i + 1 })); refresh(); }),
          ),
        ),
        h('div', { class: 'ptc-plan-grid' },
          field({ label: t('practice.part'), input: selectEl(partOptions, row.category || '', (value) => { row.category = value; row.skill = null; refresh(); }) }),
          field({ label: t('practice.skill'), input: selectEl([{ value: '', text: t('practice.noSkill') }, ...skills], row.skill || '', (value) => { row.skill = value || null; }) }),
          field({ label: t('practice.minutes'), input: textInput({ type: 'number', value: String(row.minutes || 0), min: 1, onInput: (value) => { row.minutes = Number(value) || 0; repaintTiming(); } }) }),
          field({ label: t('practice.sets'), input: textInput({ type: 'number', value: row.sets == null ? '' : String(row.sets), min: 1, onInput: (value) => { row.sets = value === '' ? null : Number(value); } }) }),
          field({ label: t('practice.reps'), input: textInput({ type: 'number', value: row.reps == null ? '' : String(row.reps), min: 1, onInput: (value) => { row.reps = value === '' ? null : Number(value); } }) }),
          field({ label: t('practice.rest'), input: textInput({ type: 'number', value: row.rest_seconds == null ? '' : String(row.rest_seconds), min: 0, onInput: (value) => { row.rest_seconds = value === '' ? null : Number(value); } }) }),
          field({ label: t('practice.intensity'), input: selectEl([{ value: '', text: t('practice.noIntensity') }, ...INTENSITIES.map((item) => ({ value: item.id, text: label(INTENSITIES, item.id, view.locale) }))], row.intensity || '', (value) => { row.intensity = value || null; }) }),
        ),
        field({ label: t('practice.note'), input: textInput({ value: row.coach_note || '', placeholder: t('practice.noteHint'), onInput: (value) => { row.coach_note = value; } }) }),
        drillExtras(row),
      );

      node.addEventListener('dragstart', (event) => { event.dataTransfer.setData('text/plain', String(index)); node.classList.add('is-dragging'); });
      node.addEventListener('dragend', () => node.classList.remove('is-dragging'));
      node.addEventListener('dragover', (event) => { event.preventDefault(); node.classList.add('is-over'); });
      node.addEventListener('dragleave', () => node.classList.remove('is-over'));
      node.addEventListener('drop', (event) => {
        event.preventDefault();
        node.classList.remove('is-over');
        const from = Number(event.dataTransfer.getData('text/plain'));
        if (Number.isFinite(from) && from !== index) {
          state.parts = moveItem(state.parts, from, index);
          refresh();
        }
      });
      return node;
    }

    // ---- what a drill looks like and how it went --------------------------

    function drillExtras(row) {
      return h('div', { class: 'ptc-plan-extras' }, ratingRow(row), boardBlock(row), videoBlock(row));
    }

    function ratingText(row) {
      return row.rating ? t('practice.ratingValue', { n: row.rating }) : t('practice.notRated');
    }

    // Five stars, and the same star again clears the rating: a drill is never rated by accident.
    function ratingRow(row) {
      const stars = h('div', { class: 'ptc-stars', attrs: { role: 'group', 'aria-label': t('practice.rating') } });
      const readout = h('span', { class: 'ptc-stars-readout', text: ratingText(row) });
      const paintStars = () => {
        [...stars.children].forEach((star, index) => {
          const on = (row.rating || 0) >= index + 1;
          star.classList.toggle('is-on', on);
          star.setAttribute('aria-pressed', String(on));
        });
        readout.textContent = ratingText(row);
      };
      for (let n = 1; n <= 5; n += 1) {
        const star = h('button', {
          class: 'ptc-star', type: 'button', text: '★',
          attrs: { 'aria-label': t('practice.ratingStar', { n }), 'aria-pressed': 'false' },
        });
        star.addEventListener('click', () => {
          row.rating = row.rating === n ? null : n;
          paintStars();
        });
        stars.append(star);
      }
      paintStars();
      return h('div', { class: 'ptc-plan-rating' },
        h('span', { class: 'ptc-plan-extras-label', text: t('practice.rating') }),
        stars,
        readout,
      );
    }

    // A drill's video is a link the coach pastes, never a file we host. The app says plainly when
    // the link is not one it can open, and asks the API whether a YouTube link still resolves
    // instead of opening an empty player.
    function videoBlock(row) {
      const input = textInput({
        value: row.video_url || '',
        placeholder: t('practice.videoHint'),
        onInput: (value) => { row.video_url = value; sync(); },
      });
      const open = h('a', { class: 'ptc-video-open', attrs: { target: '_blank', rel: 'noopener noreferrer' }, text: t('practice.videoOpen') });
      const check = h('button', { class: 'ptc-video-check', type: 'button', text: t('practice.videoCheck') });
      const info = h('span', { class: 'ptc-video-info' });
      const actions = h('div', { class: 'ptc-video-actions' }, open, check);

      const say = (text, tone) => {
        info.textContent = text;
        info.className = `ptc-video-info${tone ? ` is-${tone}` : ''}`;
      };

      const sync = () => {
        const parsed = parseVideoUrl(row.video_url);
        if (!parsed.ok) {
          actions.hidden = true;
          if (parsed.reason === 'empty') say('', '');
          else if (parsed.reason === 'scheme') say(t('practice.videoBadScheme'), 'bad');
          else if (parsed.reason === 'host') say(t('practice.videoBadHost'), 'bad');
          else say(t('practice.videoBadShape'), 'bad');
          return;
        }
        actions.hidden = false;
        open.href = parsed.openUrl;
        check.hidden = !parsed.checkable;
        if (parsed.provider === 'drive') say(`${providerLabel(parsed.provider, view.locale)} · ${t('practice.videoDriveNote')}`, 'info');
        else say(providerLabel(parsed.provider, view.locale), 'info');
      };

      check.addEventListener('click', async () => {
        const parsed = parseVideoUrl(row.video_url);
        if (!parsed.ok || !parsed.checkable) return;
        check.disabled = true;
        say(t('practice.videoChecking'), 'info');
        try {
          const url = `${ctx.api.baseUrl || ''}/api/video/status?url=${encodeURIComponent(parsed.openUrl)}`;
          const token = typeof ctx.api.getToken === 'function' ? ctx.api.getToken() : null;
          const res = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} });
          const body = await res.json().catch(() => ({}));
          if (body.state === 'ok') say(t('practice.videoOk'), 'ok');
          else if (body.state === 'missing') say(t('practice.videoMissing'), 'bad');
          else say(t('practice.videoUnknown'), 'info');
        } catch (err) {
          say(t('practice.videoUnknown'), 'info');
        } finally {
          check.disabled = false;
        }
      });

      sync();
      return h('div', { class: 'ptc-plan-video' },
        h('span', { class: 'ptc-plan-extras-label', text: t('practice.video') }),
        input,
        actions,
        info,
      );
    }

    const SVG_NS = 'http://www.w3.org/2000/svg';

    function boardBlock(row) {
      const label = h('span', { class: 'ptc-plan-extras-label', text: t('practice.drawing') });
      const toggle = h('button', { class: 'ptc-link-btn', type: 'button' });
      const body = h('div', { class: 'ptc-board-body' });
      const node = h('div', { class: 'ptc-plan-board' }, h('div', { class: 'ptc-plan-board-head' }, label, toggle), body);
      // a drill that already has a drawing opens with it: the coach sees his own work, not a button
      let open = !drawingIsEmpty(row.drawing);

      const sync = () => {
        const count = (row.drawing || []).length;
        toggle.textContent = open
          ? t('practice.hideBoard')
          : count ? t('practice.showBoardWith', { n: count }) : t('practice.showBoard');
        body.hidden = !open;
        node.classList.toggle('is-open', open);
      };

      const paintBoard = () => {
        if (!open) {
          body.replaceChildren();
          sync();
          return;
        }
        const svg = boardSvg(row, sync);
        const undo = button(t('practice.undoStroke'), { kind: 'ghost', onClick: () => { row.drawing.pop(); paintBoard(); } });
        const clear = button(t('practice.clearDrawing'), { kind: 'ghost', onClick: async () => {
          if (drawingIsEmpty(row.drawing)) return;
          const yes = await confirmDialog({
            title: t('practice.clearDrawing'),
            body: t('practice.clearDrawingAsk'),
            confirmLabel: t('practice.clearDrawing'),
            cancelLabel: t('common.cancel'),
          });
          if (!yes) return;
          row.drawing = [];
          paintBoard();
        } });
        body.replaceChildren(svg, h('div', { class: 'ptc-board-tools' }, undo, clear));
        sync();
      };

      toggle.addEventListener('click', () => { open = !open; paintBoard(); });
      paintBoard();
      return node;
    }

    // The half court and the coach's strokes, in one SVG. A stroke is stored in board coordinates,
    // never in screen ones, so the same drawing looks right on a phone, on a laptop and in the PDF.
    function boardSvg(row, onChange) {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${BOARD.width} ${BOARD.height}`);
      svg.setAttribute('class', 'ptc-board');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', t('practice.drawingHint'));

      const court = document.createElementNS(SVG_NS, 'g');
      court.setAttribute('class', 'ptc-board-court');
      for (const shape of courtShapes()) {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', strokeToPath(shape.points, shape.closed));
        if (shape.dashed) path.setAttribute('stroke-dasharray', '7 6');
        court.append(path);
      }
      const ink = document.createElementNS(SVG_NS, 'g');
      ink.setAttribute('class', 'ptc-board-ink');
      svg.append(court, ink);

      const drawStroke = (points) => {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', strokeToPath(points));
        ink.append(path);
        return path;
      };
      row.drawing = normalizeDrawing(row.drawing);
      row.drawing.forEach(drawStroke);

      const toBoard = (event) => {
        const matrix = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
        if (matrix && typeof svg.createSVGPoint === 'function') {
          const point = svg.createSVGPoint();
          point.x = event.clientX;
          point.y = event.clientY;
          const local = point.matrixTransform(matrix.inverse());
          return [Math.round(local.x * 10) / 10, Math.round(local.y * 10) / 10];
        }
        const box = svg.getBoundingClientRect();
        if (!box.width || !box.height) return null;
        return [
          Math.round((((event.clientX - box.left) / box.width) * BOARD.width) * 10) / 10,
          Math.round((((event.clientY - box.top) / box.height) * BOARD.height) * 10) / 10,
        ];
      };

      let stroke = null;
      let path = null;

      svg.addEventListener('pointerdown', (event) => {
        if (typeof event.button === 'number' && event.button > 0) return;
        const point = toBoard(event);
        if (!point) return;
        event.preventDefault();
        if (row.drawing.length >= MAX_STROKES || drawingPoints(row.drawing) + 2 > MAX_POINTS) {
          toast(t('practice.drawingFull'), 'info');
          return;
        }
        try { svg.setPointerCapture(event.pointerId); } catch (err) { /* a browser without capture still draws */ }
        // a tap leaves a dot: two almost equal points draw a round cap
        stroke = [point[0], point[1], point[0] + 0.8, point[1] + 0.8];
        row.drawing.push(stroke);
        path = drawStroke(stroke);
        if (onChange) onChange();
      });

      svg.addEventListener('pointermove', (event) => {
        if (!stroke) return;
        const point = toBoard(event);
        if (!point) return;
        event.preventDefault();
        const last = stroke.length;
        // points closer than 1.4 board units add nothing to the line but add to the payload
        if (Math.abs(point[0] - stroke[last - 2]) < 1.4 && Math.abs(point[1] - stroke[last - 1]) < 1.4) return;
        stroke.push(point[0], point[1]);
        path.setAttribute('d', strokeToPath(stroke));
      });

      for (const name of ['pointerup', 'pointercancel', 'pointerleave']) {
        svg.addEventListener(name, (event) => {
          if (!stroke) return;
          try { svg.releasePointerCapture(event.pointerId); } catch (err) { /* already released */ }
          stroke = null;
          path = null;
          if (onChange) onChange();
        });
      }

      return svg;
    }

    function iconBtn(text, title, onClick) {
      const node = h('button', { class: 'ptc-icon-btn', type: 'button', title, text });
      node.addEventListener('click', onClick);
      return node;
    }

    function addDrill() {
      state.parts = [...state.parts, {
        name: '', category: 'fundamentals', skill: null, minutes: 10,
        sets: null, reps: null, rest_seconds: null, intensity: null,
        coach_note: '', media_note: '', drawing: [], rating: null, video_url: '', position: state.parts.length + 1,
      }];
      refresh();
    }

    function skeletonRows() {
      return suggestedSkeleton().map((row, index) => ({ ...row, position: index + 1, skill: null, sets: null, reps: null, rest_seconds: null, intensity: null, coach_note: '', media_note: '', drawing: [], rating: null, video_url: '' }));
    }

    // ---- writing ----------------------------------------------------------

    async function save() {
      if (state.busy) return;
      if (!state.teamId) { toast(t('practice.pickTeam'), 'info'); return; }
      const timing = planTiming(state.parts, state.duration);
      if (!timing.fits) { toast(t('practice.over', { over: timing.over }), 'bad'); return; }
      state.busy = true;
      try {
        const session = await ensureSession();
        // the end time follows the length the coach typed, always: keeping the stored end_at made
        // a saved plan reload with its old length, which is the number the screen promises to keep
        const startAt = session.start_at || '17:00';
        await ctx.api.trainings.update(session.id, {
          start_at: startAt,
          end_at: addMinutes(startAt, state.duration),
          objectives: state.objectives,
          plan_notes: state.notes,
        });
        const existing = sortParts(session.session_parts || []);
        const kept = new Set();
        for (let index = 0; index < state.parts.length; index += 1) {
          const row = state.parts[index];
          const payload = {
            // an unnamed drill stays unnamed in the database: the placeholder belongs to the
            // input, not to the coach's plan, and the PDF prints the part name instead.
            name: (row.name || '').trim(),
            minutes: Number(row.minutes) || 1,
            position: index + 1,
            category: row.category || null,
            skill: row.skill || null,
            sets: row.sets == null ? null : Number(row.sets),
            reps: row.reps == null ? null : Number(row.reps),
            rest_seconds: row.rest_seconds == null ? null : Number(row.rest_seconds),
            intensity: row.intensity || null,
            coach_note: row.coach_note || '',
            media_note: row.media_note || '',
            drawing: normalizeDrawing(row.drawing),
            rating: clampRating(row.rating),
            video_url: String(row.video_url || '').trim(),
          };
          if (row.id) {
            await ctx.api.parts.update(row.id, payload);
            kept.add(row.id);
          } else {
            const created = await ctx.api.parts.create({ session_id: session.id, ...payload });
            row.id = created && created.id;
            kept.add(row.id);
          }
        }
        for (const old of existing) {
          if (!kept.has(old.id)) await ctx.api.parts.remove(old.id);
        }
        await loadPlan();
        toast(t('practice.saved'), 'ok');
        paint();
      } catch (err) {
        toast(view.errorText(err), 'bad');
      } finally {
        state.busy = false;
      }
    }

    async function duplicate() {
      if (!state.session) return;
      state.busy = true;
      try {
        const next = prompt(t('practice.duplicateDate'), addDays(state.date, 1));
        if (!next) return;
        const created = await ctx.api.trainings.create({
          team_id: state.teamId,
          date: next,
          start_at: state.session.start_at || '17:00',
          end_at: state.session.end_at || addMinutes('17:00', state.duration),
          title: state.session.title || t('practice.defaultTitle'),
          kind: 'training',
          objectives: state.objectives,
          plan_notes: state.notes,
        });
        for (const row of duplicateRows(state.parts, created.id)) await ctx.api.parts.create(row);
        toast(t('practice.duplicated', { date: next }), 'ok');
      } catch (err) {
        toast(view.errorText(err), 'bad');
      } finally {
        state.busy = false;
      }
    }

    function addDays(iso, days) {
      const date = new Date(`${iso}T00:00:00`);
      date.setDate(date.getDate() + days);
      return date.toISOString().slice(0, 10);
    }

    // The report is behind the caller's own token, so a plain window.open would land on
    // "sign in required": fetch it with the header the app already uses, then hand the
    // bytes to the browser as a download.
    async function openPdf() {
      if (!state.session) return;
      const url = `${ctx.api.baseUrl || ''}/api/reports/practice/${state.session.id}?format=pdf&lang=${view.locale}`;
      const token = typeof ctx.api.getToken === 'function' ? ctx.api.getToken() : null;
      try {
        const res = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} });
        if (!res.ok) throw new Error(`pdf_${res.status}`);
        const blob = await res.blob();
        const href = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = href;
        link.download = `practice-plan-${state.session.date || 'plan'}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(href), 4000);
      } catch (err) {
        toast(view.errorText(err), 'bad');
      }
    }

    async function refresh() {
      try {
        paint();
      } catch (err) {
        toast(view.errorText(err), 'bad');
      }
    }

    // ---- start ------------------------------------------------------------

    (async () => {
      try {
        await loadTeams();
        await loadPlan();
        paint();
      } catch (err) {
        view.paint(view.header([]), card(emptyState({ title: t('practice.failed'), body: view.errorText(err), iconName: 'chart' })));
      }
    })();

    return { destroy() {} };
  },
};
