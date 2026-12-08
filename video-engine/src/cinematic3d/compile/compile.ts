// The deterministic scene compiler: approved plan scene + narration timings + chapter concepts -> validated v2 spec. No model call, no
// randomness (everything derives from the input), no chapter-specific code. Reports every fallback and every automatic fix.
import type {CamKey, Cover, SceneSpec2} from '../types.ts';
import {ENVS} from '../types.ts';
import {validate, type Ctx} from '../validate2.ts';
import {autofix} from './autofix.ts';
import {Builder, type UnitOutcome} from './builder.ts';
import {buildCamera, buildGuide, deriveFocus, emphasise, ensureOpening, rhythm} from './choreo.ts';
import {buildEvidence, verifySpec, type Claim, type TraceItem, type Violation} from './evidence.ts';
import {contentWords, keyPhrase, overlapScore, shorten, tokens, type SceneIn} from './input.ts';
import {ENV_FOR} from './lexicon.ts';
import {optimiseCamera} from './camopt.ts';
import * as M from './motifs.ts';

type Dict = Record<string, unknown>;
const S = (v: unknown) => (typeof v === 'string' ? v : '');
const L = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : S((x as Dict)?.label) || S((x as Dict)?.name))).filter(Boolean) : []);
const PR = (v: unknown): {label: string; note: string}[] => (Array.isArray(v) ? v.map((x) => ({label: typeof x === 'string' ? x : S((x as Dict)?.label), note: S((x as Dict)?.note)})).filter((x) => x.label) : []);
const side = (v: unknown) => ({heading: S((v as Dict)?.heading), items: L((v as Dict)?.items)});

export type CompileOptions = {prevEnv?: string; prevAngle?: string; first?: boolean};
export type Fallback = {level: 'derived-units' | 'generic-motif'; reason: string};
export type SceneReport = {id: string; template: string; motif: string; env: string; units: UnitOutcome[]; fallbacks: Fallback[]; fixes: string[]; violations: Violation[]; notes: string[]; ms: number; timingEstimated: boolean; sync: {word: number; sentence: number}; objects: number; events: number; cameraKeys: number; guideKeys: number};
export type CompileResult = {spec: SceneSpec2 | null; errors: string[]; trace: TraceItem[]; claims: Claim[]; report: SceneReport; starts: number[]};

/** Content units for scenes whose plan params are missing or too thin: key points, on-screen text, concept names, then narration phrases. */
function derive(sc: SceneIn, n: number): {label: string; note: string}[] {
  const src = [...sc.keyPoints, ...sc.onScreenText, ...sc.concepts.map((c) => c.name), ...sc.sentences.map((s) => keyPhrase(s.text))];
  const seen = new Set<string>(); const out: {label: string; note: string}[] = [];
  for (const t of src) { const k = tokens(t).join(' '); if (!k || seen.has(k)) continue; seen.add(k); out.push({label: shorten(t, 28, 5), note: ''}); if (out.length >= n) break; }
  return out;
}

