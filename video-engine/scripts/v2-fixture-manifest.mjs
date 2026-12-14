// Turns a v2 fixture (a SceneV2 plus narration lines with seconds, see scripts/v2-fixtures/) into a manifest for scripts/render.mjs.
//   node scripts/v2-fixture-manifest.mjs scripts/v2-fixtures/composite-en.json out-manifest.json
import fs from 'node:fs';
import {fixtureToManifest} from './v2-lib.mjs';

const [src, dest] = process.argv.slice(2);
if (!src || !dest) { console.error('usage: node scripts/v2-fixture-manifest.mjs <fixture.json> <manifest.json>'); process.exit(2); }
const m = fixtureToManifest(JSON.parse(fs.readFileSync(src, 'utf8')));
fs.writeFileSync(dest, JSON.stringify(m));
console.log(`${m.scenes.length} scene(s), ${m.scenes.reduce((a, s) => a + s.durationInFrames, 0)} frames -> ${dest}`);
