// Step 3 fixtures: SCANNED, curriculum-style PDFs with independently known ground truth (the text this script draws), plus degraded,
// rotated and "wrong text layer" variants. Development-time only (needs Windows fonts Nirmala UI + Arial; the PDFs are checked in).
//   node scripts/make-scan-fixtures.mjs
// Output: tests/fixtures/step3/*.pdf and tests/fixtures/step3/truth.json (line text + boxes in PDF points, table cells).
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'step3');
fs.mkdirSync(OUT, { recursive: true });
for (const [f, n] of [['C:/Windows/Fonts/Nirmala.ttf', 'ScanIndic'], ['C:/Windows/Fonts/NirmalaB.ttf', 'ScanIndicBold'], ['C:/Windows/Fonts/arial.ttf', 'ScanLatin'], ['C:/Windows/Fonts/arialbd.ttf', 'ScanLatinBold']]) {
  if (!fs.existsSync(f)) throw new Error(`font ${f} not found: this script needs Windows fonts (the generated PDFs are already checked in)`);
  GlobalFonts.registerFromPath(f, n);
}

// ---- deterministic pseudo-random (so the fixtures are reproducible) ------------------------------------------------------------
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7;

// ---- content --------------------------------------------------------------------------------------------------------------------
const FAM = { en: ['ScanLatin', 'ScanLatinBold'], hi: ['ScanIndic', 'ScanIndicBold'], gu: ['ScanIndic', 'ScanIndicBold'] };
export const CONTENT = {
  en: [
    [
      { t: 'h1', text: 'Science Curriculum: Class 9' },
      { t: 'h2', text: 'Course objectives' },
      { t: 'p', text: 'The course helps learners understand matter, energy and living things through observation and experiment. Learners explain phenomena using evidence and communicate findings clearly.' },
      { t: 'h2', text: 'Learning outcomes' },
      { t: 'li', items: ['1. Describe the particle nature of matter.', '2. Classify mixtures and pure substances.', '3. Explain the structure of the atom.'] },
    ],
    [
      { t: 'h2', text: 'Chapter-wise periods' },
      { t: 'table', rows: [['Unit', 'Chapter', 'Periods'], ['1', 'Matter in Our Surroundings', '12'], ['2', 'Is Matter Around Us Pure?', '14'], ['3', 'Atoms and Molecules', '12']], cols: [0.14, 0.62, 0.24] },
      { t: 'h2', text: 'Marks distribution' },
      { t: 'table', rows: [['Component', 'Marks'], ['Theory', '80'], ['Internal assessment', '20'], ['Total', '100']], cols: [0.7, 0.3] },
    ],
    [
      { t: 'h2', text: 'Recommended textbooks' },
      { t: 'li', items: ['• Science, Class 9, NCERT', '• Laboratory manual, Class 9'] },
      { t: 'p', text: 'Total marks: 100 (Internal assessment: 20). Periods per week: 6.' },
    ],
  ],
  hi: [
    [
      { t: 'h1', text: 'विज्ञान पाठ्यचर्या: कक्षा 9' },
      { t: 'h2', text: 'पाठ्यक्रम के उद्देश्य' },
      { t: 'p', text: 'यह पाठ्यक्रम विद्यार्थियों को अवलोकन और प्रयोग के माध्यम से पदार्थ, ऊर्जा और जीवों को समझने में सहायता करता है। विद्यार्थी प्रमाण के आधार पर घटनाओं की व्याख्या करते हैं।' },
      { t: 'h2', text: 'सीखने के प्रतिफल' },
      { t: 'li', items: ['1. पदार्थ की कणीय प्रकृति का वर्णन करना।', '2. मिश्रण और शुद्ध पदार्थों का वर्गीकरण करना।', '3. परमाणु की संरचना को समझाना।'] },
    ],
    [
      { t: 'h2', text: 'अध्यायवार कालांश' },
      { t: 'table', rows: [['इकाई', 'अध्याय', 'कालांश'], ['1', 'हमारे आस-पास के पदार्थ', '12'], ['2', 'क्या हमारे आस-पास के पदार्थ शुद्ध हैं?', '14'], ['3', 'परमाणु एवं अणु', '12']], cols: [0.16, 0.6, 0.24] },
      { t: 'h2', text: 'अंक विभाजन' },
      { t: 'table', rows: [['घटक', 'अंक'], ['सैद्धांतिक', '80'], ['आंतरिक मूल्यांकन', '20'], ['कुल', '100']], cols: [0.7, 0.3] },
    ],
  ],
  gu: [
    [
      { t: 'h1', text: 'વિજ્ઞાન અભ્યાસક્રમ: ધોરણ 9' },
      { t: 'h2', text: 'અભ્યાસક્રમના હેતુઓ' },
      { t: 'p', text: 'આ અભ્યાસક્રમ વિદ્યાર્થીઓને નિરીક્ષણ અને પ્રયોગ દ્વારા દ્રવ્ય, ઊર્જા અને સજીવોને સમજવામાં મદદ કરે છે. વિદ્યાર્થીઓ પુરાવાના આધારે ઘટનાઓ સમજાવે છે.' },
      { t: 'h2', text: 'અધ્યયન નિષ્પત્તિઓ' },
      { t: 'li', items: ['1. દ્રવ્યના કણસ્વરૂપનું વર્ણન કરવું.', '2. મિશ્રણો અને શુદ્ધ પદાર્થોનું વર્ગીકરણ કરવું.', '3. પરમાણુની રચના સમજાવવી.'] },
    ],
    [
      { t: 'h2', text: 'પ્રકરણવાર સમયગાળો' },
      { t: 'table', rows: [['એકમ', 'પ્રકરણ', 'પિરિયડ'], ['1', 'આપણી આસપાસના દ્રવ્યો', '12'], ['2', 'શું આપણી આસપાસના દ્રવ્યો શુદ્ધ છે?', '14'], ['3', 'પરમાણુ અને અણુ', '12']], cols: [0.16, 0.6, 0.24] },
    ],
  ],
  mixed: [
    [
      { t: 'h1', text: 'Science / વિજ્ઞાન / विज्ञान' },
      { t: 'p', text: 'The cell is the basic unit of life. કોષ એ જીવનનો પાયાનો એકમ છે. कोशिका जीवन की मूल इकाई है।' },
      { t: 'p', text: 'Photosynthesis: છોડ ખોરાક બનાવે છે. पौधे भोजन बनाते हैं. Total marks: 100.' },
    ],
  ],
};