function runMotif(b: Builder): string {
  const sc = b.sc, p = sc.params, src = 'params';
  const fb = (level: 'derived-units' | 'generic-motif', reason: string) => b.fallbacks.push({level, reason});
  const generic = (reason: string) => {
    fb('generic-motif', reason);
    const items = derive(sc, 5);
    M.radial(b, {hub: sc.title, hubText: `${sc.title} ${sc.sentences[0]?.text ?? ''}`, items, src: 'derived'});
    return 'radial';
  };
  switch (sc.template) {
    case 'concept_intro': M.hook(b, S(p.question) || sc.title, S(p.hook), src); M.enrich(b, 2); return 'hook';
    case 'animated_illustration': {
      let items = PR(p.items);
      if (items.length < 2) { items = derive(sc, 4); fb('derived-units', 'the plan gave fewer than 2 items'); }
      M.radial(b, {hub: S(p.subject) || sc.title, hubText: `${S(p.subject)} ${sc.title}`, items, src: `${src}.items`}); return 'radial';
    }
    case 'labeled_diagram': {
      let parts = PR(p.parts);
      if (parts.length < 2) { parts = derive(sc, 4); fb('derived-units', 'the plan gave fewer than 2 parts'); }
      M.radial(b, {hub: S(p.subject) || sc.title, hubText: `${S(p.subject)} ${sc.title}`, items: parts, hubSize: 2.0, itemSize: 0.95, rMin: 3.0, spin: true, src: `${src}.parts`}); return 'anatomy';
    }
    case 'model_simplification': {
      const real = S(p.real_thing) || sc.title; let rm = L(p.details_removed), kp = L(p.details_kept);
      if (!rm.length) { rm = derive(sc, 3).map((x) => x.label); fb('derived-units', 'no details_removed in the plan'); }
      M.simplify(b, real, rm, kp.length ? kp : rm.slice(0, 1), src); return 'simplify';
    }
    case 'whiteboard_sort': {
      const keep = L(p.keep), ign = L(p.ignore);
      if (!keep.length && !ign.length) return generic('whiteboard_sort without keep/ignore items');
      M.sort(b, keep, ign, S(p.question), src); return 'sort';
    }
    case 'comparison': {
      const l = side(p.left), r = side(p.right);
      if (l.items.length + r.items.length < 2) return generic('comparison without items');
      M.compare(b, l, r, src); return 'compare';
    }
    case 'misconception_fix': {
      if (!S(p.wrong) || !S(p.right)) return generic('misconception without wrong/right ideas');
      M.misconception(b, S(p.wrong), S(p.why_tempting) || S(p.wrong), S(p.right), src); return 'misconception';
    }
    case 'real_life_example': { M.scenario(b, S(p.scenario) || sc.title, S(p.connects_to) || sc.title, src); M.enrich(b, 1); return 'scenario'; }
    case 'equation_walkthrough': {
      if (!S(p.expression)) return generic('equation without an expression');
      M.equation(b, S(p.expression), PR(p.terms), src); return 'equation';
    }
    case 'timeline': case 'process_flow': case 'cycle': {
      let steps = sc.template === 'timeline' ? PR(p.events) : L(p.steps).map((s) => ({label: s, note: ''}));
      if (steps.length < 2) { steps = derive(sc, 4); fb('derived-units', `the plan gave fewer than 2 ${sc.template === 'timeline' ? 'events' : 'steps'}`); }
      M.chain(b, {steps, ring: sc.template === 'cycle', traveller: sc.template === 'timeline' ? 'person' : 'token', src: `${src}.${sc.template === 'timeline' ? 'events' : 'steps'}`});
      return sc.template === 'timeline' ? 'timeline' : sc.template === 'cycle' ? 'cycle' : 'process';
    }
    case 'cause_effect': {
      const ef = L(p.effects);
      if (!S(p.cause) || !ef.length) return generic('cause_effect without a cause or effects');
      M.causeEffect(b, S(p.cause), ef, src); return 'cause';
    }
    case 'knowledge_check': {
      const o = L(p.options);
      if (o.length < 2) return generic('knowledge_check with fewer than 2 options');
      M.quiz(b, S(p.question) || sc.title, o, Number(p.answer_index) || 0, src); return 'quiz';
    }
    case 'graph_trend': M.graph(b, S(p.x_label), S(p.y_label), S(p.shape) || sc.description, src); return 'graph';
    case 'experiment_demo': {
      let su = L(p.setup);
      if (!su.length) { su = derive(sc, 2).map((x) => x.label); fb('derived-units', 'no setup items in the plan'); }
      M.experiment(b, su, S(p.observe) || sc.title, S(p.conclusion) || sc.title, src); M.enrich(b, 1); return 'experiment';
    }
    case 'recap': {
      let pts = L(p.points);
      if (pts.length < 2) { pts = derive(sc, 6).map((x) => x.label); fb('derived-units', 'no recap points in the plan'); }
      M.recap(b, pts, src); return 'recap';
    }
    default: return generic(`template "${sc.template}" has no dedicated motif`);
  }
}

function covers(b: Builder): Cover[] {
  const out: Cover[] = [];
  const text = new Map<string, string>();
  for (const o of b.objs) text.set(o.id, `${o.label ?? ''} ${o.prop ?? ''} ${o.shape ?? ''}`);
  for (const c of b.claims) for (const id of c.objects) text.set(id, `${text.get(id) ?? ''} ${c.depicts}`);
  for (const c of b.sc.concepts) {
    const ct = new Set(tokens(`${c.name} ${c.name} ${(c.definition ?? '').slice(0, 160)}`));
    const scored = b.objs.filter((o) => o.type !== 'arrow').map((o) => ({id: o.id, s: overlapScore(tokens(text.get(o.id) ?? ''), ct)})).sort((x, y) => y.s - x.s);
    let ids = scored.filter((x) => x.s > 0).slice(0, 3).map((x) => x.id);
    let bestS = 1, bestV = -1;
    b.sc.sentences.forEach((s, i) => { const v = overlapScore(tokens(s.text), ct); if (v > bestV) { bestV = v; bestS = i + 1; } });
    if (!ids.length) ids = (b.focus.get(bestS) ?? []).slice(0, 2);
    if (!ids.length) ids = [b.objs[0].id];
    out.push({concept: c.name, objects: ids, at: b.A(bestS, 0.3)});
  }
  return out;
}

