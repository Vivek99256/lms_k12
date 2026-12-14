// Builds a PDF whose Gujarati / Hindi / mixed text layer is CORRECT Unicode, via an embedded TrueType subset + ToUnicode map.
// WHY: Chrome/Edge "print to PDF" (used for the other fixtures) loses Indic conjunct and matra mappings (NUL characters, vowel signs
// before the consonant). That is a real failure mode and has its own tests, but we also need a good-encoding Indic PDF as the baseline.
// The glyphs here are NOT shaped (no GSUB), so the page looks unshaped when drawn; only the text layer is meaningful. Dev-time only.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'step2');
const font = fs.readFileSync('C:/Windows/Fonts/Nirmala.ttf');

// ---- minimal TrueType reader ----
const nt = font.readUInt16BE(4);
const tables = {};
for (let i = 0; i < nt; i++) { const o = 12 + i * 16; tables[font.subarray(o, o + 4).toString()] = { off: font.readUInt32BE(o + 8), len: font.readUInt32BE(o + 12) }; }
const upem = font.readUInt16BE(tables.head.off + 18);
const locaFmt = font.readInt16BE(tables.head.off + 50);
const numGlyphs = font.readUInt16BE(tables.maxp.off + 4);
const numHM = font.readUInt16BE(tables.hhea.off + 34);
const advance = (g) => font.readUInt16BE(tables.hmtx.off + Math.min(g, numHM - 1) * 4);

function cmapLookup() {
  const c = tables.cmap.off; const n = font.readUInt16BE(c + 2); let best = null;
  for (let i = 0; i < n; i++) {
    const pid = font.readUInt16BE(c + 4 + i * 8), eid = font.readUInt16BE(c + 6 + i * 8), off = c + font.readUInt32BE(c + 8 + i * 8);
    const fmt = font.readUInt16BE(off);
    if ((fmt === 12 && pid === 3 && eid === 10) || (fmt === 4 && pid === 3 && eid === 1 && !best)) best = { fmt, off };
  }
  return (cp) => {
    const { fmt, off } = best;
    if (fmt === 12) {
      const g = font.readUInt32BE(off + 12);
      for (let i = 0; i < g; i++) { const s = off + 16 + i * 12; const a = font.readUInt32BE(s), b = font.readUInt32BE(s + 4); if (cp >= a && cp <= b) return font.readUInt32BE(s + 8) + (cp - a); }
      return 0;
    }
    const segX2 = font.readUInt16BE(off + 6); const endO = off + 14, startO = endO + segX2 + 2, deltaO = startO + segX2, rangeO = deltaO + segX2;
    for (let i = 0; i < segX2; i += 2) {
      const end = font.readUInt16BE(endO + i);
      if (cp <= end) {
        const start = font.readUInt16BE(startO + i); if (cp < start) return 0;
        const delta = font.readInt16BE(deltaO + i), ro = font.readUInt16BE(rangeO + i);
        if (ro === 0) return (cp + delta) & 0xffff;
        const g = font.readUInt16BE(rangeO + i + ro + (cp - start) * 2); return g === 0 ? 0 : (g + delta) & 0xffff;
      }
    }
    return 0;
  };
}
const gidOf = cmapLookup();
const glyphLoc = (g) => {
  const l = tables.loca.off;
  return locaFmt === 0 ? [font.readUInt16BE(l + g * 2) * 2, font.readUInt16BE(l + g * 2 + 2) * 2] : [font.readUInt32BE(l + g * 4), font.readUInt32BE(l + g * 4 + 4)];
};

