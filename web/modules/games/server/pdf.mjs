// Server-side PDF for the three reports.
//
// pdfkit (which brings fontkit for Arabic shaping) is a declared dependency in
// package.json, pinned to an exact version. routes.mjs still loads this module
// lazily and answers 501 pdf_unavailable if it cannot be loaded, so a broken
// install reports the problem instead of crashing on boot.
//
// Layout rules that matter for Arabic:
//  - the text is drawn token by token from right to left, because pdfkit lays
//    out left to right and would otherwise reverse the words;
//  - a run of digits/Latin tokens is drawn as one unit in its own order, so
//    "27-24" and "44%" never come out reversed;
//  - the font is embedded, so the parent's phone shows Arabic, not boxes.
// The numbers come from the report object the API already computed: nothing is
// recalculated here.

import { createRequire } from 'node:module';
import { BOARD, courtShapes, normalizeDrawing } from '../../core/models/practice.js';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');

const ARABIC_FONTS = [
  process.env.PT_PDF_FONT,
  path.join(REPO, 'web/assets/fonts/noto-sans-arabic-400.ttf'),
  path.join(REPO, 'web/assets/fonts/plex-arabic-400.ttf'),
  '/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf',
].filter(Boolean);

const LATIN_FONTS = [
  process.env.PT_PDF_LATIN_FONT,
  path.join(REPO, 'web/assets/fonts/plex-latin-400.ttf'),
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
].filter(Boolean);

const AR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

function tokens(text) {
  return String(text === null || text === undefined ? '' : text).split(/\s+/).filter(Boolean);
}

/** Split one token into runs that a single font can draw. */
function runsOf(token) {
  const out = [];
  let cur = '';
  let curAr = null;
  for (const ch of token) {
    // Digits and punctuation belong to the run they sit in: a colon or a
    // bracket pulled into its own Latin run lands on the wrong side of an
    // Arabic word. Only a Latin letter starts a Latin run.
    const isLetter = /[A-Za-z]/.test(ch);
    const isAr = isLetter ? false : AR_RE.test(ch) || curAr === true;
    if (curAr === null) { curAr = isAr; cur = ch; continue; }
    if (isAr === curAr) { cur += ch; continue; }
    out.push({ text: cur, font: curAr ? 'arabic' : 'latin' });
    cur = ch; curAr = isAr;
  }
  if (cur) out.push({ text: cur, font: curAr ? 'arabic' : 'latin' });
  return out;
}

/** Turn a line into font-tagged items, keeping word spacing. */
function itemsOf(text) {
  const items = [];
  tokens(text).forEach((tok, i) => {
    if (i) items.push({ text: ' ', font: AR_RE.test(tok) ? 'arabic' : 'latin' });
    for (const r of runsOf(tok)) items.push(r);
  });
  return items;
}

/** Width of one run. The Arabic face has no usable space glyph, so a space is
 *  measured in the Latin face; without this the words of an Arabic line touch. */
function itemWidth(doc, it, size) {
  if (it.text === ' ') {
    doc.font('latin').fontSize(size);
    return Math.max(doc.widthOfString(' '), size * 0.32);
  }
  doc.font(it.font).fontSize(size);
  return doc.widthOfString(it.text);
}

function measure(doc, items, size) {
  let total = 0;
  for (const it of items) total += itemWidth(doc, it, size);
  return total;
}

function drawItems(doc, items, startX, y, size, { color = '#14213a', dir = 'rtl' } = {}) {
  let x = startX;
  for (const it of items) {
    const w = itemWidth(doc, it, size);
    if (it.text !== ' ') {
      doc.font(it.font).fontSize(size).fillColor(color);
      doc.text(it.text, dir === 'rtl' ? x - w : x, y, { lineBreak: false });
    }
    x += dir === 'rtl' ? -w : w;
  }
  return x;
}

/** Draw one line right aligned at `right`.
 *  Arabic lines run right to left; a line with no Arabic keeps its own order. */
