import opentype from 'opentype.js';
import fs from 'node:fs';
const load = (p) => opentype.parse(fs.readFileSync(p).buffer.slice(0));
const f = (n) => 'spikes/phase0/fonts-spike/' + n;
const cases = [['Kalam', f('Kalam-Regular.ttf'), 'परिमेय संख्या'], ['NotoDeva', f('NotoSansDevanagari-VF.ttf'), 'परिमेय संख्या'], ['NotoGuj', f('NotoSansGujarati-VF.ttf'), 'સંમેય સંખ્યા'], ['Caveat', 'public/fonts/Caveat.ttf', '-3/4 × { 2/3 + (-5/6) } = 1/8']];
for (const [n, p, t] of cases) {
  const font = load(p);
  const gl = font.stringToGlyphs(t);
  console.log(n, 'codepoints', [...t].length, 'glyphs', gl.length, 'GSUB', !!font.tables.gsub, 'GPOS', !!font.tables.gpos, 'fvar', !!font.tables.fvar);
  console.log('  ', gl.map((g) => g.name).join(' '));
  console.log('   advance sum', gl.reduce((a, g) => a + g.advanceWidth, 0), 'upm', font.unitsPerEm);
}
