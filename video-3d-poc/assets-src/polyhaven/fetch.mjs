// Downloads CC0 assets from Poly Haven (https://polyhaven.com/license) and records them in LICENCES.md.
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.resolve(here, '..', '..', 'public', 'hq');
const jobs = [
  {id: 'small_empty_room_1', kind: 'hdri', res: '1k', dest: 'env'},
  {id: 'laminate_floor_02', kind: 'tex', res: '1k', dest: 'tex'},
  {id: 'beige_wall_001', kind: 'tex', res: '1k', dest: 'tex'},
  {id: 'wood_table_001', kind: 'tex', res: '1k', dest: 'tex'},
];
const lic = [];
for (const j of jobs) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${j.id}`)).json();
  const info = await (await fetch(`https://api.polyhaven.com/info/${j.id}`)).json();
  const picks = j.kind === 'hdri' ? [['hdri', 'hdr']] : [['Diffuse', 'jpg'], ['nor_gl', 'jpg'], ['Rough', 'jpg']];
  for (const [map, fmt] of picks) {
    const u = files[map]?.[j.res]?.[fmt]?.url; if (!u) { console.log('missing', j.id, map); continue; }
    const out = path.join(pub, j.dest, `${j.id}_${map}.${fmt}`);
    fs.writeFileSync(out, Buffer.from(await (await fetch(u)).arrayBuffer())); console.log('saved', out, fs.statSync(out).size);
  }
  lic.push(`- ${j.id} (${j.kind}, ${j.res}) — Poly Haven, CC0 1.0, authors: ${(Object.keys(info.authors || {})).join(', ')} — https://polyhaven.com/a/${j.id}`);
}
fs.writeFileSync(path.join(here, 'LICENCES.md'), `# Poly Haven assets (CC0 1.0, https://polyhaven.com/license)\n\n${lic.join('\n')}\n`);