function rtl(doc, text, right, y, size, opts = {}) {
  const items = itemsOf(text);
  if (!AR_RE.test(String(text || ''))) {
    return drawItems(doc, items, right - measure(doc, items, size), y, size, { ...opts, dir: 'ltr' });
  }
  return drawItems(doc, items, right, y, size, { ...opts, dir: 'rtl' });
}

/** Draw a line left aligned at `left` (dates, page numbers, Latin labels). */
function ltr(doc, text, left, y, size, opts = {}) {
  const items = itemsOf(text);
  // A left-aligned Arabic block still reads right to left: its first word sits
  // at the right edge of the block, not the left.
  if (AR_RE.test(String(text || ''))) {
    return drawItems(doc, items, left + measure(doc, items, size), y, size, { color: '#4a5878', ...opts, dir: 'rtl' });
  }
  return drawItems(doc, items, left, y, size, { color: '#4a5878', ...opts, dir: 'ltr' });
}

/** Draw a line centred inside [x, x+width]. */
function ctr(doc, text, x, width, y, size, opts = {}) {
  const items = itemsOf(text);
  const w = measure(doc, items, size);
  // An Arabic string centred in a cell still reads right to left; drawing it
  // left to right would reverse its words.
  if (AR_RE.test(String(text || ''))) {
    return drawItems(doc, items, x + (width + w) / 2, y, size, { color: '#14213a', ...opts, dir: 'rtl' });
  }
  return drawItems(doc, items, x + (width - w) / 2, y, size, { color: '#14213a', ...opts, dir: 'ltr' });
}

function fmt(v, t) {
  if (v === null || v === undefined || v === '') return t('msg.notAvailable');
  return String(v);
}

/** Attendance rate together with the counts it came from, so a reader can
 *  check the arithmetic instead of trusting the percentage. */
function rateText(att, t) {
  if (!att || att.pct === null || att.pct === undefined) return t('msg.notAvailable');
  const hit = (att.present || 0) + (att.late || 0);
  return `${att.pct}% · ${hit} ${t('msg.ofRecords')} ${att.recorded}`;
}

function pickFont(list) {
  return list.find((f) => f && existsSync(f)) || null;
}

function loadPdfKit() {
  try {
    // eslint-disable-next-line global-require, import/no-extraneous-dependencies
    return require('pdfkit');
  } catch {
    const e = new Error('pdfkit is not installed');
    e.code = 'pdf_dependency_missing';
    throw e;
  }
}

const INK = '#14213a';
const MUTED = '#6b7897';
const NAVY = '#0f2540';
const LINE = '#c9d3e6';
const HEAD_FILL = '#e8edf7';

class Layout {
  constructor(doc, t) {
    this.doc = doc;
    this.t = t;
    this.y = 0;
    this.pageWidth = doc.page.width;
    this.left = 36;
    this.right = doc.page.width - 36;
  }

  space(n) { this.y += n; }

  ensure(h) {
    if (this.y + h > this.doc.page.height - 50) {
      this.doc.addPage();
      this.y = 40;
      this.doc.fontSize(8).fillColor(MUTED)
        .text(this.t('label.generated'), this.left, 22, { lineBreak: false });
      this.footerTitle && ltr(this.doc, this.footerTitle, this.left, 22, 8, { color: MUTED });
    }
  }

  head(academyName, title, subtitle, periodText) {
    const d = this.doc;
    d.rect(this.left, 30, this.right - this.left, 3).fill(NAVY);
    d.rect(this.left, 30, 70, 3).fill('#f2711c');
    this.y = 42;
    d.font('arabic').fontSize(16).fillColor(NAVY);
    rtl(d, title, this.right, this.y, 16, { color: NAVY });
    this.y += 22;
    if (subtitle) {
      rtl(d, subtitle, this.right, this.y, 11, { color: MUTED });
      this.y += 16;
    }
    if (academyName) {
      rtl(d, academyName, this.right, this.y, 10, { color: MUTED });
      this.y += 14;
    }
    ltr(d, periodText, this.left, this.y - 30, 9, { color: MUTED });
    if (this.generatedText) ltr(d, this.generatedText, this.left, this.y - 19, 8, { color: MUTED });
    this.y += 6;
  }