// ---- page drawing --------------------------------------------------------------------------------------------------------------
const PX_PER_PT = (dpi) => dpi / 72;
/** Draws blocks on a white page. Returns { canvas, lines: [{text, bbox(pt)}], tables: [{bbox(pt), rows}] } — the ground truth. */
function drawPage(blocks, lang, { wPt = 595, hPt = 842, dpi = 200 } = {}) {
  const k = PX_PER_PT(dpi), W = Math.round(wPt * k), H = Math.round(hPt * k);
  const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic';
  const [reg, bold] = FAM[lang === 'mixed' ? 'hi' : lang];
  const lines = [], tables = [];
  const left = 56 * k, right = W - 56 * k;
  let y = 70 * k;
  const font = (px, b) => { ctx.font = `${b ? 'bold ' : ''}${Math.round(px)}px ${b ? bold : reg}`; };
  const put = (text, x, baseline, px, b) => {
    font(px, b); ctx.fillText(text, x, baseline);
    const w = ctx.measureText(text).width;
    lines.push({ text, bbox: [x / k, (baseline - px * 0.95) / k, (x + w) / k, (baseline + px * 0.3) / k] });
  };
  const wrap = (text, px, maxW) => {
    font(px, false);
    const words = text.split(' '); const out = []; let cur = '';
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
    if (cur) out.push(cur);
    return out;
  };
  for (const b of blocks) {
    if (b.t === 'h1') { const px = 20 * k; y += px; put(b.text, left, y, px, true); y += 14 * k; }
    else if (b.t === 'h2') { const px = 14 * k; y += 10 * k + px; put(b.text, left, y, px, true); y += 6 * k; }
    else if (b.t === 'p') { const px = 11 * k; for (const l of wrap(b.text, px, right - left)) { y += px * 1.5; put(l, left, y, px, false); } y += 6 * k; }
    else if (b.t === 'li') { const px = 11 * k; for (const it of b.items) { y += px * 1.6; put(it, left + 14 * k, y, px, false); } y += 6 * k; }
    else if (b.t === 'table') {
      const px = 11 * k, rowH = 24 * k, tw = right - left, x0 = left, y0 = y + 10 * k;
      const xs = [x0]; for (const c of b.cols) xs.push(xs.at(-1) + c * tw);
      ctx.lineWidth = Math.max(1, k * 0.7); ctx.strokeStyle = '#000';
      b.rows.forEach((row, r) => {
        row.forEach((cell, c) => { put(cell, xs[c] + 6 * k, y0 + r * rowH + rowH * 0.68, px, r === 0); });
      });
      for (let r = 0; r <= b.rows.length; r++) { ctx.beginPath(); ctx.moveTo(x0, y0 + r * rowH); ctx.lineTo(x0 + tw, y0 + r * rowH); ctx.stroke(); }
      for (const x of xs) { ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + b.rows.length * rowH); ctx.stroke(); }
      tables.push({ bbox: [x0 / k, y0 / k, (x0 + tw) / k, (y0 + b.rows.length * rowH) / k], rows: b.rows });
      y = y0 + b.rows.length * rowH + 8 * k;
    }
  }
  return { canvas, lines, tables, W, H, k };
}

