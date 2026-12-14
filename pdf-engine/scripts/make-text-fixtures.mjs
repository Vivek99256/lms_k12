// Generates the Step 2 text-PDF fixtures WITH ground truth. Development-time only (needs Edge or Chrome and Windows Nirmala UI for Indic).
// Each fixture is described once as data: `html` renders it, `text` is what the extractor must return. Edge embeds + subsets the fonts, so
// these PDFs carry real embedded-font encodings and ToUnicode maps, not hand-made Type1 text.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'fixtures', 'step2');
const SRC = path.join(OUT, 'html');
fs.mkdirSync(SRC, { recursive: true });

const BROWSER = [process.env.PDF_FIXTURE_BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => p && fs.existsSync(p));
if (!BROWSER) throw new Error('No Edge/Chrome found; set PDF_FIXTURE_BROWSER');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const H = (b) => b.html ?? esc(b.text);

function img() {
  const c = createCanvas(240, 120); const x = c.getContext('2d');
  x.fillStyle = '#9ecae1'; x.fillRect(0, 0, 240, 120); x.fillStyle = '#31a354'; x.beginPath(); x.arc(120, 60, 40, 0, 7); x.fill();
  return 'data:image/png;base64,' + c.toBuffer('image/png').toString('base64');
}

const CSS = `
@page { size: A4; margin: 20mm; }
body { font-family: Arial, 'Nirmala UI', sans-serif; font-size: 11pt; line-height: 1.45; color: #000; margin: 0; }
h1 { font-size: 24pt; margin: 0 0 10pt; } h2 { font-size: 16pt; margin: 14pt 0 6pt; } h3 { font-size: 13pt; margin: 10pt 0 4pt; }
p { margin: 0 0 8pt; } ul, ol { margin: 0 0 8pt; } td, th { border: 1px solid #000; padding: 4pt 6pt; text-align: left; }
table { border-collapse: collapse; margin: 6pt 0 10pt; } table.plain td, table.plain th { border: 0; }
.fig { margin: 8pt 0; } .cap { font-size: 9pt; font-style: italic; margin: 2pt 0 10pt; }
.cols { column-count: 2; column-gap: 14mm; } .span { column-span: all; }
.frac { display: inline-block; text-align: center; vertical-align: middle; } .frac > span { display: block; padding: 0 3pt; } .frac > span:first-child { border-bottom: 1px solid #000; }
.hdr { position: fixed; top: -14mm; left: 0; right: 0; font-size: 9pt; color: #333; } .ftr { position: fixed; bottom: -14mm; left: 0; right: 0; font-size: 9pt; text-align: center; }
`;