  metrics(items) {
    const d = this.doc;
    const w = (this.right - this.left) / items.length;
    items.forEach(([label, value], i) => {
      const x = this.right - (i + 1) * w;
      d.rect(x + 2, this.y, w - 4, 38).fillAndStroke('#f6f8fc', LINE);
      rtl(d, label, x + w - 8, this.y + 5, 8, { color: MUTED });
      // 11pt, not 12: an Arabic descender at 12pt touched the box floor
      rtl(d, value, x + w - 8, this.y + 18, 11, { color: NAVY });
    });
    this.y += 46;
  }

  /** One line that says how the attendance percentage is built. */
  basis() {
    const line = this.t('msg.rateBasis');
    this.ensure(14);
    rtl(this.doc, line, this.right, this.y, 7.5, { color: MUTED });
    this.y += 14;
  }

  section(title) {
    this.ensure(30);
    this.doc.rect(this.right - 3, this.y + 2, 3, 11).fill('#f2711c');
    rtl(this.doc, title, this.right - 8, this.y, 11, { color: NAVY });
    this.y += 22;
  }

  table(cols, rows, { empty = null, totals = null } = {}) {
    const d = this.doc;
    const total = cols.reduce((s, c) => s + c.width, 0);
    const scale = (this.right - this.left) / total;
    const widths = cols.map((c) => c.width * scale);

    const drawHead = () => {
      this.ensure(24);
      let x = this.right;
      d.rect(this.left, this.y - 2, this.right - this.left, 16).fill(HEAD_FILL);
      cols.forEach((c, i) => {
        x -= widths[i];
        rtl(d, c.label, x + widths[i] - 3, this.y, 7.5, { color: NAVY });
      });
      this.y += 17;
    };

    drawHead();
    if (!rows.length && empty) {
      this.ensure(18);
      rtl(d, empty, this.right - 4, this.y + 2, 9, { color: MUTED });
      this.y += 18;
      return;
    }

    rows.forEach((row, idx) => {
      this.ensure(16);
      if (this.y === 40) drawHead();
      let x = this.right;
      if (idx % 2 === 1) d.rect(this.left, this.y - 2, this.right - this.left, 14).fill('#fafbfe');
      cols.forEach((c, i) => {
        x -= widths[i];
        const value = fmt(row[c.key], this.t);
        if (c.align === 'center') {
          ctr(d, value, x, widths[i], this.y, 7.5, { color: INK });
        } else {
          rtl(d, value, x + widths[i] - 3, this.y, 7.5, { color: row[c.key] === null ? MUTED : INK });
        }
      });
      this.y += 14;
    });

    if (totals) {
      this.ensure(18);
      const merge = totals.merge || 0;
      d.rect(this.left, this.y - 2, this.right - this.left, 15).fill('#eef2f9');
      let tx = this.right;
      if (merge) {
        rtl(d, totals.label, this.right - 4, this.y, 7.5, { color: NAVY });
        tx -= widths.slice(0, merge).reduce((a, b) => a + b, 0);
      }
      cols.slice(merge).forEach((c, k) => {
        const idx2 = k + merge;
        tx -= widths[idx2];
        const v = totals.row ? totals.row[c.key] : undefined;
        if (v !== undefined && v !== null) {
          ctr(d, fmt(v, this.t), tx, widths[idx2], this.y, 7.5, { color: NAVY });
        }
      });
      this.y += 17;
    }
    this.y += 6;
  }

  notes(lines) {
    if (!lines.length) return;
    this.ensure(24);
    this.section(this.t('msg.missingData'));
    lines.forEach((l) => {
      this.ensure(12);
      rtl(this.doc, '• ' + l, this.right - 2, this.y, 8, { color: MUTED });
      this.y += 11;
    });
  }
}

