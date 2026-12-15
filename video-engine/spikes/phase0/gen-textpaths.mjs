// Build-time step: shape text with HarfBuzz (correct Indic shaping) and emit glyph outline paths as JSON for the Remotion composition.
// Run: node spikes/phase0/gen-textpaths.mjs   (harfbuzzjs is installed with --no-save; the JSON is committed output of this script)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as hb from 'harfbuzzjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const engine = path.resolve(here, '..', '..');
const fonts = {
  Caveat: path.join(engine, 'public/fonts/Caveat.ttf'),
  Kalam: path.join(here, 'fonts-spike/Kalam-Regular.ttf'),
  NotoDeva: path.join(here, 'fonts-spike/NotoSansDevanagari-VF.ttf'),
  NotoGuj: path.join(here, 'fonts-spike/NotoSansGujarati-VF.ttf'),
  MuktaVaani: path.join(here, 'fonts-spike/MuktaVaani-Regular.ttf'),
};
const items = [
  {key: 'eq', font: 'Caveat', text: '\u22123/4 \u00d7 { 2/3 + (\u22125/6) } = 1/8'},
  {key: 'eq_hyphen', font: 'Caveat', text: '-3/4 \u00d7 { 2/3 + (-5/6) } = 1/8'},
  {key: 'prob', font: 'Caveat', text: '3/8 + 1/4 = ?'},
  {key: 'hi_kalam', font: 'Kalam', text: 'परिमेय संख्या'},
  {key: 'hi_noto', font: 'NotoDeva', text: 'परिमेय संख्या'},
  {key: 'gu_noto', font: 'NotoGuj', text: 'સંમેય સંખ્યા'},
  {key: 'gu_mukta', font: 'MuktaVaani', text: 'સંમેય સંખ્યા'},
];
const out = {};
const cache = {};
const t0 = Date.now();
for (const it of items) {
  if (!cache[it.font]) { const blob = new hb.Blob(fs.readFileSync(fonts[it.font])); const face = new hb.Face(blob); cache[it.font] = {face, font: new hb.Font(face)}; }
  const {face, font} = cache[it.font];
  const buf = new hb.Buffer();
  buf.addText(it.text);
  buf.guessSegmentProperties();
  hb.shape(font, buf);
  const infos = buf.getGlyphInfos(), pos = buf.getGlyphPositions();
  let x = 0;
  const glyphs = infos.map((g, i) => {
    const p = pos[i];
    const d = font.glyphToPath(g.codepoint);
    const r = {gid: g.codepoint, cluster: g.cluster, x: x + p.xOffset, y: p.yOffset, adv: p.xAdvance, d};
    x += p.xAdvance;
    return r;
  });
  out[it.key] = {font: it.font, text: it.text, upem: face.upem, width: x, glyphs, codepoints: [...it.text].length, glyphCount: glyphs.length, ascender: font.hExtents?.().ascender, descender: font.hExtents?.().descender};
  console.log(it.key, 'codepoints', out[it.key].codepoints, 'shaped glyphs', glyphs.length, 'width', x, 'upem', face.upem);

}
console.log('shape time ms', Date.now() - t0);
fs.mkdirSync(path.join(here, 'generated'), {recursive: true});
fs.writeFileSync(path.join(here, 'generated/textpaths.json'), JSON.stringify(out));
console.log('bytes', fs.statSync(path.join(here, 'generated/textpaths.json')).size);
console.log(out.hi_noto.glyphs[0].d.slice(0, 120));

// ---- naive opentype.js layout (no shaping: one glyph per code point, cmap order) for the shaping comparison still ----
import opentype from 'opentype.js';
const naive = {};
for (const it of items.filter((i) => ['hi_noto', 'gu_noto', 'hi_kalam', 'gu_mukta'].includes(i.key))) {
  const font = opentype.parse(fs.readFileSync(fonts[it.font]).buffer.slice(0));
  const t = Date.now();
  const gl = font.stringToGlyphs(it.text);
  let x = 0;
  const d = gl.map((g) => { const p = g.getPath(x, 0, font.unitsPerEm).toPathData(2); x += g.advanceWidth; return p; }).join('');
  naive[it.key] = {upem: font.unitsPerEm, width: x, d, glyphCount: gl.length};
  console.log('naive', it.key, gl.length, 'glyphs for', [...it.text].length, 'codepoints', Date.now() - t, 'ms');
}
fs.writeFileSync(path.join(here, 'generated/naive-opentype.json'), JSON.stringify(naive));