// ---- degradations (operate on RGBA of the drawn page) --------------------------------------------------------------------------
function withPixels(canvas, fn) {
  const ctx = canvas.getContext('2d'); const id = ctx.getImageData(0, 0, canvas.width, canvas.height); fn(id.data, canvas.width, canvas.height); ctx.putImageData(id, 0, 0); return canvas;
}
const noise = (sigma) => (c) => withPixels(c, (d) => { for (let i = 0; i < d.length; i += 4) { const n = gauss() * sigma; d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, d[i] + n)); if (rnd() < 0.004) d[i] = d[i + 1] = d[i + 2] = rnd() < 0.5 ? 0 : 255; } });
const lowContrast = (lo, hi) => (c) => withPixels(c, (d) => { for (let i = 0; i < d.length; i += 4) { const v = lo + (d[i] / 255) * (hi - lo); d[i] = d[i + 1] = d[i + 2] = v; } });
const uneven = (c) => withPixels(c, (d, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const f = 0.55 + 0.45 * (x / w) * (0.6 + 0.4 * (1 - y / h)); const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = d[i] * f; } });
const blur = (r) => (c) => withPixels(c, (d, w, h) => { const src = Uint8ClampedArray.from(d); for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) { let s = 0, n = 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { s += src[((y + dy) * w + x + dx) * 4]; n++; } const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = s / n; } });
function transformed(canvas, deg, dpi) { // rotate the whole scan by deg (any angle), keep size
  const out = createCanvas(deg % 180 === 90 || deg % 180 === -90 ? canvas.height : canvas.width, deg % 180 === 90 || deg % 180 === -90 ? canvas.width : canvas.height);
  const ctx = out.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2); ctx.rotate((deg * Math.PI) / 180); ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  void dpi; return out;
}
function resample(canvas, factor) { const w = Math.round(canvas.width * factor), h = Math.round(canvas.height * factor); const o = createCanvas(w, h); const c = o.getContext('2d'); c.imageSmoothingEnabled = true; c.drawImage(canvas, 0, 0, w, h); return o; }

