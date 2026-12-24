// Practice plan: the taxonomy of a basketball session and the arithmetic a coach checks.
//
// Pure data and pure functions, so the screen, the PDF and the tests all agree on one source:
//   * the eleven parts of a session, in the order a session runs, with the skills under each,
//   * the total time of a plan,
//   * what a duplicate of a plan copies,
//   * the order a dragged drill lands in.
//
// The parts and skills are the coach's own list (his spec, 24/12). Names are Arabic and English
// because the app switches language without a reload.

export const PARTS = [
  { id: 'warmup', ar: 'الإحماء', en: 'Warm-up', skills: [
    ['dynamic', 'الإحماء الديناميكي', 'Dynamic warm-up'],
    ['mobility', 'المرونة والتنشيط', 'Mobility & activation'],
  ] },
  { id: 'physical', ar: 'الإعداد البدني', en: 'Physical preparation', skills: [
    ['strength', 'القوة', 'Strength'],
    ['speed', 'السرعة', 'Speed'],
    ['agility', 'الرشاقة', 'Agility'],
    ['endurance', 'التحمل', 'Endurance'],
    ['power', 'القدرة العضلية', 'Power'],
    ['coordination', 'التوافق والتوازن', 'Coordination & balance'],
  ] },
  { id: 'fundamentals', ar: 'المهارات الأساسية', en: 'Fundamentals', skills: [
    ['ball_handling', 'التحكم بالكرة', 'Ball handling'],
    ['dribbling', 'المحاورة', 'Dribbling'],
    ['passing', 'التمرير', 'Passing'],
    ['receiving', 'استقبال الكرة', 'Receiving'],
    ['shooting', 'التصويب', 'Shooting'],
    ['free_throws', 'الرميات الحرة', 'Free throws'],
    ['finishing', 'الإنهاء على السلة', 'Finishing'],
    ['footwork', 'تحركات القدمين', 'Footwork'],
    ['pivoting', 'الارتكاز والدوران', 'Pivoting'],
    ['stopping', 'التوقف والانطلاق', 'Stopping & starting'],
    ['rebounding', 'المتابعة', 'Rebounding'],
    ['def_stance', 'الوقفة الدفاعية', 'Defensive stance'],
    ['def_slides', 'التحركات الدفاعية', 'Defensive slides'],
    ['closeouts', 'إغلاق المساحات على المصوب', 'Closeouts'],
    ['boxing_out', 'حجز المنافس للمتابعة', 'Boxing out'],
    ['screening', 'الحجز', 'Screening'],
    ['cutting', 'القطع بدون كرة', 'Cutting'],
    ['triple_threat', 'وضع التهديد الثلاثي', 'Triple threat'],
  ] },
  { id: 'individual_offense', ar: 'الهجوم الفردي', en: 'Individual offense', skills: [] },
  { id: 'individual_defense', ar: 'الدفاع الفردي', en: 'Individual defense', skills: [] },
  { id: 'team_offense', ar: 'الهجوم الجماعي', en: 'Team offense', skills: [] },
  { id: 'team_defense', ar: 'الدفاع الجماعي', en: 'Team defense', skills: [] },
  { id: 'transition', ar: 'التحولات', en: 'Transition', skills: [
    ['off_transition', 'التحول الهجومي', 'Offensive transition'],
    ['def_transition', 'التحول الدفاعي', 'Defensive transition'],
  ] },
  { id: 'game_situations', ar: 'مواقف اللعب', en: 'Game situations', skills: [] },
  { id: 'scrimmage', ar: 'اللعب التطبيقي', en: 'Scrimmage', skills: [
    ['1v1', '1 ضد 1', '1v1'],
    ['2v2', '2 ضد 2', '2v2'],
    ['3v3', '3 ضد 3', '3v3'],
    ['4v4', '4 ضد 4', '4v4'],
    ['5v5', '5 ضد 5', '5v5'],
  ] },
  { id: 'cooldown', ar: 'التهدئة والاستشفاء', en: 'Cool-down & recovery', skills: [] },
];

export const INTENSITIES = [
  { id: 'low', ar: 'خفيفة', en: 'Low' },
  { id: 'medium', ar: 'متوسطة', en: 'Medium' },
  { id: 'high', ar: 'عالية', en: 'High' },
  { id: 'max', ar: 'قصوى', en: 'Max' },
];

/** The label for a part, skill or intensity in the current language. */
export function label(list, id, locale) {
  const row = (list || []).find((item) => item.id === id);
  if (!row) return '';
  return locale === 'en' ? row.en : row.ar;
}

export function partById(id) {
  return PARTS.find((part) => part.id === id) || null;
}

export function skillById(partId, skillId) {
  const part = partById(partId);
  if (!part) return null;
  const row = part.skills.find(([id]) => id === skillId);
  return row ? { id: row[0], ar: row[1], en: row[2] } : null;
}

/** Every drill's minutes added up. Null in, zero out: an empty plan is 0 minutes, not blank. */
export function totalMinutes(parts) {
  return (parts || []).reduce((sum, row) => sum + (Number(row && row.minutes) || 0), 0);
}

/**
 * What the coach still has to account for.
 * over    - the plan is longer than the session: the database refuses it, so the screen warns first
 * left    - minutes of the session the plan does not use yet (a plan need not fill the session)
 */
export function planTiming(parts, sessionMinutes) {
  const total = totalMinutes(parts);
  const budget = Number(sessionMinutes) || 0;
  return {
    total,
    budget,
    over: budget > 0 ? Math.max(0, total - budget) : 0,
    left: budget > 0 ? Math.max(0, budget - total) : 0,
    fits: budget === 0 || total <= budget,
  };
}

/**
 * Move one drill to another position and renumber everything 1..n.
 * Returns a new array; the input is never touched.
 */
export function moveItem(rows, from, to) {
  const list = [...(rows || [])];
  if (from < 0 || from >= list.length) return list;
  const target = Math.max(0, Math.min(list.length - 1, to));
  const [moved] = list.splice(from, 1);
  list.splice(target, 0, moved);
  return list.map((row, index) => ({ ...row, position: index + 1 }));
}

/** The rows to send when a plan is duplicated onto a new date: same drills, new session. */
export function duplicateRows(parts, sessionId) {
  return (parts || []).map((row, index) => ({
    session_id: sessionId,
    name: row.name,
    category: row.category || null,
    skill: row.skill || null,
    minutes: Number(row.minutes) || 0,
    sets: row.sets == null ? null : Number(row.sets),
    reps: row.reps == null ? null : Number(row.reps),
    rest_seconds: row.rest_seconds == null ? null : Number(row.rest_seconds),
    intensity: row.intensity || null,
    coach_note: row.coach_note || '',
    media_note: row.media_note || '',
    position: index + 1,
  }));
}

/**
 * The parts a coach most likely wants on a plan of this length, used only to show the shape of a
 * session (warm-up, fundamentals, team, cool-down) - never to write a plan for him.
 */
export function suggestedSkeleton() {
  return [
    { category: 'warmup', name: '', minutes: 12 },
    { category: 'fundamentals', name: '', minutes: 25 },
    { category: 'team_offense', name: '', minutes: 20 },
    { category: 'scrimmage', name: '', minutes: 15 },
    { category: 'cooldown', name: '', minutes: 8 },
  ];
}
