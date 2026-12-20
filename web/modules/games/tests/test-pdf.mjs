// PDF test: build the Arabic report document, print it with the browser's own
// layout engine (the same path the "PDF" button uses), then inspect the file
// that was actually produced: text order, Arabic shaping, the numbers, and a
// rendered page image a human can look at.
//
// Requires: the live test has written /tmp/games-reports/*.json, Google Chrome,
// pdftotext and pdftoppm.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { makeT } from '../core/i18n.mjs';
import { renderReportHtml } from '../core/report-html.mjs';
import { buildPlayerReport, buildTeamReport, buildAttendanceReport } from '../core/reports.mjs';
import { rec, summary } from './lib.mjs';

const IN = '/tmp/games-reports';
const OUT = '/tmp/games-pdf';
mkdirSync(OUT, { recursive: true });

const t = makeT('ar');
const CHROME = process.env.CHROME || 'google-chrome';

function printToPdf(htmlPath, pdfPath) {
  execFileSync(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-pdf-header-footer', `--print-to-pdf=${pdfPath}`, 'file://' + htmlPath,
  ], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 });
}

function pdfText(pdfPath) {
  return execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' });
}

function pageCount(pdfPath) {
  const raw = execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' });
  return raw.split('\f').filter((p) => p.trim().length).length;
}

function renderPage(pdfPath, n, prefix) {
  execFileSync('pdftoppm', ['-r', '110', '-f', String(n), '-l', String(n), '-png', pdfPath, prefix], { encoding: 'utf8' });
  const dir = prefix.slice(0, prefix.lastIndexOf('/'));
  const base = prefix.slice(prefix.lastIndexOf('/') + 1);
  return readdirSync(dir).filter((f) => f.startsWith(base) && f.endsWith('.png')).map((f) => dir + '/' + f)[0] || null;
}

/** pdftotext splits the Arabic lam-alef ligature into alef + lam, so "اللاعب"
 *  comes out as "الالعب". Comparing with the lam removed on both sides keeps
 *  the check honest about the words while ignoring that extraction artefact. */
function squash(s) {
  return String(s)
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\u0644/g, '')
    .replace(/\s+/g, '');
}


/** A deterministic fake fixture, used when the live test has not written one
 *  (or wrote one in an older shape). The rendering must be provable without a
 *  database: the PDF path only needs a report object. */
function synthetic(kind) {
  const team = { id: 't1', name: 'Games U14', age_group: '2012' };
  const players = [
    { id: 'p1', team_id: 't1', name: 'أحمد سيد', jersey: 7, position: 'PG', active: true },
    { id: 'p2', team_id: 't1', name: 'كريم فتحي', jersey: 9, position: 'C', active: true },
    { id: 'p4', team_id: 't1', name: 'يوسف عمر', jersey: 11, position: 'SG', active: true },
  ];
  const games = [
    { id: 'g1', team_id: 't1', date: '2026-12-10', opponent: 'الزمالك', our_score: 27, their_score: 24, status: 'final' },
    { id: 'g2', team_id: 't1', date: '2026-12-17', opponent: 'الأهلي', our_score: 28, their_score: 30, status: 'final' },
    { id: 'g3', team_id: 't1', date: '2026-12-20', opponent: 'سبورتنج', our_score: 0, their_score: 0, status: 'scheduled' },
  ];
  const lines = [
    { game_id: 'g1', player_id: 'p1', minutes: 28, fgm: 5, fga: 11, three_pm: 2, three_pa: 5, ftm: 3, fta: 4, off_reb: 1, def_reb: 4, assists: 3, steals: 2, blocks: 0, turnovers: 2, fouls: 1 },
    { game_id: 'g1', player_id: 'p2', minutes: 30, fgm: 6, fga: 8, three_pm: 0, three_pa: 0, ftm: 0, fta: 0, off_reb: 4, def_reb: 6, assists: 1, steals: 0, blocks: 3, turnovers: 1, fouls: 3 },
    { game_id: 'g2', player_id: 'p1', minutes: 32, fgm: 6, fga: 14, three_pm: 3, three_pa: 7, ftm: 4, fta: 5, off_reb: 2, def_reb: 3, assists: 2, steals: 1, blocks: 0, turnovers: 4, fouls: 2 },
    { game_id: 'g2', player_id: 'p2', minutes: 25, fgm: 4, fga: 7, three_pm: 0, three_pa: 1, ftm: 1, fta: 2, off_reb: 3, def_reb: 4, assists: 0, steals: 1, blocks: 1, turnovers: 1, fouls: 4 },
  ];
  const sessions = [
    { id: 's1', team_id: 't1', date: '2026-12-05', title: 'حصة الأحد', kind: 'training' },
    { id: 's2', team_id: 't1', date: '2026-12-12', title: 'حصة الجمعة', kind: 'training' },
    { id: 's3', team_id: 't1', date: '2026-12-19', title: 'حصة بدون تسجيل', kind: 'training' },
  ];
  const attendance = [
    { session_id: 's1', player_id: 'p1', status: 'present', session_date: '2026-12-05' },
    { session_id: 's1', player_id: 'p2', status: 'absent', session_date: '2026-12-05' },
    { session_id: 's1', player_id: 'p4', status: 'present', session_date: '2026-12-05' },
    { session_id: 's2', player_id: 'p1', status: 'late', session_date: '2026-12-12' },
    { session_id: 's2', player_id: 'p2', status: 'present', session_date: '2026-12-12' },
  ];
  const evaluations = [
    { player_id: 'p1', date: '2026-12-01', shooting: 4, dribbling: 3, passing: 4, defense: 3, rebounding: 2, fitness: 4, decision_making: 3, discipline: 5, behaviour: null, note: '' },
    { player_id: 'p1', date: '2026-12-15', shooting: 5, dribbling: 4, passing: null, defense: 3, rebounding: 2, fitness: 4, decision_making: 3, discipline: 5, behaviour: null, note: '' },
  ];
  const generatedAt = '2026-12-20T14:00:00.000Z';
  if (kind === 'player') return buildPlayerReport({ player: players[0], team, games, lines, attendance, evaluations, sessions, generatedAt });
  if (kind === 'player-no-lines') return buildPlayerReport({ player: players[2], team, games, lines, attendance, evaluations: [], sessions, generatedAt });
  if (kind === 'team') return buildTeamReport({ team, players, games, lines, attendance, sessions, evaluations, generatedAt });
  return buildAttendanceReport({ team, players, sessions, attendance, generatedAt });
}

