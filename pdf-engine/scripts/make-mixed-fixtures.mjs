// Step 4 fixtures: MIXED PDFs (real text pages + scanned pages + text pages with a picture that contains text) and layout-heavy
// pages (unruled two-column tables, merged headers, shaded headers, note boxes, false-positive alignment, continued tables).
// The ground truth is the text this script writes into the HTML / draws into the images. Dev-time only (needs Edge or Chrome and the
// Windows fonts Arial + Nirmala UI; the generated PDFs and truth.json are checked in).
//   node scripts/make-mixed-fixtures.mjs
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'fixtures', 'step4');
const SRC = path.join(OUT, 'html');
fs.mkdirSync(SRC, { recursive: true });
const BROWSER = [process.env.PDF_FIXTURE_BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => p && fs.existsSync(p));
if (!BROWSER) throw new Error('No Edge/Chrome found; set PDF_FIXTURE_BROWSER');
for (const [f, n] of [['C:/Windows/Fonts/Nirmala.ttf', 'MxIndic'], ['C:/Windows/Fonts/arial.ttf', 'MxLatin']]) GlobalFonts.registerFromPath(f, n);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A picture containing text lines (what a scanned page or a text-bearing figure looks like). Returns a PNG data URI. */
function textImage(lines, { w = 1400, h = 1980, font = 'MxLatin', size = 40, bg = '#fff', top = 120, left = 100, gap = 1.6, bold = false } = {}) {
  const c = createCanvas(w, h), x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = '#000';
  let y = top;
  for (const l of lines) {
    const s = l.size ?? size;
    x.font = `${l.bold ?? bold ? 'bold ' : ''}${s}px ${l.font ?? font}`;
    x.fillText(l.text, left, y); y += s * gap;
  }
  return 'data:image/png;base64,' + c.toBuffer('image/png').toString('base64');
}
const page = (inner) => `<section class="pg">${inner}</section>`;
const scanned = (lines, o) => page(`<img class="full" src="${textImage(lines, o)}">`);

const CSS = `
@page { size: A4; margin: 0; }
html, body { margin: 0; padding: 0; }
body { font-family: Arial, 'Nirmala UI', sans-serif; font-size: 11pt; line-height: 1.45; color: #000; }
.pg { box-sizing: border-box; width: 210mm; height: 297mm; padding: 20mm; position: relative; break-after: page; overflow: hidden; }
.pg:last-child { break-after: auto; }
img.full { position: absolute; left: 0; top: 0; width: 210mm; height: 297mm; }
h1 { font-size: 22pt; margin: 0 0 10pt; } h2 { font-size: 15pt; margin: 12pt 0 6pt; } p { margin: 0 0 8pt; } ul { margin: 0 0 8pt; }
table { border-collapse: collapse; margin: 6pt 0 10pt; } td, th { padding: 4pt 8pt; text-align: left; vertical-align: top; }
table.ruled td, table.ruled th { border: 1px solid #000; } table.plain td, table.plain th { border: 0; }
th.shade { background: #d9d9d9; } td.shade { background: #eeeeee; }
.note { border: 1.2px solid #000; padding: 6pt 10pt; margin: 8pt 0; } .figimg { display: block; margin: 8pt 0; }
.cols { column-count: 2; column-gap: 12mm; }
`;

const truth = {};
// Edge's new headless mode can return before the file is written: wait until it exists and stops growing
function printPdf(htmlFile, pdf) {
  fs.rmSync(pdf, { force: true });
  execFileSync(BROWSER, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, 'file:///' + htmlFile.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 120000 });
  let last = -1;
  for (let i = 0; i < 120; i++) {
    const n = fs.existsSync(pdf) ? fs.statSync(pdf).size : 0;
    if (n > 0 && n === last) return;
    last = n; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  }
  throw new Error('PDF not written: ' + pdf);
}
function build(name, pages, expect) {
  const html = path.join(SRC, `${name}.html`);
  fs.writeFileSync(html, `<!doctype html><html><meta charset="utf-8"><style>${CSS}</style><body>${pages.join('\n')}</body></html>`);
  const pdf = path.join(OUT, `${name}.pdf`);
  printPdf(html, pdf);
  truth[name] = expect;
  console.log(name, fs.statSync(pdf).size, 'bytes');
}

