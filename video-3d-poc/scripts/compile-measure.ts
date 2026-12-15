// Phase B measurement: compile every scene of an exported plan (no model call, no render) and report quality, motion, evidence and timing.
//   node --import tsx scripts/compile-measure.ts <plan.json> [timings.json]
// plan.json comes from gen/export_plan.php (read-only). timings.json is optional (cached TTS word timings); without it timings are estimated.
import fs from 'node:fs';
import {compileChapter} from '../src/v2/compile/compile';
import {conceptsFromBrief, sceneFromPlan} from '../src/v2/compile/input';
import {framing, motion, onScreenWords, variety} from '../src/v2/compile/measure';

const [planPath, timingsPath] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(planPath, 'utf8'));
const timings: Record<string, unknown> = {};
if (timingsPath) for (const s of JSON.parse(fs.readFileSync(timingsPath, 'utf8')).scenes) timings[s.id] = s;
const concepts = conceptsFromBrief(d.brief);
const t0 = performance.now();
const scenes = d.plan.scenes.map((p: Record<string, unknown>) => sceneFromPlan(p, concepts, timings[String(p.id)] as never));
const results = compileChapter(scenes);
const ms = performance.now() - t0;

const rows = results.map((r, i) => {
  const m = r.spec ? motion(r.spec, r.starts, scenes[i].durationSec) : null;
  return {id: r.report.id, template: r.report.template, motif: r.report.motif, ok: !!r.spec, errors: r.errors.length, fixes: r.report.fixes.length, fallbacks: r.report.fallbacks.length, viol: r.report.violations.length, obj: r.report.objects, ev: r.report.events, cam: r.report.cameraKeys, gd: r.report.guideKeys, words: r.spec ? onScreenWords(r.spec) : 0, static: m ? +m.staticPct.toFixed(0) : null, sContent: m ? +m.staticContentPct.toFixed(0) : null, still: m?.longestStill ?? null, dur: +scenes[i].durationSec.toFixed(0), ms: r.report.ms};
});
console.table(rows);
const ok = results.filter((r) => r.spec);
const ms2 = ok.map((r, i) => motion(r.spec!, r.starts, scenes[results.indexOf(r)].durationSec));
const totalDur = scenes.reduce((a: number, s: {durationSec: number}) => a + s.durationSec, 0);
const out = {
  scenes: results.length, compiledValid: ok.length, firstTryValid: results.filter((r) => r.report.fixes.length === 0 && r.spec).length, modelCalls: 0, compileMsTotal: +ms.toFixed(0),
  fallbackScenes: results.filter((r) => r.report.fallbacks.length).map((r) => ({id: r.report.id, template: r.report.template, why: r.report.fallbacks.map((f) => f.reason)})),
  evidenceViolations: results.flatMap((r) => r.report.violations.map((v) => ({scene: r.report.id, ...v}))),
  staticContentPairsPct: +(ms2.reduce((a, m) => a + m.staticContentPct * m.samples, 0) / ms2.reduce((a, m) => a + m.samples, 0)).toFixed(1),
  staticPairsPct: +(ms2.reduce((a, m) => a + m.staticPct * m.samples, 0) / ms2.reduce((a, m) => a + m.samples, 0)).toFixed(1),
  framing: (() => { const fr = ok.map((r) => framing(r.spec!, r.starts, scenes[results.indexOf(r)].durationSec)); return {meanOutOfFramePct: +(fr.reduce((a, x) => a + x.outOfFramePct, 0) / fr.length).toFixed(1), meanOverlapPct: +(fr.reduce((a, x) => a + x.overlapPct, 0) / fr.length).toFixed(1), worst: ok.map((r, i) => ({id: r.report.id, off: +fr[i].outOfFramePct.toFixed(0), overlap: +fr[i].overlapPct.toFixed(0)})).filter((x) => x.off > 12 || x.overlap > 20)}; })(),
  longestStillSec: Math.max(...ms2.map((m) => m.longestStill)),
  eventsPerMin: +(ms2.reduce((a, m) => a + m.events, 0) / (totalDur / 60)).toFixed(1), cameraKeysPerMin: +(ms2.reduce((a, m) => a + m.cameraKeys, 0) / (totalDur / 60)).toFixed(1),
  meanWordsOnScreen: +(rows.reduce((a: number, r: {words: number}) => a + r.words, 0) / rows.length).toFixed(1),
  revealsOnSpokenWord: `${results.reduce((a, r) => a + r.report.sync.word, 0)}/${results.reduce((a, r) => a + r.report.sync.word + r.report.sync.sentence, 0)}`,
  visualClaims: results.reduce((a, r) => a + r.claims.length, 0),
  conceptsCovered: `${ok.reduce((a, r) => a + r.spec!.covers.length, 0)}/${scenes.reduce((a: number, s: {concepts: unknown[]}) => a + s.concepts.length, 0)}`,
  variety: variety(ok.map((r) => r.spec!)), timingEstimatedScenes: scenes.filter((s: {timingEstimated: boolean}) => s.timingEstimated).length,
  autoFixes: results.flatMap((r) => r.report.fixes.map((f) => `${r.report.id}: ${f}`)),
};
console.log(JSON.stringify(out, null, 1));
for (const r of results) if (!r.spec) console.log(r.report.id, 'ERRORS', r.errors.slice(0, 4));