const CASES = [
  { file: 'player-P1.json', name: 'player', must: ['تقرير اللاعب', 'أحمد سيد', 'نسبة التصويب', '34', '44', '17'] },
  { file: 'team-T1.json', name: 'team', must: ['تقرير الفريق', 'Games U14', 'الزمالك', 'الأهلي', 'غير متاح', 'يوسف عمر'] },
  { file: 'attendance-T1.json', name: 'attendance', must: ['تقرير الحضور', 'حصة الأحد', 'حاضر', '80'] },
  { file: 'player-P4.json', name: 'player-no-lines', must: ['لم يلعب', 'غير متاح'] },
];

const made = [];
for (const c of CASES) {
  const path = `${IN}/${c.file}`;
  let report = null;
  if (existsSync(path)) {
    const candidate = JSON.parse(readFileSync(path, 'utf8'));
    // only use a live fixture that is already in the published shape
    if (candidate && candidate.subject && Array.isArray(candidate.games)) report = candidate;
  }
  if (!report) report = synthetic(c.name);
  const academyName = (report.academy && report.academy.name) || 'أكاديمية تجريبية';
  const html = renderReportHtml(report, { lang: 'ar', academyName, t });
  const htmlPath = `${OUT}/${c.name}.html`;
  const pdfPath = `${OUT}/${c.name}.pdf`;
  writeFileSync(htmlPath, html);
  printToPdf(htmlPath, pdfPath);
  made.push({ ...c, pdfPath, htmlPath });
}

for (const m of made) {
  const size = statSync(m.pdfPath).size;
  rec(`pdf ${m.name}: a real PDF file was produced (${Math.round(size / 1024)} KB)`, size > 4000, size);
  const text = pdfText(m.pdfPath);
  const pages = pageCount(m.pdfPath);
  rec(`pdf ${m.name}: has pages`, pages >= 1, pages);

  const flat = squash(text);
  const missing = m.must.filter((want) => !flat.includes(squash(want)));
  rec(`pdf ${m.name}: the expected Arabic labels and numbers are in the file`, missing.length === 0, missing);

  // every Arabic character must come out of the PDF; if the font failed, the
  // text layer loses the letters and only boxes remain
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  rec(`pdf ${m.name}: Arabic text survived the print (${arabic} Arabic letters)`, arabic > 40, arabic);

  // no tofu / replacement characters anywhere in the text layer
  rec(`pdf ${m.name}: no missing glyph markers`, !/[\uFFFD\u25A1]/.test(text), (text.match(/[\uFFFD\u25A1]/g) || []).length);

  const png = renderPage(m.pdfPath, 1, `${OUT}/${m.name}-p1`);
  rec(`pdf ${m.name}: page 1 rendered to PNG for inspection`, Boolean(png), png);
}

// The player report must keep zero and missing apart in the printed document:
// his real zeros (blocks 0) are printed as 0, and the criteria nobody scored
// say "not available".
const p1 = made.find((m) => m.name === 'player');
if (p1) {
  const text = pdfText(p1.pdfPath);
  const tokens = text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').split(/\s+/);
  rec('pdf player: a recorded zero prints as 0', tokens.includes('0'), tokens.filter((x) => x === '0').length);
  rec('pdf player: a made/attempted fraction keeps its order (6 / 14, not 14 / 6)', text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').includes('6 / 14'), 'search 6 / 14');
  rec('pdf player: the totals fraction keeps its order (11 / 25)', text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').includes('11 / 25'));
  rec('pdf player: an unscored criterion prints "غير متاح"', text.includes('غير متاح'));
}

const ok = summary();
console.log('\nPDF files for inspection:\n' + made.map((m) => '  ' + m.pdfPath + '\n  ' + m.htmlPath).join('\n'));
process.exit(ok.ok ? 0 : 1);
