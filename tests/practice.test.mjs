// The practice plan: the taxonomy a coach picks from, the arithmetic he checks, and the PDF he
// takes to the court. Pure functions plus the router, no browser.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PARTS, INTENSITIES, label, partById, totalMinutes, planTiming, moveItem, duplicateRows,
  BOARD, MAX_POINTS, MAX_STROKES, courtShapes, strokeToPath, normalizeDrawing, drawingIsEmpty, drawingPoints, clampRating,
} from '../web/modules/core/models/practice.js';
import { createGamesRouter } from '../web/modules/games/server/routes.mjs';

test('the eleven parts are there, in the order a session runs', () => {
  assert.equal(PARTS.length, 11);
  assert.deepEqual(PARTS.map((p) => p.id), [
    'warmup', 'physical', 'fundamentals', 'individual_offense', 'individual_defense',
    'team_offense', 'team_defense', 'transition', 'game_situations', 'scrimmage', 'cooldown',
  ]);
  assert.equal(partById('fundamentals').skills.length, 18);
  assert.equal(partById('scrimmage').skills.length, 5);
  assert.equal(label(PARTS, 'warmup', 'ar'), 'الإحماء');
  assert.equal(label(PARTS, 'warmup', 'en'), 'Warm-up');
  assert.equal(label(INTENSITIES, 'high', 'ar'), 'عالية');
});

test('the plan total is the sum of the drills, and an empty plan is zero, not blank', () => {
  assert.equal(totalMinutes([]), 0);
  assert.equal(totalMinutes(null), 0);
  assert.equal(totalMinutes([{ minutes: 12 }, { minutes: 25 }, { minutes: 8 }]), 45);
});

test('a plan over the session length is refused before the database has to', () => {
  const fits = planTiming([{ minutes: 30 }, { minutes: 40 }], 90);
  assert.equal(fits.total, 70);
  assert.equal(fits.left, 20);
  assert.equal(fits.over, 0);
  assert.equal(fits.fits, true);

  const over = planTiming([{ minutes: 60 }, { minutes: 45 }], 90);
  assert.equal(over.over, 15);
  assert.equal(over.fits, false);
});

test('moving a drill renumbers the plan from one', () => {
  const rows = [{ id: 'a', position: 1 }, { id: 'b', position: 2 }, { id: 'c', position: 3 }];
  const moved = moveItem(rows, 2, 0);
  assert.deepEqual(moved.map((r) => r.id), ['c', 'a', 'b']);
  assert.deepEqual(moved.map((r) => r.position), [1, 2, 3]);
  assert.deepEqual(rows.map((r) => r.id), ['a', 'b', 'c'], 'the input is not touched');
  assert.deepEqual(moveItem(rows, 9, 0).map((r) => r.id), ['a', 'b', 'c'], 'an impossible move is a no-op');
});

test('duplicating a plan copies the drills, not the ids', () => {
  const rows = [{ id: 'old', name: 'تصويب', category: 'fundamentals', skill: 'shooting', minutes: 15, sets: 3, reps: 10, rest_seconds: 60, intensity: 'high', coach_note: 'من الحركة', media_note: '' }];
  const copy = duplicateRows(rows, 'new-session');
  assert.equal(copy.length, 1);
  assert.equal(copy[0].session_id, 'new-session');
  assert.equal(copy[0].id, undefined);
  assert.equal(copy[0].name, 'تصويب');
  assert.equal(copy[0].position, 1);
  assert.equal(copy[0].rest_seconds, 60);
});

test('the practice report answers JSON and a PDF for the session it was asked about', async () => {
  const id = '50000000-0000-0000-0000-000000000001';
  const calls = [];
  const router = createGamesRouter({ supa: async (path, opts) => {
    calls.push({ path, ...opts });
    assert.equal(opts.token, 'synthetic-user-token');
    if (path.startsWith('/rest/v1/sessions?')) return { status: 200, data: [{ id, team_id: 't1', date: '2026-12-24', start_at: '17:00:00', end_at: '18:30:00', title: 'حصة', objectives: 'تحسين التصويب', plan_notes: 'ملاحظة' }] };
    if (path.startsWith('/rest/v1/session_parts?')) return { status: 200, data: [
      { id: 'p1', name: 'إحماء ديناميكي', category: 'warmup', skill: 'dynamic', minutes: 12, position: 1, coach_note: '', intensity: 'low' },
      { id: 'p2', name: 'تصويب من الحركة', category: 'fundamentals', skill: 'shooting', minutes: 20, position: 2, coach_note: 'من الحركة', intensity: 'high', sets: 3, reps: 10, rest_seconds: 60 },
    ] };
    if (path.startsWith('/rest/v1/teams?')) return { status: 200, data: [{ id: 't1', name: 'فريق 2012' }] };
    return { status: 200, data: [] };
  } });
  const request = (format) => router({ method: 'GET', token: 'synthetic-user-token',
    url: new URL(`http://test.invalid/api/reports/practice/${id}?format=${format}&lang=ar`) });

  const json = await request('json');
  assert.equal(json.status, 200);
  assert.equal(json.body.drills.length, 2);
  assert.equal(json.body.drills[0].category_label, 'الإحماء');
  assert.equal(json.body.drills[1].skill_label, 'التصويب');
  assert.equal(json.body.drills[1].intensity_label, 'عالية');
  assert.equal(json.body.total_minutes, 32);
  assert.equal(json.body.duration, 90);
  assert.equal(json.body.team.name, 'فريق 2012');

  const pdf = await request('pdf');
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  assert.match(pdf.raw.subarray(0, 20).toString(), /^%PDF-/);
});


