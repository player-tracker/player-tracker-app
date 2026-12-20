// Attendance rules, kept pure so they can be tested without a browser.
//
// The product rule this file exists for: attendance is per session, and a player
// with no record is NOT absent. "Unrecorded" is its own state everywhere.
// The rate is the spec's formula: (present + late) / completed records.

export const STATUSES = ['present', 'absent', 'late', 'excused'];

export const STATUS_TONE = {
  present: 'ok',
  absent: 'bad',
  late: 'warn',
  excused: 'info',
};

export function isStatus(value) {
  return STATUSES.includes(value);
}

/** Round to one decimal, like the server's attendance_pct. */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/**
 * @param {Array<{id:string,name?:string}>} roster players on the team
 * @param {Array<{player_id:string,status:string,id?:string}>} records rows from the attendance table
 */
export function summarize(roster, records) {
  const byPlayer = new Map();
  for (const row of records || []) byPlayer.set(row.player_id, row);
  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  let recorded = 0;
  for (const player of roster || []) {
    const row = byPlayer.get(player.id);
    if (row && isStatus(row.status)) {
      recorded += 1;
      counts[row.status] += 1;
    }
  }
  const total = (roster || []).length;
  return {
    total,
    recorded,
    unrecorded: total - recorded,
    ...counts,
    pct: rate(counts),
  };
}

/**
 * The spec's attendance rate: (present + late) / completed records.
 * null when there is no denominator, never 0.
 */
export function rate(counts) {
  const present = counts.present || 0;
  const late = counts.late || 0;
  const completed = present + late + (counts.absent || 0) + (counts.excused || 0);
  if (!completed) return null;
  return round1((100 * (present + late)) / completed);
}

/** Current status for a player: one of STATUSES, or null for "not recorded". */
export function statusOf(records, playerId) {
  const row = (records || []).find((r) => r.player_id === playerId);
  return row && isStatus(row.status) ? row.status : null;
}

/**
 * Compare a draft ({playerId: status|null}) with what the server has and return
 * the rows to create, the rows to update and the ones that should be cleared.
 * A null draft value means "leave this player unrecorded".
 */
export function planChanges({ roster, records, draft }) {
  const existing = new Map();
  for (const row of records || []) existing.set(row.player_id, row);
  const create = [];
  const update = [];
  const remove = [];
  for (const player of roster || []) {
    const wanted = draft[player.id];
    const row = existing.get(player.id);
    if (!wanted) {
      if (row) remove.push(row); // the user cleared a recorded status
      continue;
    }
    if (!isStatus(wanted)) continue;
    if (!row) create.push({ player_id: player.id, status: wanted });
    else if (row.status !== wanted) update.push({ id: row.id, player_id: player.id, status: wanted });
  }
  return { create, update, remove };
}

/**
 * Save attendance for one session through POST /api/attendance/bulk, which upserts
 * on (session_id, player_id). A cleared status is deleted row by row because the
 * bulk call cannot express "remove".
 *
 * Any server answer other than 2xx is thrown: the screen shows it.
 *
 * @returns {{saved:number, cleared:number}}
 */
export async function saveAttendance(api, { sessionId, roster, records, draft }) {
  const changes = planChanges({ roster, records, draft });
  const order = new Map((roster || []).map((player, index) => [player.id, index]));
  const rows = [
    ...changes.create.map((row) => ({ player_id: row.player_id, status: row.status })),
    ...changes.update.map((row) => ({ player_id: row.player_id, status: row.status })),
  ].sort((a, b) => (order.get(a.player_id) ?? 0) - (order.get(b.player_id) ?? 0));
  if (!rows.length && !changes.remove.length) return { saved: 0, cleared: 0 };

  let saved = 0;
  if (rows.length) {
    const answer = await api.attendance.bulk(sessionId, rows);
    saved = answer && typeof answer.saved === 'number' ? answer.saved : rows.length;
  }
  for (const row of changes.remove) await api.attendance.remove(row.id);
  return { saved, cleared: changes.remove.length };
}
