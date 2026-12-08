// Merges the generated specs with the prepared narration data into one self-contained file per scene (data/v2/scene.<id>.json).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const d = JSON.parse(fs.readFileSync(path.join(root, 'data/v2/scenes.json'), 'utf8'));
const seq = process.argv.includes('--sequence') ? process.argv[process.argv.indexOf('--sequence') + 1].split(',') : null;
// Engine rule (not model output): the model answered "fade" for every scene, so the engine picks the opening by what changes from the previous scene in the video:
// same environment -> fade, new environment -> iris, new environment with a live simulation -> wipe.
const envOf = (id) => JSON.parse(fs.readFileSync(path.join(root, 'data/v2/specs', `${id}.spec.json`), 'utf8'));
let n = 0;
for (const s of d.scenes) {
  const f = path.join(root, 'data/v2/specs', `${s.id}.spec.json`);
  if (!fs.existsSync(f)) { console.log(s.id, 'no valid spec yet'); continue; }
  const sp = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (seq && seq.includes(s.id)) { const i = seq.indexOf(s.id); const prev = i ? envOf(seq[i - 1]) : null; sp.transition = !prev || prev.env === sp.env ? 'fade' : sp.objects.some((o) => o.type === 'sim') ? 'wipe' : 'iris'; }
  const out = {id: s.id, title: s.title, durationInFrames: s.durationInFrames, sentences: s.sentences.map((x) => ({id: x.id, text: x.text, start: x.start, end: x.end, intent: x.intent, words: x.words})), amp: s.amp, zcr: s.zcr, cues: s.cues, spec: sp};
  fs.writeFileSync(path.join(root, `data/v2/scene.${s.id}.json`), JSON.stringify(out));
  n++;
}
console.log(`built ${n} scene files`);