// ---- content ----
const GU = {
  title: 'પ્રકરણ 1: વિજ્ઞાનનો પરિચય', h2: '1.1 વિજ્ઞાન શું છે?',
  p: ['વિજ્ઞાન એ કુદરતી દુનિયાનો વ્યવસ્થિત અભ્યાસ છે. તેમાં અવલોકન, પ્રયોગ અને તારણોનો સમાવેશ થાય છે. વિદ્યાર્થીઓ પ્રશ્નો પૂછીને શીખે છે.', 'છોડ પાંદડામાં પ્રકાશસંશ્લેષણ દ્વારા ખોરાક બનાવે છે. આ પ્રક્રિયામાં સૂર્યપ્રકાશ, પાણી અને કાર્બન ડાયોક્સાઇડની જરૂર પડે છે.'],
  bullets: ['અવલોકન કરો', 'પ્રશ્ન પૂછો', 'પ્રયોગ કરો'],
};
const HI = {
  title: 'अध्याय 1: विज्ञान का परिचय', h2: '1.1 विज्ञान क्या है?',
  p: ['विज्ञान प्राकृतिक दुनिया का व्यवस्थित अध्ययन है। इसमें अवलोकन, प्रयोग और निष्कर्ष शामिल हैं। विद्यार्थी प्रश्न पूछकर सीखते हैं।', 'पौधे पत्तियों में प्रकाश संश्लेषण द्वारा भोजन बनाते हैं। इस प्रक्रिया में सूर्य का प्रकाश, पानी और कार्बन डाइऑक्साइड की आवश्यकता होती है।'],
  bullets: ['अवलोकन करें', 'प्रश्न पूछें', 'प्रयोग करें'],
};
const MIX = {
  title: 'Unit 2: Plants / વનસ્પતિ / पौधे', h2: null,
  p: ['Photosynthesis (પ્રકાશસંશ્લેષણ) is the process by which green plants make food. प्रकाश संश्लेषण में पत्तियाँ सूर्य के प्रकाश का उपयोग करती हैं.', 'છોડને પાણી જોઈએ છે. Plants need water, sunlight and carbon dioxide. पौधों को पानी चाहिए।'],
  bullets: null,
};
const pages = [GU, HI, MIX];

// ---- layout ----
const used = new Map(); // gid -> codepoint
const textGids = (s) => [...s].map((ch) => { const cp = ch.codePointAt(0); const g = gidOf(cp); if (!g) throw new Error(`no glyph for U+${cp.toString(16)} in "${s}"`); used.set(g, cp); return g; });
const width = (gids, size) => gids.reduce((a, g) => a + advance(g), 0) * size / upem;
const hex4 = (n) => n.toString(16).padStart(4, '0');

