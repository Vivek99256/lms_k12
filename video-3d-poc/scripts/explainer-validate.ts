// node --import tsx scripts/explainer-validate.ts data/explainer/poc.spec.json data/explainer/poc.timeline.json
// Validates a storyboard against the asset registry and narration timeline; exits 1 on errors. Also prints the missing-asset report.
import fs from 'node:fs';
import {buildRegistry} from '../src/explainer/libraries';
import {validateSpec} from '../src/explainer/engine/validate';
import {sceneWindows} from '../src/explainer/engine/timing';
import type {ExplainerSpec, Timeline} from '../src/explainer/engine/types';

const [specFile, timelineFile] = process.argv.slice(2);
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8')) as ExplainerSpec;
const tl = JSON.parse(fs.readFileSync(timelineFile, 'utf8')) as Timeline;
const reg = buildRegistry();
const rep = validateSpec(spec, tl, reg);
console.log(JSON.stringify(rep.stats));
for (const i of rep.issues) console.log(`${i.severity.toUpperCase().padEnd(7)} ${i.scene}/${i.where}: ${i.message}`);
if (rep.missing.length) console.log('MISSING ASSETS', JSON.stringify(rep.missing));
for (const w of sceneWindows(spec, tl)) console.log(`${w.spec.id.padEnd(9)} frames ${w.start}-${w.end} (${((w.end - w.start) / spec.fps).toFixed(1)} s) ${w.spec.renderer}`);
process.exit(rep.ok ? 0 : 1);