function render(blocks, { lang = 'en', headerFooter = false } = {}) {
  const out = [];
  const ph = '';
  const hf = headerFooter ? '@page { @top-center { content: "Scholar Suite Test Textbook"; font: 9pt Arial; } @bottom-left { content: "Class 9 Science"; font: 9pt Arial; } @bottom-right { content: "Page " counter(page); font: 9pt Arial; } }' : '';
  for (const b of blocks) {
    switch (b.type) {
      case 'title': out.push(`<h1>${H(b)}</h1>`); break;
      case 'h2': out.push(`<h2>${H(b)}</h2>`); break;
      case 'h3': out.push(`<h3>${H(b)}</h3>`); break;
      case 'paragraph': out.push(`<p>${H(b)}</p>`); break;
      case 'bullets': out.push('<ul>' + b.items.map((i) => `<li>${esc(i)}</li>`).join('') + '</ul>'); break;
      case 'numbered': out.push('<ol>' + b.items.map((i) => `<li>${esc(i)}</li>`).join('') + '</ol>'); break;
      case 'figure': out.push(`<div class="fig"><img src="${img()}" width="240" height="120"></div>`); break;
      case 'caption': out.push(`<div class="cap">${esc(b.text)}</div>`); break;
      case 'table': {
        const [head, ...rows] = b.rows;
        out.push(`<table class="${b.plain ? 'plain' : ''}"><tr>${head.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`);
        break;
      }
      case 'raw': out.push(b.html); break;
      case 'pagebreak': out.push('<div style="break-after:page"></div>'); break;
      default: throw new Error(b.type);
    }
  }
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>${CSS}${hf}</style><body>${ph}${out.join('\n')}</body></html>`;
}

function build(name, blocks, opts) {
  const html = path.join(SRC, `${name}.html`);
  fs.writeFileSync(html, render(blocks, opts));
  const pdf = path.join(OUT, `${name}.pdf`);
  execFileSync(BROWSER, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, 'file:///' + html.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 120000 });
  const expected = blocks.filter((b) => b.type !== 'pagebreak' && b.type !== 'figure' && b.type !== 'raw' || b.expect).map((b) => ({ type: b.type, text: b.text ?? null, items: b.items ?? null, rows: b.rows ?? null }));
  fs.writeFileSync(path.join(OUT, `${name}.expected.json`), JSON.stringify(expected, null, 1));
  console.log(name, fs.statSync(pdf).size, 'bytes');
}

// ---------- English textbook page ----------
build('en-textbook', [
  { type: 'title', text: 'Chapter 1: Matter in Our Surroundings' },
  { type: 'h2', text: '1.1 Physical nature of matter' },
  { type: 'paragraph', text: 'Matter is made up of particles. These particles are very small and have space between them. The particles of matter are continuously moving and attract each other.' },
  { type: 'paragraph', text: 'Everything around us, the air we breathe, the food we eat and the water we drink, is matter. Matter occupies space and has mass.' },
  { type: 'h3', text: 'Characteristics of particles' },
  { type: 'bullets', items: ['Particles of matter have space between them', 'Particles of matter are continuously moving', 'Particles of matter attract each other'] },
  { type: 'h3', text: 'Steps of the activity' },
  { type: 'numbered', items: ['Take a beaker and fill it with water', 'Add a spoon of salt and stir', 'Observe the level of water'] },
  { type: 'figure' },
  { type: 'caption', text: 'Figure 1.1: Particles of salt dissolving in water' },
], { headerFooter: false });

// ---------- Gujarati / Hindi / mixed ----------
const gu = [
  { type: 'title', text: 'પ્રકરણ 1: વિજ્ઞાનનો પરિચય' },
  { type: 'h2', text: '1.1 વિજ્ઞાન શું છે?' },
  { type: 'paragraph', text: 'વિજ્ઞાન એ કુદરતી દુનિયાનો વ્યવસ્થિત અભ્યાસ છે. તેમાં અવલોકન, પ્રયોગ અને તારણોનો સમાવેશ થાય છે. વિદ્યાર્થીઓ પ્રશ્નો પૂછીને શીખે છે.' },
  { type: 'paragraph', text: 'છોડ પાંદડામાં પ્રકાશસંશ્લેષણ દ્વારા ખોરાક બનાવે છે. આ પ્રક્રિયામાં સૂર્યપ્રકાશ, પાણી અને કાર્બન ડાયોક્સાઇડની જરૂર પડે છે.' },
  { type: 'bullets', items: ['અવલોકન કરો', 'પ્રશ્ન પૂછો', 'પ્રયોગ કરો'] },
];
const hi = [
  { type: 'title', text: 'अध्याय 1: विज्ञान का परिचय' },
  { type: 'h2', text: '1.1 विज्ञान क्या है?' },
  { type: 'paragraph', text: 'विज्ञान प्राकृतिक दुनिया का व्यवस्थित अध्ययन है। इसमें अवलोकन, प्रयोग और निष्कर्ष शामिल हैं। विद्यार्थी प्रश्न पूछकर सीखते हैं।' },
  { type: 'paragraph', text: 'पौधे पत्तियों में प्रकाश संश्लेषण द्वारा भोजन बनाते हैं। इस प्रक्रिया में सूर्य का प्रकाश, पानी और कार्बन डाइऑक्साइड की आवश्यकता होती है।' },
  { type: 'bullets', items: ['अवलोकन करें', 'प्रश्न पूछें', 'प्रयोग करें'] },
];
build('gu-text', gu, { lang: 'gu' });
build('hi-text', hi, { lang: 'hi' });
build('mixed-lang', [
  { type: 'title', text: 'Unit 2: Plants / વનસ્પતિ / पौधे' },
  { type: 'paragraph', text: 'Photosynthesis (પ્રકાશસંશ્લેષણ) is the process by which green plants make food. प्रकाश संश्लेषण में पत्तियाँ सूर्य के प्रकाश का उपयोग करती हैं.' },
  { type: 'paragraph', text: 'છોડને પાણી જોઈએ છે. Plants need water, sunlight and carbon dioxide. पौधों को पानी चाहिए।' },
]);

// ---------- Curriculum tables ----------
build('curriculum-tables', [
  { type: 'title', text: 'Science Curriculum: Class 9' },
  { type: 'h2', text: 'Chapter-wise periods' },
  { type: 'table', rows: [['Unit', 'Chapter', 'Periods'], ['1', 'Matter in Our Surroundings', '12'], ['2', 'Is Matter Around Us Pure?', '14'], ['3', 'Atoms and Molecules', '12'], ['4', 'Structure of the Atom', '10']] },
  { type: 'h2', text: 'Marks distribution' },
  { type: 'table', rows: [['Component', 'Marks', 'Assessment tool'], ['Written examination', '80', 'Theory paper'], ['Internal assessment', '20', 'Practical and portfolio']] },
  { type: 'h2', text: 'Learning outcomes' },
  { type: 'table', plain: true, rows: [['Code', 'Outcome'], ['SC9.1.1', 'Classifies matter on the basis of its physical properties'], ['SC9.1.2', 'Explains the change of state using particle model'], ['LO-9.2.3', 'Differentiates a mixture from a pure substance']] },
]);

// ---------- Two columns with a spanning title ----------
const colText = (n) => Array.from({ length: n }, (_, i) => `Sentence ${i + 1} of the passage describes how particles of matter move and interact with each other in a closed container.`).join(' ');
build('two-column', [
  { type: 'raw', html: '<h1 class="span">Reading Passage: Particles</h1>', expect: true, text: 'Reading Passage: Particles' },
  { type: 'raw', html: `<div class="cols"><p>Alpha. ${colText(9)}</p><p>Beta. ${colText(9)}</p><p>Gamma. ${colText(9)}</p><p>Delta. ${colText(9)}</p></div>` },
]);

// ---------- Math / science notation ----------
build('math-science', [
  { type: 'title', text: 'Notation Check' },
  { type: 'paragraph', html: 'Water is H<sub>2</sub>O and carbon dioxide is CO<sub>2</sub>.', text: 'Water is H₂O and carbon dioxide is CO₂.' },
  { type: 'paragraph', html: 'Calcium ion Ca<sup>2+</sup> and sulphate SO<sub>4</sub><sup>2-</sup> combine.', text: 'Calcium ion Ca²⁺ and sulphate SO₄²⁻ combine.' },
  { type: 'paragraph', html: 'Avogadro number is 6.022 × 10<sup>23</sup> per mole.', text: 'Avogadro number is 6.022 × 10²³ per mole.' },
  { type: 'paragraph', html: 'Area of a circle is A = πr<sup>2</sup> and speed v ≤ 3 × 10<sup>8</sup> m/s.', text: 'Area of a circle is A = πr² and speed v ≤ 3 × 10⁸ m/s.' },
  { type: 'paragraph', html: 'The formula is x = <span class="frac"><span>a + b</span><span>c</span></span> for all values.', text: 'The formula is x = (a + b)/(c) for all values.' },
  { type: 'paragraph', text: 'Symbols: ∑ ∫ √ ± ≠ ≈ ° Δ µ Ω → ⇌' },
  { type: 'paragraph', text: 'Learning outcome codes: SC9.1.1, LO-9.2.3 and MA10.4.2 are mapped to Chapter 3.' },
]);

// ---------- Headers/footers + multi-page ----------
const page = (i) => [
  { type: 'h2', text: `Section ${i}: Particle model ${i}` },
  { type: 'paragraph', text: `Paragraph one of section ${i}. The particle model explains the behaviour of solids, liquids and gases in terms of moving particles and the forces between them.` },
  { type: 'paragraph', text: `Paragraph two of section ${i}. Diffusion is the intermixing of particles of two different types of matter on their own, and it is faster in gases than in liquids.` },
  { type: 'bullets', items: [`Point A${i}`, `Point B${i}`] },
];
const multi = [];
for (let i = 1; i <= 4; i++) { multi.push(...page(i)); if (i < 4) multi.push({ type: 'pagebreak' }); }
build('multipage-hf', multi, { headerFooter: true });

const big = [];
const N = Number(process.env.BIG_PAGES || 250);
for (let i = 1; i <= N; i++) { big.push(...page(i)); if (i < N) big.push({ type: 'pagebreak' }); }
build('large', big, { headerFooter: true });

// ---------- Hand-made special PDFs ----------
const pdfObjs = (objs, extra = '') => {
  let body = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R ${extra}>>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
};
const stream = (c) => `<< /Length ${c.length} >>\nstream\n${c}endstream`;
const one = (content, fontName) => pdfObjs([
  '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
  stream(content), `<< /Type /Font /Subtype /Type1 /BaseFont /${fontName} >>`,
]);

// Legacy-encoded Gujarati/Hindi: the "text" is ASCII punctuation soup in a font that is not Unicode (what old Kruti Dev / Shree-Lipi PDFs give).
fs.writeFileSync(path.join(OUT, 'legacy-font.pdf'), one("BT /F1 14 Tf 72 760 Td (fo'kku {ks=Qy ,oa vk;ru x| i| ~~ ||) Tj 0 -22 Td (izkd`frd ifjfLFkfr dk v/;;u {}) Tj 0 -22 Td (vo/kkj.kk ;wfuV /kkjk |~^) Tj ET\n", 'KrutiDev010'));
// Blank page between two pages with text.
fs.writeFileSync(path.join(OUT, 'blank-middle.pdf'), pdfObjs([
  '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 5 0 R 6 0 R] /Count 3 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
  stream('BT /F1 14 Tf 72 760 Td (First page text) Tj ET\n'),
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >> >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 8 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  stream('BT /F1 14 Tf 72 760 Td (Third page text) Tj ET\n'),
]));
// Corrupted: the real text PDF cut in half (no xref, no trailer).
const good = fs.readFileSync(path.join(OUT, 'en-textbook.pdf'));
fs.writeFileSync(path.join(OUT, 'corrupted.pdf'), good.subarray(0, Math.floor(good.length * 0.45)));
fs.writeFileSync(path.join(OUT, 'not-a-pdf.pdf'), 'This is plain text pretending to be a PDF.\n'.repeat(20));
fs.writeFileSync(path.join(OUT, 'zero-pages.pdf'), pdfObjs(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [] /Count 0 >>']));

// Password-protected: standard security handler R2 (RC4-40), user password "secret". Implemented here so the fixture needs no tools.
function rc4(key, data) {
  const S = Array.from({ length: 256 }, (_, i) => i); let j = 0;
  for (let i = 0; i < 256; i++) { j = (j + S[i] + key[i % key.length]) & 255; [S[i], S[j]] = [S[j], S[i]]; }
  const out = Buffer.alloc(data.length); let a = 0, b = 0;
  for (let k = 0; k < data.length; k++) { a = (a + 1) & 255; b = (b + S[a]) & 255; [S[a], S[b]] = [S[b], S[a]]; out[k] = data[k] ^ S[(S[a] + S[b]) & 255]; }
  return out;
}
const md5 = (b) => crypto.createHash('md5').update(b).digest();
const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
const pad = (pw) => Buffer.concat([Buffer.from(pw, 'latin1'), PAD]).subarray(0, 32);
const O = rc4(md5(pad('owner')).subarray(0, 5), pad('secret'));
const P = -4; const Pb = Buffer.alloc(4); Pb.writeInt32LE(P);
const ID = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
const fileKey = md5(Buffer.concat([pad('secret'), O, Pb, ID])).subarray(0, 5);
const U = rc4(fileKey, PAD);
const objKey = (n) => md5(Buffer.concat([fileKey, Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, 0, 0])])).subarray(0, 10);
{
  const hex = (b) => '<' + b.toString('hex') + '>';
  const content = Buffer.from('BT /F1 14 Tf 72 760 Td (Protected content) Tj ET\n', 'latin1');
  const enc = rc4(objKey(4), content);
  const parts = []; const offs = []; let pos = 0;
  const add = (b) => { parts.push(b); pos += b.length; };
  add(Buffer.from('%PDF-1.4\n'));
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    Buffer.concat([Buffer.from(`<< /Length ${enc.length} >>\nstream\n`), enc, Buffer.from('\nendstream')]),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Filter /Standard /V 1 /R 2 /O ${hex(O)} /U ${hex(U)} /P ${P} >>`,
  ];
  objs.forEach((o, i) => { offs.push(pos); add(Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.isBuffer(o) ? o : Buffer.from(o, 'latin1'), Buffer.from('\nendobj\n')])); });
  const x = pos;
  add(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Encrypt 6 0 R /ID [${hex(ID)} ${hex(ID)}] >>\nstartxref\n${x}\n%%EOF\n`));
  fs.writeFileSync(path.join(OUT, 'password.pdf'), Buffer.concat(parts));
}
console.log('done');
