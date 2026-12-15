// Builds a cartoon_motion_experimental manifest from one or more scenes of a finished chapter manifest (their real sentence timings, plan beats and cached voice-over).
//   node scripts/motion-manifest.mjs --manifest <chapter manifest.json> --scene s5[,s7,s15] --public <dir with audio/sN.wav> --out m.json
// With --copy-audio <dir> the scenes' audio files are copied under <dir>/audio so the render can use <dir> as its public folder.
// The coach's mouth follows the loudness of the real narration (analyseWav), so speech and picture stay locked. Nothing here is chapter specific.
import fs from 'node:fs';
import path from 'node:path';
import {analyseWav} from './direct.mjs';

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const [manifestPath, sceneArg, pub, out] = [flag('--manifest'), flag('--scene'), flag('--public'), flag('--out')];
const copyTo = flag('--copy-audio'), transitions = args.includes('--transitions');
if (!manifestPath || !sceneArg || !pub || !out) { console.error('ERROR --manifest, --scene, --public and --out are required'); process.exit(1); }
const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const offsets = new Map();
let acc = 0;
for (const s of m.scenes) { offsets.set(s.id, acc); acc += s.durationInFrames; }
const ids = sceneArg.split(',').map((s) => s.trim()).filter(Boolean);
const scenes = [], cues = [];
let at = 0;
for (const id of ids) {
  const scene = m.scenes.find((s) => s.id === id);
  if (!scene) { console.error(`ERROR scene ${id} not found`); process.exit(1); }
  const offset = offsets.get(id);
  for (const c of m.cues) if (c.startFrame >= offset && c.endFrame <= offset + scene.durationInFrames + 2) cues.push({...c, startFrame: c.startFrame - offset + at, endFrame: c.endFrame - offset + at});
  const {amp} = analyseWav(scene.audio ? path.join(pub, scene.audio) : null, scene.durationInFrames, m.fps);
  if (copyTo && scene.audio) { fs.mkdirSync(path.join(copyTo, path.dirname(scene.audio)), {recursive: true}); fs.copyFileSync(path.join(pub, scene.audio), path.join(copyTo, scene.audio)); }
  scenes.push({id: scene.id, title: scene.title, template: scene.template, durationInFrames: scene.durationInFrames, audio: scene.audio, params: scene.params ?? {}, onScreenText: scene.onScreenText ?? [], sentences: (scene.sentences ?? []).map((s) => ({startFrame: s.startFrame, endFrame: s.endFrame})), beats: scene.beats, amp});
  at += scene.durationInFrames;
}
fs.writeFileSync(out, JSON.stringify({fps: m.fps, width: m.width, height: m.height, visualStyle: 'cartoon_motion_experimental', captions: true, transitions, cues, scenes}));
console.log(`OK scenes=${scenes.map((s) => s.id).join(',')} frames=${at} cues=${cues.length}`);
