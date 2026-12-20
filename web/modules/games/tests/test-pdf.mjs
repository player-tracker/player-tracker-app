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

const CASES = [
  { file: 'player-P1.json', name: 'player', must: ['تقرير اللاعب', 'أحمد سيد', 'نسبة التصويب', '34', '44', '17'] },
  { file: 'team-T1.json', name: 'team', must: ['تقرير الفريق', 'Games U14', 'الزمالك', 'الأهلي', 'غير متاح', 'يوسف عمر'] },
  { file: 'attendance-T1.json', name: 'attendance', must: ['تقرير الحضور', 'حصة الأحد', 'حاضر', '80'] },
  { file: 'player-P4.json', name: 'player-no-lines', must: ['لم يلعب', 'غير متاح'] },
];

const made = [];
for (const c of CASES) {
  const path = `${IN}/${c.file}`;
  if (!existsSync(path)) {
    rec(`pdf: fixture ${c.file} exists (run the live test first)`, false);
    continue;
  }
  const report = JSON.parse(readFileSync(path, 'utf8'));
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
