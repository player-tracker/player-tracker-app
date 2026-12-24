// The practice plan: the taxonomy a coach picks from, the arithmetic he checks, and the PDF he
// takes to the court. Pure functions plus the router, no browser.

import assert from 'node:assert/strict';
import test from 'node:test';

import { PARTS, INTENSITIES, label, partById, totalMinutes, planTiming, moveItem, duplicateRows } from '../web/modules/core/models/practice.js';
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