function wrap(text, size, maxW) {
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (width(textGids(t), size) > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

const contents = pages.map((pg) => {
  let y = 780; let c = '';
  const put = (s, size, x = 72) => { c += `BT /F1 ${size} Tf ${x} ${y} Td <${textGids(s).map(hex4).join('')}> Tj ET\n`; };
  put(pg.title, 24); y -= 36;
  if (pg.h2) { put(pg.h2, 16); y -= 28; }
  for (const p of pg.p) { for (const l of wrap(p, 11, 450)) { put(l, 11); y -= 16; } y -= 8; }
  if (pg.bullets) for (const b of pg.bullets) { put('\u2022', 11); y += 0; c = c.replace(/Td <([0-9a-f]+)> Tj ET\n$/, 'Td <$1> Tj ET\n'); y -= 0; put(b, 11, 90); y -= 16; }
  return c;
});
// bullet marker above was placed at x=72 and the text at x=90 on the same baseline: fix y (put() does not move y), so both share y.

// ---- subset the font: keep used glyphs (+ composite components), same glyph ids ----
const keep = new Set([0, ...used.keys()]);
const queue = [...keep];
const glyf = tables.glyf.off;
while (queue.length) {
  const g = queue.pop(); const [a, b] = glyphLoc(g); if (b <= a) continue;
  if (font.readInt16BE(glyf + a) < 0) { // composite
    let p = glyf + a + 10;
    for (;;) { const flags = font.readUInt16BE(p), gi = font.readUInt16BE(p + 2); if (!keep.has(gi)) { keep.add(gi); queue.push(gi); } p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0); if (!(flags & 0x20)) break; }
  }
}
const glyphBufs = []; const newLoca = Buffer.alloc((numGlyphs + 1) * 4); let off = 0;
for (let g = 0; g < numGlyphs; g++) {
  newLoca.writeUInt32BE(off, g * 4);
  if (keep.has(g)) { const [a, b] = glyphLoc(g); if (b > a) { let buf = font.subarray(glyf + a, glyf + b); const padn = (4 - (buf.length % 4)) % 4; if (padn) buf = Buffer.concat([buf, Buffer.alloc(padn)]); glyphBufs.push(buf); off += buf.length; } }
}
newLoca.writeUInt32BE(off, numGlyphs * 4);
const newGlyf = Buffer.concat(glyphBufs);
const head = Buffer.from(font.subarray(tables.head.off, tables.head.off + tables.head.len)); head.writeInt16BE(1, 50); head.writeUInt32BE(0, 8);
const parts = { glyf: newGlyf, head, hhea: font.subarray(tables.hhea.off, tables.hhea.off + tables.hhea.len), hmtx: font.subarray(tables.hmtx.off, tables.hmtx.off + tables.hmtx.len), loca: newLoca, maxp: font.subarray(tables.maxp.off, tables.maxp.off + tables.maxp.len) };
const tags = Object.keys(parts).sort();
let dirLen = 12 + tags.length * 16; const dir = Buffer.alloc(dirLen); dir.writeUInt32BE(0x00010000, 0); dir.writeUInt16BE(tags.length, 4);
const sr = 2 ** Math.floor(Math.log2(tags.length)) * 16; dir.writeUInt16BE(sr, 6); dir.writeUInt16BE(Math.floor(Math.log2(tags.length)), 8); dir.writeUInt16BE(tags.length * 16 - sr, 10);
let pos = dirLen; const bodies = [];
tags.forEach((t, i) => {
  const b = parts[t]; const padded = Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
  let sum = 0; for (let k = 0; k < padded.length; k += 4) sum = (sum + padded.readUInt32BE(k)) >>> 0;
  dir.write(t, 12 + i * 16, 'latin1'); dir.writeUInt32BE(sum, 12 + i * 16 + 4); dir.writeUInt32BE(pos, 12 + i * 16 + 8); dir.writeUInt32BE(b.length, 12 + i * 16 + 12);
  bodies.push(padded); pos += padded.length;
});
const subset = Buffer.concat([dir, ...bodies]);

// ---- PDF ----
const toUni = (() => {
  const entries = [...used.entries()].sort((a, b) => a[0] - b[0]);
  const lines = [];
  for (let i = 0; i < entries.length; i += 100) { const ch = entries.slice(i, i + 100); lines.push(`${ch.length} beginbfchar\n${ch.map(([g, cp]) => `<${hex4(g)}> <${cp > 0xffff ? '' : hex4(cp)}>`).join('\n')}\nendbfchar`); }
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${lines.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
})();
const W = [...used.keys()].sort((a, b) => a - b).map((g) => `${g} [${Math.round(advance(g) * 1000 / upem)}]`).join(' ');
const objs = [];
const add = (b) => { objs.push(Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1')); return objs.length; };
const strm = (dict, data) => Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream')]);
add('<< /Type /Catalog /Pages 2 0 R >>');
add(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i} 0 R`).join(' ')}] /Count ${pages.length} >>`);
pages.forEach((_, i) => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${3 + pages.length + i} 0 R /Resources << /Font << /F1 ${3 + 2 * pages.length} 0 R >> >> >>`));
contents.forEach((c) => add(strm('/Filter /FlateDecode', zlib.deflateSync(Buffer.from(c, 'latin1')))));
const F = 3 + 2 * pages.length;
add(`<< /Type /Font /Subtype /Type0 /BaseFont /AAAAAA+NirmalaUI /Encoding /Identity-H /DescendantFonts [${F + 1} 0 R] /ToUnicode ${F + 4} 0 R >>`);
add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /AAAAAA+NirmalaUI /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${F + 2} 0 R /CIDToGIDMap /Identity /DW 600 /W [${W}] >>`);
add(`<< /Type /FontDescriptor /FontName /AAAAAA+NirmalaUI /Flags 4 /FontBBox [-200 -300 1500 1200] /ItalicAngle 0 /Ascent 1000 /Descent -250 /CapHeight 700 /StemV 80 /FontFile2 ${F + 3} 0 R >>`);
add(strm(`/Filter /FlateDecode /Length1 ${subset.length}`, zlib.deflateSync(subset)));
add(strm('', Buffer.from(toUni, 'latin1')));
let body = Buffer.from('%PDF-1.5\n'); const offs = [];
objs.forEach((o, i) => { offs.push(body.length); body = Buffer.concat([body, Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]); });
const xr = body.length;
body = Buffer.concat([body, Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`)]);
fs.writeFileSync(path.join(OUT, 'indic-unicode.pdf'), body);
fs.writeFileSync(path.join(OUT, 'indic-unicode.expected.json'), JSON.stringify(pages.map((p, i) => ({ page: i + 1, title: p.title, h2: p.h2, paragraphs: p.p, bullets: p.bullets })), null, 1));
console.log('indic-unicode.pdf', body.length, 'bytes; subset font', subset.length, 'bytes; glyphs', used.size);