function periodLine(periods) {
  if (!periods || !periods.length) return null;
  return periods.map((p) => `${p.label || 'Q' + p.period} ${p.our_score}-${p.their_score}`).join(' · ');
}

function playerDoc(L, report) {
  const t = L.t;
  const p = report.subject;
  L.head(report.academy ? report.academy.name : '', t('label.playerReport'), `${p.name} — ${p.team_name || ''}`, periodTextOf(report, t));

  const measurements = [];
  if (p.height_cm != null) measurements.push(`${t('label.heightCm')} ${fmt(p.height_cm, t)} ${t('unit.cm')}`);
  if (p.weight_kg != null) measurements.push(`${t('label.weightKg')} ${fmt(p.weight_kg, t)} ${t('unit.kg')}`);
  const standard = report.height_standard;
  if (standard?.delta_cm != null) {
    const delta = Number(standard.delta_cm);
    // A signed number reverses inside a right-to-left run (it printed "9-" for -9),
    // so the sign is said in words, the same wording the player row uses.
    const word = delta > 0 ? t('msg.heightAbove') : delta < 0 ? t('msg.heightBelow') : t('msg.heightEqual');
    measurements.push(`${t('label.heightStandard')} ${fmt(standard.min_height_cm, t)} ${t('unit.cm')}`,
      delta === 0 ? word : `${word} ${fmt(Math.abs(delta), t)} ${t('unit.cm')}`);
  }
  if (measurements.length) {
    rtl(L.doc, measurements.join('  ·  '), L.right, L.y, 10, { color: NAVY });
    L.space(16);
  }
  if (standard?.delta_cm != null) {
    rtl(L.doc, t('msg.heightPlanningOnly'), L.right, L.y, 8, { color: MUTED });
    L.space(14);
  }

  L.metrics([
    [t('col.gamesPlayed'), fmt(report.averages.played, t)],
    [t('col.ptsAvg'), fmt(report.averages.pts, t)],
    [t('col.rebAvg'), fmt(report.averages.reb, t)],
    [t('col.fgPct'), fmt(report.totals ? report.totals.fg_pct : null, t)],
    [t('col.starts'), fmt(report.starts, t)],
    [t('label.attendanceRate'), fmt(report.attendance.pct, t)],
  ]);

  L.basis();
  L.section(t('label.games'));
  const gameCols = [
    { key: 'date', label: t('col.date'), width: 58 },
    { key: 'opponent', label: t('col.opponent'), width: 92 },
    { key: 'result', label: t('col.result'), width: 40, align: 'center' },
    { key: 'minutes', label: 'MIN', width: 30, align: 'center' },
    { key: 'pts', label: 'PTS', width: 30, align: 'center' },
    { key: 'reb', label: 'REB', width: 30, align: 'center' },
    { key: 'fgm', label: 'FGM', width: 28, align: 'center' },
    { key: 'fga', label: 'FGA', width: 28, align: 'center' },
    { key: 'fg_pct', label: 'FG%', width: 34, align: 'center' },
    { key: 'three_pm', label: '3PM', width: 30, align: 'center' },
    { key: 'ftm', label: 'FTM', width: 30, align: 'center' },
    { key: 'assists', label: 'AST', width: 28, align: 'center' },
    { key: 'steals', label: 'STL', width: 26, align: 'center' },
    { key: 'blocks', label: 'BLK', width: 26, align: 'center' },
    { key: 'turnovers', label: 'TO', width: 24, align: 'center' },
    { key: 'fouls', label: 'PF', width: 24, align: 'center' },
  ];
  L.table(gameCols, report.games.map((g) => ({
    date: String(g.date).slice(0, 10),
    opponent: g.opponent,
    // a stored code is not a label: a coach reads the Arabic word, not W
    result: g.result ? t('result.' + g.result) : t('status.' + g.status),
    ...g.stats,
    pts: g.pts,
    reb: g.reb,
    fg_pct: g.fg_pct,
  })), {
    empty: t('msg.noLine'),
    totals: report.totals ? { label: t('msg.totalRow'), merge: 3, row: report.totals } : null,
  });

  L.section(t('label.attendanceRate'));
  L.table([
    { key: 'present', label: t('col.present'), width: 60, align: 'center' },
    { key: 'absent', label: t('col.absent'), width: 60, align: 'center' },
    { key: 'late', label: t('col.late'), width: 60, align: 'center' },
    { key: 'excused', label: t('col.excused'), width: 60, align: 'center' },
    { key: 'not_recorded', label: t('col.notRecorded'), width: 70, align: 'center' },
    { key: 'pct', label: t('col.rate'), width: 150, align: 'center' },
  ], [{
    present: report.attendance.present, absent: report.attendance.absent, late: report.attendance.late,
    excused: report.attendance.excused, not_recorded: report.attendance.not_recorded,
    pct: rateText(report.attendance, t),
  }]);

  L.section(t('label.evaluations'));
  const criteria = Object.keys(report.evaluation_summary.averages);
  L.table([
    { key: 'criterion', label: t('col.criterion'), width: 160 },
    { key: 'latest', label: t('label.latest'), width: 80, align: 'center' },
    { key: 'avg', label: t('label.average'), width: 80, align: 'center' },
  ], criteria.map((c) => ({
    criterion: t('crit.' + c),
    latest: report.evaluation_summary.latest ? report.evaluation_summary.latest[c] : null,
    avg: report.evaluation_summary.averages[c],
  })));

  const notes = [];
  if (!report.games.length) notes.push(t('msg.noLine'));
  if (report.missing.games_without_line) notes.push(t('msg.missingGames', { n: report.missing.games_without_line }));
  if (report.evaluation_summary.criteria_without_scores.length) {
    notes.push(`${t('label.evaluations')}: ${report.evaluation_summary.criteria_without_scores.map((c) => t('crit.' + c)).join('، ')} — ${t('msg.notAvailable')}`);
  }
  L.notes(notes);
}