// ---------- 1. mixed English: text page, scanned page, text page + text-bearing picture, text page ----------
const P1 = { h: 'Unit 3: Matter and particles', p: 'Matter is made up of very small particles. These particles have space between them and are always moving. The speed of the particles increases when the temperature rises.', li: ['Particles attract each other', 'Particles are always moving', 'Particles have space between them'] };
const SCAN2 = [{ text: 'Unit 4: Atoms and molecules', size: 54, bold: true }, { text: 'An atom is the smallest unit of an element that keeps its chemical properties.' }, { text: 'A molecule is formed when two or more atoms join together.' }, { text: 'Total periods for this unit: 18' }];
const FIG3 = [{ text: 'Figure 3.2 Water cycle', size: 52, bold: true }, { text: 'Evaporation  Condensation  Precipitation', size: 46 }, { text: 'Source: Class 9 Science, Unit 3', size: 38 }];
build('mixed-en', [
  page(`<h1>${P1.h}</h1><p>${P1.p}</p><ul>${P1.li.map((l) => `<li>${l}</li>`).join('')}</ul>`),
  scanned(SCAN2),
  page(`<h2>Water in nature</h2><p>Water moves between the sea, the air and the land. The diagram below summarises the three main steps of the cycle.</p><img class="figimg" src="${textImage(FIG3, { w: 1100, h: 400, top: 90, left: 60 })}" width="520" height="189"><p>The sun provides the energy that drives every step of the cycle.</p>`),
  page('<h2>Review</h2><p>Revise the three states of matter before the next unit.</p>'),
], {
  pages: [
    { kind: 'text', lines: [P1.h, P1.p, ...P1.li] },
    { kind: 'scan', lines: SCAN2.map((l) => l.text) },
    { kind: 'text+picture', lines: ['Water in nature', 'Water moves between the sea, the air and the land. The diagram below summarises the three main steps of the cycle.', 'The sun provides the energy that drives every step of the cycle.'], picture: FIG3.map((l) => l.text) },
    { kind: 'text', lines: ['Review', 'Revise the three states of matter before the next unit.'] },
  ],
});

// ---------- 2. mixed multilingual: Hindi scan, Gujarati scan, English text, English text + Hindi picture ----------
const HI = [{ text: 'विज्ञान पाठ्यचर्या: कक्षा 9', font: 'MxIndic', size: 52, bold: true }, { text: 'यह पाठ्यक्रम विद्यार्थियों को अवलोकन और प्रयोग के माध्यम से सीखने में सहायता करता है।', font: 'MxIndic' }, { text: 'कुल कालांश: 12', font: 'MxIndic' }];
const GU = [{ text: 'વિજ્ઞાન અભ્યાસક્રમ: ધોરણ 9', font: 'MxIndic', size: 52, bold: true }, { text: 'આ અભ્યાસક્રમ વિદ્યાર્થીઓને અવલોકન અને પ્રયોગ દ્વારા શીખવામાં મદદ કરે છે.', font: 'MxIndic' }, { text: 'કુલ તાસ: 12', font: 'MxIndic' }];
const HIPIC = [{ text: 'राष्ट्रीय शिक्षा नीति', font: 'MxIndic', size: 54, bold: true }, { text: 'कक्षा 9 विज्ञान', font: 'MxIndic', size: 46 }];
build('mixed-multi', [
  scanned(HI, { font: 'MxIndic' }),
  scanned(GU, { font: 'MxIndic' }),
  page('<h1>Class 9 Science</h1><p>This page is an ordinary text page in English.</p>'),
  page(`<h2>Policy note</h2><p>The picture below shows the title of the policy document in Hindi.</p><img class="figimg" src="${textImage(HIPIC, { w: 1100, h: 330, top: 100, left: 60 })}" width="520" height="156">`),
], {
  pages: [
    { kind: 'scan', lang: 'hin', lines: HI.map((l) => l.text) },
    { kind: 'scan', lang: 'guj', lines: GU.map((l) => l.text) },
    { kind: 'text', lines: ['Class 9 Science', 'This page is an ordinary text page in English.'] },
    { kind: 'text+picture', lines: ['Policy note', 'The picture below shows the title of the policy document in Hindi.'], picture: HIPIC.map((l) => l.text), pictureLang: 'hin' },
  ],
});

