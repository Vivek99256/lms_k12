// Generates the small PDF fixtures used by the tests (run once; the output is checked in so CI needs no system fonts).
// Scanned fixtures are page images wrapped in a PDF with NO text layer, exactly what a scanner produces.
// Gujarati/Hindi glyph rendering needs a system font here only (Nirmala UI on Windows, Noto Sans Gujarati/Devanagari on Linux).
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures');
fs.mkdirSync(OUT, { recursive: true });

export const TEXTS = {
  eng: ['Science is the study of the natural world.', 'Plants make food by photosynthesis in leaves.', 'Water boils at one hundred degrees Celsius.'],
  guj: ['વિજ્ઞાન એ કુદરતી દુનિયાનો અભ્યાસ છે.', 'છોડ પાંદડામાં પ્રકાશસંશ્લેષણથી ખોરાક બનાવે છે.', 'પાણી સો ડિગ્રી સેલ્સિયસ પર ઉકળે છે.'],
  hin: ['विज्ञान प्राकृतिक दुनिया का अध्ययन है।', 'पौधे पत्तियों में प्रकाश संश्लेषण से भोजन बनाते हैं।', 'पानी सौ डिग्री सेल्सियस पर उबलता है।'],
};

const FONT_FILES = {
  win: ['C:/Windows/Fonts/Nirmala.ttf', 'C:/Windows/Fonts/arial.ttf'],
};
for (const f of FONT_FILES.win) if (fs.existsSync(f)) GlobalFonts.registerFromPath(f, f.includes('Nirmala') ? 'FixtureIndic' : 'FixtureLatin');

function buildPdf(objects) {
  // objects: array of Buffers/strings, object numbers start at 1. Offsets are computed so the xref table is exact.
  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const offsets = [];
  let pos = chunks[0].length;
  objects.forEach((body, i) => {
    offsets.push(pos);
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'), Buffer.from('\nendobj\n')]);
    chunks.push(b);
    pos += b.length;
  });
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) xref += `${String(o).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(chunks);
}

const esc = (s) => s.replace(/[\\()]/g, '\\$&');

/** Real text layer (Helvetica) PDF, one page. */
function textPdf(heading, lines) {
  let c = `BT /F2 22 Tf 72 760 Td (${esc(heading)}) Tj ET\n`;
  lines.forEach((l, i) => { c += `BT /F1 12 Tf 72 ${720 - i * 20} Td (${esc(l)}) Tj ET\n`; });
  const stream = `<< /Length ${c.length} >>\nstream\n${c}endstream`;
  return buildPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    stream,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ]);
}

/** Image-only page (no text layer): what a scan looks like. A4 at 150 dpi. */
async function scannedPdf(lines, family) {
  const W = 1240, H = 1754;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.font = `44px ${family}`;
  lines.forEach((l, i) => ctx.fillText(l, 100, 200 + i * 90));
  const jpeg = await canvas.encode('jpeg', 92);
  const c = `q ${595} 0 0 ${842} 0 0 cm /Im0 Do Q\n`;
  const img = Buffer.concat([
    Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
    jpeg,
    Buffer.from('\nendstream'),
  ]);
  return buildPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>',
    `<< /Length ${c.length} >>\nstream\n${c}endstream`,
    img,
  ]);
}

fs.writeFileSync(path.join(OUT, 'text-eng.pdf'), textPdf('Chapter 1: Science', TEXTS.eng));
fs.writeFileSync(path.join(OUT, 'scan-eng.pdf'), await scannedPdf(TEXTS.eng, 'FixtureLatin'));
fs.writeFileSync(path.join(OUT, 'scan-guj.pdf'), await scannedPdf(TEXTS.guj, 'FixtureIndic'));
fs.writeFileSync(path.join(OUT, 'scan-hin.pdf'), await scannedPdf(TEXTS.hin, 'FixtureIndic'));
fs.writeFileSync(path.join(OUT, 'expected.json'), JSON.stringify(TEXTS, null, 2));
console.log('fixtures written to', OUT);