function teamDoc(L, report) {
  const t = L.t;
  L.head(report.academy ? report.academy.name : '', t('label.teamReport'), report.subject.name, periodTextOf(report, t));

  L.metrics([
    [t('col.gamesPlayed'), fmt(report.matches.played, t)],
    [t('label.wins'), fmt(report.matches.wins, t)],
    [t('label.draws'), fmt(report.matches.draws, t)],
    [t('label.losses'), fmt(report.matches.losses, t)],
    [t('label.pointsFor'), fmt(report.matches.points_for, t)],
    [t('label.pointsAgainst'), fmt(report.matches.points_against, t)],
  ]);

  L.basis();
  L.section(t('label.games'));
  L.table([
    { key: 'date', label: t('col.date'), width: 58 },
    { key: 'opponent', label: t('col.opponent'), width: 110 },
    { key: 'score', label: t('col.score'), width: 54, align: 'center' },
    { key: 'quarters', label: t('col.periods'), width: 190 },
    { key: 'result', label: t('label.status'), width: 44, align: 'center' },
  ], report.games.map((g) => ({
    date: String(g.date).slice(0, 10),
    opponent: g.opponent,
    score: `${g.our_score}-${g.their_score}`,
    quarters: periodLine(g.periods) || t('msg.notAvailable'),
    // a stored code is not a label: a coach reads the Arabic word, not W
    result: g.result ? t('result.' + g.result) : t('status.' + g.status),
  })));

  L.section(t('label.player'));
  L.table([
    { key: 'name', label: t('col.name'), width: 120 },
    { key: 'jersey', label: t('col.jersey'), width: 30, align: 'center' },
    { key: 'games_played', label: t('col.gamesPlayed'), width: 42, align: 'center' },
    { key: 'starts', label: t('col.starts'), width: 34, align: 'center' },
    { key: 'pts_avg', label: 'PTS', width: 36, align: 'center' },
    { key: 'reb_avg', label: 'REB', width: 36, align: 'center' },
    { key: 'ast_avg', label: 'AST', width: 36, align: 'center' },
    { key: 'fg_pct', label: 'FG%', width: 40, align: 'center' },
    { key: 'attendance_pct', label: t('col.attendance'), width: 52, align: 'center' },
  ], report.players);

  L.section(t('label.attendanceRate'));
  L.table([
    { key: 'sessions', label: t('label.sessions'), width: 60, align: 'center' },
    { key: 'recorded', label: t('col.recorded'), width: 80, align: 'center' },
    { key: 'present', label: t('col.present'), width: 55, align: 'center' },
    { key: 'absent', label: t('col.absent'), width: 55, align: 'center' },
    { key: 'late', label: t('col.late'), width: 55, align: 'center' },
    { key: 'excused', label: t('col.excused'), width: 55, align: 'center' },
    { key: 'pct', label: t('col.rate'), width: 150, align: 'center' },
  ], [{
    sessions: report.attendance.sessions, recorded: report.attendance.recorded,
    present: report.attendance.present, absent: report.attendance.absent,
    late: report.attendance.late, excused: report.attendance.excused,
    pct: rateText(report.attendance, t),
  }]);

  const notes = [];
  if (report.missing.players_without_lines.length) notes.push(t('msg.playersWithoutLines', { names: report.missing.players_without_lines.join('، ') }));
  if (report.missing.matches_without_box_score) notes.push(t('msg.missingGames', { n: report.missing.matches_without_box_score }));
  if (report.missing.sessions_without_attendance) notes.push(t('msg.missingSessions', { n: report.missing.sessions_without_attendance }));
  L.notes(notes);
}

