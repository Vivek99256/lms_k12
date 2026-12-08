// A tiny real cinematic_science job for the recovery tests: two 3-second lab scenes (one beaker each), a quiet tone as narration with word
// timings, built into a manifest by the real science-manifest.mjs. Usage: node scripts/recovery-fixture.mjs <dir>  -> <dir>/build/manifest.json
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {findTool} from './encode.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function buildFixture(dir, {scenes = 2, seconds = 3} = {}) {
  const specs = path.join(dir, 'specs'), audio = path.join(dir, 'audio'), build = path.join(dir, 'build');
  fs.mkdirSync(specs, {recursive: true}); fs.mkdirSync(audio, {recursive: true});
  const ffmpeg = findTool(root, 'ffmpeg');
  const ids = [];
  for (let i = 1; i <= scenes; i++) {
    const id = `r${i}`; ids.push(id);
    const text = 'Glass beakers hold the mixture.';
    const words = text.replace('.', '').split(' ');
    const step = (seconds - 0.6) / words.length;
    const sentence = {text, start: 0.2, end: 0.2 + step * words.length, words: words.map((w, k) => ({word: w, start: 0.2 + k * step, end: 0.2 + (k + 1) * step - 0.03}))};
    fs.writeFileSync(path.join(audio, `${id}.json`), JSON.stringify({seconds, sentences: [sentence]}));
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${300 + i * 110}:sample_rate=48000:duration=${seconds}`, '-af', 'volume=0.2', '-ac', '1', path.join(audio, `${id}.wav`)]);
    fs.writeFileSync(path.join(specs, `${id}.json`), JSON.stringify({
      version: 1, scene: id,
      shots: [{
        id: 'only', start: {s: 1}, env: 'lab',
        objects: [{id: 'b', kind: 'beaker', pos: [-0.75, 0, 0.3], medium: i % 2 ? 'sugar_solution' : 'milk_colloid', fill: 0.6}],
        processes: [],
        camera: [{at: {s: 1}, pos: [-0.6, 1.1, 2.6], look: [-0.75, 0.42, 0.3], fov: 32}, {at: {s: 1, w: 'mixture'}, pos: [-0.5, 1.0, 2.3], look: [-0.75, 0.42, 0.3], fov: 32, dur: 1.2}],
        labels: [{text: 'Beaker', at: {s: 1, w: 'beakers'}, anchor: [-0.75, 0.78, 0.3]}],
      }],
    }));
  }
  execFileSync(process.execPath, [path.join(root, 'scripts/science-manifest.mjs'), '--specs', specs, '--audio', audio, '--scenes', ids.join(','), '--out', build], {stdio: 'pipe'});
  return {manifest: path.join(build, 'manifest.json'), publicDir: path.join(build, 'public'), audioDir: path.join(build, 'public', 'audio'), ids};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(buildFixture(process.argv[2])));
}
