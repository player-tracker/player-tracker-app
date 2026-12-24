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
    // the drawing and the video link travel with the drill; the rating does not, because it says
    // how that day went
    drawing: Array.isArray(row.drawing) ? row.drawing : [],
    video_url: row.video_url || '',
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

// ---- the tactical board ---------------------------------------------------
//
// A drill's drawing is not an image: it is the strokes the coach made on a half court, kept as flat
// coordinate arrays in the board's own space (15m x 14m mapped to 500 x 470, basket at the bottom).
// The screen draws them as SVG and the PDF draws them as vectors, from this one definition, so a
// plan stays a few kilobytes and nothing has to be uploaded or stored as a file.

export const BOARD = { width: 500, height: 470 };
export const MAX_STROKES = 40;
export const MAX_POINTS = 900;

// one decimal, as a number a person would write: 109.9, never 109.89999999999999 in the stored JSON
const round1 = (n) => Number(n.toFixed(1));

/** A circle as a closed polyline: one shape type serves the screen and the PDF. */
function circlePoints(cx, cy, r, steps = 40) {
  const points = [];
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    points.push(round1(cx + r * Math.cos(angle)), round1(cy + r * Math.sin(angle)));
  }
  return points;
}

/** An arc as a polyline. Angles in radians, screen space (y grows downward). */
function arcPoints(cx, cy, r, from, to, steps = 40) {
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = from + ((to - from) * i) / steps;
    points.push(round1(cx + r * Math.cos(angle)), round1(cy + r * Math.sin(angle)));
  }
  return points;
}

/**
 * The half court the coach draws on, as flat polylines (the same shape the strokes are stored in).
 * FIBA measurements scaled to the board: 15m wide -> 500, 14m deep -> 470.
 */
export function courtShapes() {
  const rimX = 250;
  const rimY = 417.5;          // basket centre 1.575m from the baseline
  const keyTop = 277;          // free-throw line 5.8m from the baseline
  const keyHalf = 81.5;        // the key is 4.9m wide
  const cornerX = 30;          // three-point line 0.9m in from each sideline
  const arcY = round1(rimY - Math.sqrt(225 * 225 - 220 * 220));
  const arcStart = Math.atan2(arcY - rimY, cornerX - rimX);
  const arcEnd = Math.atan2(arcY - rimY, BOARD.width - cornerX - rimX);
  return [
    { points: [0, 0, BOARD.width, 0, BOARD.width, BOARD.height, 0, BOARD.height], closed: true },
    { points: [rimX - keyHalf, keyTop, rimX + keyHalf, keyTop, rimX + keyHalf, BOARD.height, rimX - keyHalf, BOARD.height], closed: true },
    { points: circlePoints(rimX, keyTop, 60), closed: true },
    { points: circlePoints(rimX, rimY, 12), closed: true },
    { points: [rimX - 30, 430, rimX + 30, 430] },
    { points: [cornerX, BOARD.height, cornerX, arcY] },
    { points: arcPoints(rimX, rimY, 225, arcStart, arcEnd) },
    { points: [BOARD.width - cornerX, arcY, BOARD.width - cornerX, BOARD.height] },
    { points: arcPoints(rimX, 0, 60, 0, Math.PI) },
  ];
}

/** An SVG path for one stroke, as a flat [x0,y0,x1,y1,...] list. Empty string when there is nothing. */
export function strokeToPath(points, closed = false) {
  if (!Array.isArray(points) || points.length < 4) return '';
  let d = `M ${points[0]} ${points[1]}`;
  for (let i = 2; i + 1 < points.length; i += 2) d += ` L ${points[i]} ${points[i + 1]}`;
  return closed ? `${d} Z` : d;
}

/**
 * Whatever came back from the database, made safe to draw: pairs of finite numbers inside the
 * board, at most MAX_STROKES strokes and MAX_POINTS points. A bad row loses the bad stroke, not
 * the plan.
 */
export function normalizeDrawing(raw) {
  const strokes = Array.isArray(raw) ? raw : [];
  const out = [];
  let points = 0;
  for (const stroke of strokes) {
    if (!Array.isArray(stroke) || out.length >= MAX_STROKES) continue;
    const clean = [];
    for (let i = 0; i + 1 < stroke.length; i += 2) {
      const x = Number(stroke[i]);
      const y = Number(stroke[i + 1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (points + clean.length / 2 >= MAX_POINTS) break;
      clean.push(round1(Math.min(BOARD.width, Math.max(0, x))), round1(Math.min(BOARD.height, Math.max(0, y))));
    }
    if (clean.length < 4) continue;
    points += clean.length / 2;
    out.push(clean);
  }
  return out;
}

export function drawingIsEmpty(drawing) {
  return !Array.isArray(drawing) || drawing.length === 0;
}

/** Points already spent on a drawing, for the cap the screen enforces while the coach draws. */
export function drawingPoints(drawing) {
  return (Array.isArray(drawing) ? drawing : []).reduce((sum, stroke) => sum + (Array.isArray(stroke) ? stroke.length / 2 : 0), 0);
}

/** A rating is 1..5 or nothing at all: never 0, never 7, never a fraction. */
export function clampRating(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const whole = Math.round(n);
  return whole >= 1 && whole <= 5 ? whole : null;
}