function attendanceDoc(L, report) {
  const t = L.t;
  L.head(report.academy ? report.academy.name : '', t('label.attendanceReport'), report.team ? report.team.name : '', periodTextOf(report, t));

  L.metrics([
    [t('label.sessions'), fmt(report.totals.sessions, t)],
    [t('col.present'), fmt(report.totals.present, t)],
    [t('col.absent'), fmt(report.totals.absent, t)],
    [t('col.late'), fmt(report.totals.late, t)],
    [t('col.excused'), fmt(report.totals.excused, t)],
    [t('label.attendanceRate'), fmt(report.totals.pct, t)],
  ]);

  L.basis();
  L.section(t('label.sessions'));
  L.table([
    { key: 'date', label: t('col.date'), width: 60 },
    { key: 'title', label: t('col.session'), width: 160 },
    { key: 'present', label: t('col.present'), width: 50, align: 'center' },
    { key: 'absent', label: t('col.absent'), width: 50, align: 'center' },
    { key: 'late', label: t('col.late'), width: 50, align: 'center' },
    { key: 'excused', label: t('col.excused'), width: 50, align: 'center' },
    { key: 'recorded', label: t('col.recorded'), width: 80, align: 'center' },
    { key: 'pct', label: t('col.rate'), width: 120, align: 'center' },
  ], report.sessions.map((s) => ({ ...s, date: String(s.date).slice(0, 10), pct: rateText(s, t) })));

  L.section(t('label.player'));
  L.table([
    { key: 'name', label: t('col.name'), width: 150 },
    { key: 'jersey', label: t('col.jersey'), width: 34, align: 'center' },
    { key: 'present', label: t('col.present'), width: 52, align: 'center' },
    { key: 'absent', label: t('col.absent'), width: 52, align: 'center' },
    { key: 'late', label: t('col.late'), width: 52, align: 'center' },
    { key: 'excused', label: t('col.excused'), width: 52, align: 'center' },
    { key: 'recorded', label: t('col.recorded'), width: 80, align: 'center' },
    { key: 'pct', label: t('col.rate'), width: 120, align: 'center' },
  ], report.players.map((p) => ({ ...p, pct: rateText(p, t) })));

  const notes = [];
  if (report.missing.sessions_without_records) notes.push(t('msg.missingSessions', { n: report.missing.sessions_without_records }));
  L.notes(notes);
}