// ---------- 3. layout: unruled two-column table, merged header, shaded header, note box, false-positive alignment ----------
const UN = [['Learning outcome', 'Pedagogical process'], ['Describes the particle nature of matter', 'Learners observe dissolving of salt and sugar in water and discuss'], ['Classifies mixtures and pure substances', 'Learners sort household items into groups and justify their groups'], ['Explains the structure of the atom', 'Learners build simple models of atoms using beads']];
const MERGED = { head1: ['Assessment', 'Marks'], head2: ['Theory', 'Practical', 'Theory', 'Practical'], rows: [['Term 1', '40', '10', '40', '10']] };
build('layout-tables', [
  page(`<h2>Outcomes and processes</h2>
<table class="plain" style="width:100%"><tr><th style="width:42%">${UN[0][0]}</th><th>${UN[0][1]}</th></tr>${UN.slice(1).map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>
<h2>Marks scheme</h2>
<table class="ruled"><tr><th rowspan="2">Assessment</th><th colspan="2" class="shade">Class 9</th><th colspan="2" class="shade">Class 10</th></tr><tr><th class="shade">Theory</th><th class="shade">Practical</th><th class="shade">Theory</th><th class="shade">Practical</th></tr><tr><td>Term 1</td><td>40</td><td>10</td><td>40</td><td>10</td></tr></table>
<div class="note">Note: practical marks are awarded by the school and moderated by the board.</div>
<p>Dates: 12 June &nbsp;&nbsp;&nbsp; 19 June &nbsp;&nbsp;&nbsp; 26 June</p>
<p>Chapter 1 .......... Matter &nbsp;&nbsp;&nbsp;&nbsp; page 1</p>`),
], {
  pages: [{
    kind: 'layout',
    unruled: { rows: UN },
    merged: { header1: ['Assessment', 'Class 9', 'Class 10'], header2: ['Theory', 'Practical', 'Theory', 'Practical'], body: [['Term 1', '40', '10', '40', '10']] },
    note: 'Note: practical marks are awarded by the school and moderated by the board.',
    notTables: ['Dates: 12 June 19 June 26 June'],
  }],
});

// ---------- 4. a ruled table continued over two pages (header repeated), then a table continued WITHOUT a repeated header ----------
const ROWS = Array.from({ length: 40 }, (_, i) => [`Topic ${i + 1}`, `Periods ${10 + (i % 7)}`, `Week ${1 + (i % 12)}`]);
build('table-continued', [
  page(`<h2>Pacing guide</h2><table class="ruled" style="width:100%"><thead><tr><th>Topic</th><th>Periods</th><th>Week</th></tr></thead><tbody>${ROWS.map((r) => `<tr style="height:16mm"><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table>`.replace('class="pg"', 'class="pg"')),
], { pages: [{ kind: 'continued-table', header: ['Topic', 'Periods', 'Week'], rows: ROWS }] });
// this table is longer than one page, so the single <section> overflows: let it flow naturally
{
  const f = path.join(SRC, 'table-continued.html');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('overflow: hidden;', 'overflow: visible; height: auto; padding: 0; width: auto;').replace('@page { size: A4; margin: 0; }', '@page { size: A4; margin: 20mm; }'));
  printPdf(f, path.join(OUT, 'table-continued.pdf'));
}

fs.writeFileSync(path.join(OUT, 'truth.json'), JSON.stringify(truth, null, 1));
console.log('wrote', Object.keys(truth).length, 'fixtures to', OUT);