// ---- the board and the rating ------------------------------------------------

test('the court is a half court, and every shape stays inside the board', () => {
  const shapes = courtShapes();
  assert.ok(shapes.length >= 8);
  for (const shape of shapes) {
    assert.equal(shape.points.length % 2, 0, 'points are flat pairs');
    assert.ok(shape.points.length >= 4);
    for (let i = 0; i < shape.points.length; i += 2) {
      assert.ok(shape.points[i] >= 0 && shape.points[i] <= BOARD.width, `x ${shape.points[i]} inside the board`);
      assert.ok(shape.points[i + 1] >= 0 && shape.points[i + 1] <= BOARD.height, `y ${shape.points[i + 1]} inside the board`);
    }
  }
  // the three-point arc reaches above the free-throw line: the arc is the big one
  const arc = shapes.reduce((wide, shape) => (shape.points.length > wide.points.length ? shape : wide));
  assert.ok(arc.points.length > 60);
  assert.ok(Math.min(...arc.points.filter((_, i) => i % 2 === 1)) < 200);
});

test('a stroke becomes a path, and a closed shape closes', () => {
  assert.equal(strokeToPath([0, 0, 10, 10]), 'M 0 0 L 10 10');
  assert.equal(strokeToPath([0, 0, 10, 10], true), 'M 0 0 L 10 10 Z');
  assert.equal(strokeToPath([]), '');
  assert.equal(strokeToPath([1, 2]), '');
});

test('a drawing from the database is made safe before it is drawn', () => {
  // junk rows are dropped, one bad stroke does not lose the plan
  const cleaned = normalizeDrawing([[0, 0, 10, 10], ['x', 'y'], null, [5], [400, 400, 900, -40]]);
  assert.equal(cleaned.length, 2);
  // coordinates are clamped to the board, so a stroke drawn off the edge still prints inside it
  assert.deepEqual(cleaned[1], [400, 400, 500, 0]);
  assert.deepEqual(normalizeDrawing(null), []);
  assert.deepEqual(normalizeDrawing('nonsense'), []);
  assert.equal(drawingIsEmpty([]), true);
  assert.equal(drawingIsEmpty([[0, 0, 1, 1]]), false);
  assert.equal(drawingPoints([[0, 0, 1, 1], [2, 2, 3, 3, 4, 4]]), 5);
});

test('the board caps how much one drill can carry', () => {
  const long = Array.from({ length: MAX_POINTS + 200 }, (_, i) => [i % BOARD.width, (i * 7) % BOARD.height]).flat();
  const capped = normalizeDrawing([long]);
  assert.ok(drawingPoints(capped) <= MAX_POINTS);
  const many = normalizeDrawing(Array.from({ length: MAX_STROKES + 10 }, () => [0, 0, 5, 5]));
  assert.equal(many.length, MAX_STROKES);
});

test('a rating is 1..5 or nothing, never 0', () => {
  assert.equal(clampRating(1), 1);
  assert.equal(clampRating(5), 5);
  assert.equal(clampRating('4'), 4);
  assert.equal(clampRating(3.4), 3);
  assert.equal(clampRating(0), null);
  assert.equal(clampRating(6), null);
  assert.equal(clampRating(null), null);
  assert.equal(clampRating(undefined), null);
  assert.equal(clampRating('abc'), null);
});

test('a duplicated plan carries the drawing and not the rating', () => {
  const [row] = duplicateRows([{ name: 'shooting', minutes: 12, drawing: [[0, 0, 10, 10]], rating: 5 }], 'session-2');
  assert.deepEqual(row.drawing, [[0, 0, 10, 10]]);
  assert.equal('rating' in row, false, 'how it went is about that day, not the copy');
  assert.equal(row.session_id, 'session-2');
});

// ---- the drill's video link --------------------------------------------------

test('a pasted link is read as a provider, or refused with a reason', async () => {
  const { parseVideoUrl, providerLabel, blockedHost } = await import('../web/modules/core/models/video.js');
  const yt = parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(yt.ok, true);
  assert.equal(yt.provider, 'youtube');
  assert.equal(yt.id, 'dQw4w9WgXcQ');
  assert.equal(yt.openUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(yt.checkable, true);
  // the three shapes a coach actually pastes
  assert.equal(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(parseVideoUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(parseVideoUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');

  const drive = parseVideoUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view?usp=sharing');
  assert.equal(drive.ok, true);
  assert.equal(drive.provider, 'drive');
  assert.equal(drive.openUrl, 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view');
  // a private file cannot be promised open from outside
  assert.equal(drive.checkable, false);

  assert.equal(parseVideoUrl('').reason, 'empty');
  assert.equal(parseVideoUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ').reason, 'scheme');
  assert.equal(parseVideoUrl('youtube.com/watch?v=dQw4w9WgXcQ').reason, 'shape');
  assert.equal(parseVideoUrl('https://www.youtube.com/watch?v=short').reason, 'shape');
  assert.equal(parseVideoUrl('https://localhost:8000/x').reason, 'host');
  assert.equal(parseVideoUrl('https://127.0.0.1/x').ok, false);
  assert.equal(blockedHost('10.1.2.3'), true);
  assert.equal(blockedHost('example.com'), false);

  const other = parseVideoUrl('https://vimeo.com/123456789');
  assert.equal(other.ok, true);
  assert.equal(other.provider, 'other');

  assert.equal(providerLabel('youtube', 'ar'), 'يوتيوب');
  assert.equal(providerLabel('drive', 'en'), 'Drive');
});