function stampOf(report, t) {
  const d = report.generated_at ? new Date(report.generated_at) : new Date();
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${t('label.generated')}: ${iso}`;
}

function periodTextOf(report, t) {
  if (!report.period || (!report.period.from && !report.period.to)) return `${t('label.period')}: ${t('label.noData')}`;
  return `${t('label.period')}: ${report.period.from || '—'} → ${report.period.to || '—'}`;
}

/** Render one report to a PDF buffer. Throws code pdf_dependency_missing when
 *  pdfkit is absent, so the caller can answer 501 instead of failing. */
export async function renderReportPdf(report, { lang = 'ar', academyName = '' } = {}) {
  const PDFDocument = loadPdfKit();
  const arabicFont = pickFont(ARABIC_FONTS);
  const latinFont = pickFont(LATIN_FONTS);
  if (!arabicFont || !latinFont) {
    const e = new Error('no font found for the PDF');
    e.code = 'pdf_dependency_missing';
    throw e;
  }

  const { makeT } = await import('../core/i18n.mjs');
  const t = makeT(lang);
  const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true, info: { Title: `${report.report} report`, Producer: 'HOOPMOVA' } });
  doc.registerFont('arabic', arabicFont);
  doc.registerFont('latin', latinFont);
  doc.font('arabic');

  const chunks = [];
  const done = new Promise((resolve) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  const L = new Layout(doc, t);
  L.footerTitle = academyName || '';
  L.generatedText = stampOf(report, L.t);
  if (report.report === 'player') playerDoc(L, report);
  else if (report.report === 'team') teamDoc(L, report);
  else attendanceDoc(L, report);

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    doc.font('latin').fontSize(8).fillColor(MUTED)
      .text(`${i + 1} / ${range.count}`, L.left, doc.page.height - 30, { lineBreak: false });
    doc.fontSize(8).fillColor(MUTED)
      .text('HOOPMOVA', L.right - 60, doc.page.height - 30, { lineBreak: false });
  }

  doc.end();
  return done;
}

/**
 * A practice plan as one printable page: what the session is for, then every drill in the order it
 * runs, with its part, skill and dose, then the total time against the session length.
 *
 * `plan` is the shape the route builds:
 *   { academy, team, date, start_at, end_at, duration, objectives, notes, drills:[{...}] }
 */
/**
 * The half court and the coach's strokes, drawn as vectors on the page. The geometry is the same
 * one the screen uses (courtShapes), scaled to the width the layout gives it, so the printed plan
 * is the drawing the coach made, not a picture of it.
 */
function drawBoard(doc, strokes, x, y, width) {
  const scale = width / BOARD.width;
  const height = BOARD.height * scale;
  const trace = (points) => {
    doc.moveTo(x + points[0] * scale, y + points[1] * scale);
    for (let i = 2; i + 1 < points.length; i += 2) doc.lineTo(x + points[i] * scale, y + points[i + 1] * scale);
  };
  doc.save();
  doc.lineWidth(0.5).strokeColor('#b9a48a');
  for (const shape of courtShapes()) {
    trace(shape.points);
    if (shape.closed) doc.closePath();
    if (shape.dashed) doc.dash(2, { space: 2 });
    doc.stroke();
    if (shape.dashed) doc.undash();
  }
  doc.lineWidth(1.1).strokeColor('#06182d');
  for (const stroke of strokes) {
    if (stroke.length < 4) continue;
    trace(stroke);
    doc.stroke();
  }
  doc.restore();
  return height;
}

export async function renderPracticePdf(plan, { lang = 'ar', academyName = '' } = {}) {
  const PDFDocument = loadPdfKit();
  const arabicFont = pickFont(ARABIC_FONTS);
  const latinFont = pickFont(LATIN_FONTS);
  if (!arabicFont || !latinFont) {
    const e = new Error('no font found for the PDF');
    e.code = 'pdf_dependency_missing';
    throw e;
  }
  const { makeT } = await import('../core/i18n.mjs');
  const t = makeT(lang);
  const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true, info: { Title: 'practice plan', Producer: 'HOOPMOVA' } });
  doc.registerFont('arabic', arabicFont);
  doc.registerFont('latin', latinFont);
  doc.font('arabic');

  const chunks = [];
  const done = new Promise((resolve) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  const L = new Layout(doc, t);
  const ar = lang !== 'en';
  const right = doc.page.width - 36;

  L.head(academyName || (plan.academy ? plan.academy.name : ''), ar ? 'خطة التدريب' : 'Practice plan',
    `${plan.team ? plan.team.name : ''} — ${plan.date}`, `${plan.start_at || ''} - ${plan.end_at || ''}`);
  if (plan.objectives) {
    L.section(ar ? 'أهداف الوحدة' : 'Objectives');
    rtl(doc, plan.objectives, right, L.y, 10, { color: NAVY });
    L.space(14);
  }

  L.section(ar ? 'التمارين' : 'Drills');
  const total = plan.drills.reduce((sum, d) => sum + (Number(d.minutes) || 0), 0);
  plan.drills.forEach((drill, index) => {
    L.ensure(34);
    // a drill the coach did not name prints under its part ("warm-up"), never as a dash
    const drillTitle = String(drill.name || '').trim() || drill.category_label || '—';
    rtl(doc, `${index + 1}. ${drillTitle}`, right, L.y, 11, { color: NAVY });
    L.y += 14;
    const bits = [];
    if (drill.category_label) bits.push(drill.category_label);
    if (drill.skill_label) bits.push(drill.skill_label);
    bits.push(`${drill.minutes || 0} ${ar ? 'دقيقة' : 'min'}`);
    if (drill.sets) bits.push(`${ar ? 'مجموعات' : 'sets'} ${drill.sets}`);
    if (drill.reps) bits.push(`${ar ? 'تكرارات' : 'reps'} ${drill.reps}`);
    if (drill.rest_seconds != null) bits.push(`${ar ? 'راحة' : 'rest'} ${drill.rest_seconds}${ar ? 'ث' : 's'}`);
    if (drill.intensity_label) bits.push(drill.intensity_label);
    // a rating nobody gave prints as nothing, never as 0/5
    if (drill.rating) bits.push(`${ar ? 'التقييم' : 'rating'} ${drill.rating}/5`);
    rtl(doc, bits.join('  ·  '), right, L.y, 8.5, { color: MUTED });
    L.y += 11;
    if (drill.coach_note) {
      L.ensure(12);
      rtl(doc, drill.coach_note, right - 6, L.y, 8, { color: MUTED });
      L.y += 10;
    }
    const strokes = normalizeDrawing(drill.drawing);
    if (strokes.length) {
      const boardWidth = 168;
      const boardHeight = boardWidth * (BOARD.height / BOARD.width);
      L.ensure(boardHeight + 10);
      const boardX = ar ? right - boardWidth : L.left;
      drawBoard(doc, strokes, boardX, L.y, boardWidth);
      L.y += boardHeight + 10;
    }
    L.y += 6;
  });

  L.space(10);
  L.section(ar ? 'الزمن' : 'Time');
  const line = ar
    ? `إجمالي التمارين ${total} دقيقة من ${plan.duration} دقيقة للحصة`
    : `Drills total ${total} of ${plan.duration} minutes`;
  rtl(doc, line, right, L.y, 10, { color: total > plan.duration ? '#a11' : NAVY });
  L.y += 14;
  if (plan.notes) {
    L.section(ar ? 'ملاحظات المدرب' : 'Coach notes');
    rtl(doc, plan.notes, right, L.y, 9, { color: MUTED });
  }

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    doc.font('latin').fontSize(8).fillColor(MUTED)
      .text(`${i + 1} / ${range.count}`, L.left, doc.page.height - 30, { lineBreak: false });
    doc.fontSize(8).fillColor(MUTED)
      .text('HOOPMOVA', L.right - 60, doc.page.height - 30, { lineBreak: false });
  }

  doc.end();
  return done;
}
