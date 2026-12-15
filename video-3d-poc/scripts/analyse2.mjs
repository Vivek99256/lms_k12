// Variety / coverage / text-load analysis of the automatically generated specs, compared with the production template video of the same chapter.
//   node scripts/analyse2.mjs [--prod <production dir>]
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const prod = args[args.indexOf('--prod') + 1] || 'c:/vivek work/next_lms_erp/storage/app/video-generation/1/1';
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/v2/scenes.json'), 'utf8'));
const sb = JSON.parse(fs.readFileSync(path.join(root, 'data/v2/storyboard.json'), 'utf8'));
const pm = JSON.parse(fs.readFileSync(path.join(prod, 'manifest.json'), 'utf8'));

const specs = data.scenes.map((s) => ({id: s.id, dur: s.durationInFrames / 30, spec: JSON.parse(fs.readFileSync(path.join(root, 'data/v2/specs', `${s.id}.spec.json`), 'utf8')), concepts: s.concepts}));
const count = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});
const sig = (sp) => {
  const set = new Set([`env:${sp.env}`]);
  for (const o of sp.objects) { set.add(`t:${o.type}`); if (o.prop) set.add(`p:${o.prop}${o.variant ? '/' + o.variant : ''}`); if (o.shape) set.add(`s:${o.shape}`); if (o.sim) set.add(`sim:${o.sim}`); if (o.chart) set.add(`ch:${o.chart}`); }
  for (const c of sp.camera) { set.add(`ca:${c.angle}`); set.add(`cd:${c.dist}`); }
  for (const g of sp.guide) set.add(`g:${g.pose}`);
  for (const e of sp.events) set.add(`e:${e.do}`);
  return set;
};
const jac = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i); };
const sigs = specs.map((s) => sig(s.spec));
const sims = [];
for (let i = 0; i < sigs.length; i++) for (let j = i + 1; j < sigs.length; j++) sims.push({a: specs[i].id, b: specs[j].id, j: jac(sigs[i], sigs[j])});
const meanSim = sims.reduce((a, x) => a + x.j, 0) / sims.length;
const top = [...sims].sort((a, b) => b.j - a.j).slice(0, 3);
// the production video: scenes are filled into 17 fixed templates; two scenes of one template look the same apart from their text
const tmpl = count(pm.scenes.map((s) => s.template));
const sameTemplatePairs = Object.values(tmpl).reduce((a, n) => a + (n * (n - 1)) / 2, 0);
const allPairs = (pm.scenes.length * (pm.scenes.length - 1)) / 2;

const props = count(specs.flatMap((s) => s.spec.objects.filter((o) => o.prop).map((o) => o.prop)));
const sh = count(specs.flatMap((s) => s.spec.objects.filter((o) => o.shape).map((o) => o.shape)));
const labelWords = (sp) => sp.objects.flatMap((o) => [o.label, o.xLabel, o.yLabel]).filter(Boolean).join(' ').split(/\s+/).filter(Boolean).length;
const prodWords = pm.scenes.map((s) => (s.onScreenText ?? []).join(' ').split(/\s+/).filter(Boolean).length);
const mins = specs.reduce((a, s) => a + s.dur, 0) / 60;
const out = {
  scenes: specs.length,
  environments: count(specs.map((s) => s.spec.env)),
  transitions: count(specs.map((s) => s.spec.transition)),
  distinctProps: Object.keys(props).length, propUse: props, shapeUse: sh,
  simsUsed: count(specs.flatMap((s) => s.spec.objects.filter((o) => o.type === 'sim').map((o) => o.sim))),
  objectTypes: count(specs.flatMap((s) => s.spec.objects.map((o) => o.type))),
  cameraAngles: count(specs.flatMap((s) => s.spec.camera.map((c) => c.angle))), cameraDist: count(specs.flatMap((s) => s.spec.camera.map((c) => c.dist))), cameraMoves: count(specs.flatMap((s) => s.spec.camera.map((c) => c.move ?? 'ease'))),
  guidePoses: count(specs.flatMap((s) => s.spec.guide.map((g) => g.pose))), guideEmotes: count(specs.flatMap((s) => s.spec.guide.map((g) => g.emote ?? 'neutral'))),
  scenesWithGuide: specs.filter((s) => s.spec.guide.length).length,
  meanPairwiseSimilarity: +meanSim.toFixed(3), mostSimilarPairs: top.map((t) => `${t.a}/${t.b} ${t.j.toFixed(2)}`),
  production: {distinctTemplates: Object.keys(tmpl).length, sameTemplatePairsPct: +((100 * sameTemplatePairs) / allPairs).toFixed(1), templates: tmpl, meanOnScreenWords: +(prodWords.reduce((a, b) => a + b, 0) / prodWords.length).toFixed(1)},
  onScreenWordsPerScene: {mean: +(specs.reduce((a, s) => a + labelWords(s.spec), 0) / specs.length).toFixed(1), max: Math.max(...specs.map((s) => labelWords(s.spec)))},
  coverage: {conceptsInScenes: specs.reduce((a, s) => a + s.concepts.length, 0), conceptsCovered: specs.reduce((a, s) => a + s.concepts.filter((c) => s.spec.covers.some((v) => v.concept === c.name)).length, 0)},
  perMinute: {events: +(specs.reduce((a, s) => a + s.spec.events.length, 0) / mins).toFixed(1), cameraKeys: +(specs.reduce((a, s) => a + s.spec.camera.length, 0) / mins).toFixed(1), guideKeys: +(specs.reduce((a, s) => a + s.spec.guide.length, 0) / mins).toFixed(1), reveals: +(specs.reduce((a, s) => a + s.spec.objects.filter((o) => o.show).length, 0) / mins).toFixed(1)},
  storyboardVsSpec: {envFollowed: specs.filter((s) => sb.scenes.find((x) => x.id === s.id)?.env === s.spec.env).length, simFollowed: specs.filter((s) => { const e = sb.scenes.find((x) => x.id === s.id); return (e?.sim ?? null) === (s.spec.objects.find((o) => o.type === 'sim')?.sim ?? null); }).length},
};
fs.writeFileSync(path.join(root, 'data/v2/analysis.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