// ---- PDF assembly --------------------------------------------------------------------------------------------------------------
function buildPdf(objects) {
  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')]; const offsets = []; let pos = chunks[0].length;
  objects.forEach((body, i) => { offsets.push(pos); const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'), Buffer.from('\nendobj\n')]); chunks.push(b); pos += b.length; });
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`; for (const o of offsets) xref += `${String(o).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`; chunks.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(chunks);
}
/** pages: [{ canvas, wPt, hPt, layer?: [{text, bbox(pt)}] }]. `layer` adds an INVISIBLE text layer (render mode 3) with a ToUnicode map. */
async function imagePdf(pages) {
  const objs = []; // index 0 = catalog, 1 = pages, then per page: page, content, image
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push(null);
  const kids = [];
  const fontObjs = [];
  for (const p of pages) {
    const jpeg = await p.canvas.encode('jpeg', 88);
    const pageNo = objs.length + 1, contentNo = pageNo + 1, imageNo = pageNo + 2;
    let content = `q ${p.wPt} 0 0 ${p.hPt} 0 0 cm /Im0 Do Q\n`;
    let fontRes = '';
    if (p.layer) {
      // one font per page: codes 1..N <-> the distinct characters used on the page (ToUnicode); Type1 Helvetica metrics are never drawn (invisible)
      const chars = [...new Set(p.layer.flatMap((l) => [...l.text]))];
      const code = new Map(chars.map((c, i) => [c, i + 1]));
      const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <01> <${chars.length.toString(16).padStart(2, '0')}> endcodespacerange ${chars.length} beginbfchar ${chars.map((c, i) => `<${(i + 1).toString(16).padStart(2, '0')}> <${[...Buffer.from(c, 'utf16le').swap16()].map((b) => b.toString(16).padStart(2, '0')).join('')}>`).join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
      const tuNo = imageNo + 1, fontNo = imageNo + 2;
      fontObjs.push({ tuNo, fontNo, cmap, n: chars.length, pageNo });
      fontRes = `/Font << /F1 ${fontNo} 0 R >>`;
      for (const l of p.layer) {
        const wUnits = [...l.text].length * 0.6; // Helvetica-like advance for our 600/1000 widths
        const size = Math.max(4, (l.bbox[2] - l.bbox[0]) / wUnits);
        const hex = [...l.text].map((c) => code.get(c).toString(16).padStart(2, '0')).join('');
        content += `BT 3 Tr /F1 ${size.toFixed(2)} Tf ${l.bbox[0].toFixed(2)} ${(p.hPt - l.bbox[3] + (l.bbox[3] - l.bbox[1]) * 0.28).toFixed(2)} Td <${hex}> Tj ET\n`;
      }
    }
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.wPt} ${p.hPt}] /Contents ${contentNo} 0 R /Resources << /XObject << /Im0 ${imageNo} 0 R >> ${fontRes} >> >>`);
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
    objs.push(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${p.canvas.width} /Height ${p.canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`), jpeg, Buffer.from('\nendstream')]));
    kids.push(`${pageNo} 0 R`);
    if (p.layer) {
      const f = fontObjs.at(-1);
      objs.push(`<< /Length ${f.cmap.length} >>\nstream\n${f.cmap}\nendstream`);
      objs.push(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar 1 /LastChar ${f.n} /Widths [${Array(f.n).fill(600).join(' ')}] /ToUnicode ${f.tuNo} 0 R >>`);
    }
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  return buildPdf(objs);
}

// ---- builders ------------------------------------------------------------------------------------------------------------------
const truth = {};
const write = (name, buf) => fs.writeFileSync(path.join(OUT, `${name}.pdf`), buf);
async function build(name, lang, pageBlocks, { degrade = [], dpi = 200, wPt = 595, hPt = 842, rotate = 0, scale = 1, layer = null } = {}) {
  const pages = []; const meta = [];
  for (const blocks of pageBlocks) {
    const d = drawPage(blocks, lang, { wPt, hPt, dpi });
    let c = d.canvas;
    for (const f of degrade) c = f(c);
    if (rotate) c = transformed(c, rotate, dpi);
    if (scale !== 1) c = resample(c, scale);
    const pw = rotate % 180 === 90 ? hPt : wPt, ph = rotate % 180 === 90 ? wPt : hPt;
    pages.push({ canvas: c, wPt: pw, hPt: ph, layer: layer ? layer(d.lines) : null });
    meta.push({ lines: d.lines, tables: d.tables });
  }
  write(name, await imagePdf(pages));
  truth[name] = { lang, pages: meta, rotate, dpi: dpi * scale };
}

for (const lang of ['en', 'hi', 'gu']) await build(`scan-curriculum-${lang}`, lang, CONTENT[lang]);
await build('scan-mixed', 'mixed', CONTENT.mixed);
await build('scan-letter-en', 'en', CONTENT.en.slice(0, 1), { wPt: 612, hPt: 792 });
await build('scan-a5-hi', 'hi', CONTENT.hi.slice(0, 1), { wPt: 420, hPt: 595 });
// degraded / rotated variants of page 1 (English and Hindi)
for (const lang of ['en', 'hi']) {
  const p1 = CONTENT[lang].slice(0, 1);
  await build(`scan-${lang}-skew3`, lang, p1, { rotate: 3 });
  await build(`scan-${lang}-rot90`, lang, p1, { rotate: 90 });
  await build(`scan-${lang}-rot180`, lang, p1, { rotate: 180 });
  await build(`scan-${lang}-rot270`, lang, p1, { rotate: 270 });
  await build(`scan-${lang}-noisy`, lang, p1, { degrade: [noise(28)] });
  await build(`scan-${lang}-lowcontrast`, lang, p1, { degrade: [lowContrast(120, 215)] });
  await build(`scan-${lang}-uneven`, lang, p1, { degrade: [uneven] });
  await build(`scan-${lang}-blur`, lang, p1, { degrade: [blur(1)] });
  await build(`scan-${lang}-100dpi`, lang, p1, { dpi: 200, scale: 0.5 });
  await build(`scan-${lang}-badscan`, lang, p1, { rotate: 2, degrade: [lowContrast(90, 225), noise(22)] });
}
// a longer fully scanned document: 24 pages of curriculum-style content (English, repeated sections with distinct numbers)
{
  const pagesBlocks = [];
  for (let i = 1; i <= 24; i++) pagesBlocks.push([
    { t: 'h2', text: `Unit ${i}: Particle model ${i}` },
    { t: 'p', text: `Paragraph one of unit ${i}. The particle model explains the behaviour of solids, liquids and gases in terms of moving particles.` },
    { t: 'li', items: [`1. Define term ${i}.`, `2. Give an example of term ${i}.`] },
  ]);
  await build('scan-large-en', 'en', pagesBlocks, { dpi: 150 });
}

// text-layer vs image fixtures: the IMAGE always shows the correct Hindi; the invisible text layer differs
const hiLines = (l) => l;
const subst = (s) => s.replace(/व/g, 'ह').replace(/श/g, 'म').replace(/ल/g, 'ब'); // systematic wrong-but-valid mapping (consonant for consonant)
const misorder = (s) => s.replace(/([\u0915-\u0939])\u093f/g, '\u093f$1');       // pre-base vowel sign written before its consonant (impossible sequence)
await build('verify-hi-correct', 'hi', CONTENT.hi.slice(0, 1), { layer: hiLines });
await build('verify-hi-wrongmap', 'hi', CONTENT.hi.slice(0, 1), { layer: (ls) => ls.map((l) => ({ ...l, text: subst(l.text) })) });
await build('verify-hi-misordered', 'hi', CONTENT.hi.slice(0, 1), { layer: (ls) => ls.map((l) => ({ ...l, text: misorder(l.text) })) });
await build('verify-en-correct', 'en', CONTENT.en.slice(0, 1), { layer: hiLines });
await build('verify-en-wrong', 'en', CONTENT.en.slice(0, 1), { layer: (ls) => ls.map((l) => ({ ...l, text: l.text.replace(/a/g, 'o') })) });

fs.writeFileSync(path.join(OUT, 'truth.json'), JSON.stringify(truth, null, 1));
console.log('wrote', Object.keys(truth).length, 'fixtures to', OUT);