export function compileScene(sc: SceneIn, opt: CompileOptions = {}): CompileResult {
  const t0 = performance.now();
  const ev = buildEvidence(sc);
  const b = new Builder(sc, ev);
  b.motif = runMotif(b);
  ensureOpening(b);
  deriveFocus(b);
  emphasise(b);
  rhythm(b);
  const envs = ENV_FOR[b.motif] ?? ['studio'];
  const simPhysical = b.objs.some((o) => o.type === 'sim' && (o.sim === 'projectile' || o.sim === 'fall'));
  const allowed = simPhysical ? ['daylight', 'lab', 'studio'] : Object.keys(ENVS);
  // The director may pick the setting (a name from the list only); a physical simulation still needs a ground it can fall or fly over.
  const hintedEnv = sc.direct?.env && allowed.includes(sc.direct.env) ? sc.direct.env : undefined;
  const env = hintedEnv ?? (simPhysical ? ['daylight', 'lab', 'studio'] : envs).find((e) => e !== opt.prevEnv) ?? envs[0];
  let spec: SceneSpec2 = {
    version: 2, idea: `${b.motif}: ${shorten(sc.title, 120)}`.slice(0, 160), env, transition: 'fade', objects: b.objs, camera: buildCamera(b, opt.prevAngle),
    guide: buildGuide(b, !!opt.first), events: b.evs.slice(0, 90), covers: covers(b),
  };
  const ctx: Ctx = {sentenceStarts: b.starts, durationSeconds: sc.durationSec, concepts: sc.concepts.map((c) => c.name)};
  let r = validate(spec, ctx);
  if (r.spec) { const o = optimiseCamera(r.spec, b.starts, sc.durationSec, opt.prevAngle); spec = o.spec; r = validate(spec, ctx); b.notes.push(...o.notes); }
  const fixes: string[] = [];
  for (let pass = 0; pass < 4 && r.errors.length; pass++) {
    const f = autofix(spec, ctx, r.errors);
    spec = f.spec; fixes.push(...f.fixes);
    r = validate(spec, ctx);
  }
  let violations = r.spec ? verifySpec(r.spec, ev) : [];
  if (r.spec && violations.length) {
    // a label that is not in the sources is removed, never invented around
    for (const v of violations) { const o = r.spec.objects.find((x) => x.id === v.object); if (o) { delete (o as Record<string, unknown>)[v.field]; fixes.push(`removed unsupported ${v.field} on ${v.object}`); } }
    r = validate(r.spec, ctx);
    violations = r.spec ? verifySpec(r.spec, ev) : violations;
  }
  const out = r.spec ?? null;
  return {
    spec: out, errors: r.errors, trace: b.trace.filter((t) => out?.objects.some((o) => o.id === t.object && o[t.field] === t.text)), claims: b.claims, starts: b.starts,
    report: {id: sc.id, template: sc.template, motif: b.motif, env, units: b.units, fallbacks: b.fallbacks, fixes, violations, notes: b.notes, ms: +(performance.now() - t0).toFixed(1), timingEstimated: sc.timingEstimated, sync: b.sync,
      objects: out?.objects.length ?? 0, events: out?.events.length ?? 0, cameraKeys: out?.camera.length ?? 0, guideKeys: out?.guide.length ?? 0},
  };
}

/** Compiles a whole chapter: scene order matters only for variety (environment, camera angle, opening guide wave). */
export function compileChapter(scenes: SceneIn[]): CompileResult[] {
  const res: CompileResult[] = [];
  let prevEnv: string | undefined, prevAngle: string | undefined;
  scenes.forEach((sc, i) => {
    const r = compileScene(sc, {prevEnv, prevAngle, first: i === 0});
    res.push(r);
    prevEnv = r.report.env; prevAngle = r.spec?.camera[r.spec.camera.length - 1]?.angle;
  });
  return res;
}

