// Subject-agnostic lexicon: maps words found in the approved plan/narration to the reviewed props, shapes, simulations and environments the
// renderer already has. It reads text, never chapter ids, so any Standard/Subject/Chapter gets the same treatment.
import {stem} from './input.ts';
import type {ColorName} from '../types.ts';

type PropRule = {prop: string; variant?: string; words: string[]};
const PROP_RULES: PropRule[] = [
  {prop: 'cricket_ball', variant: 'real', words: ['cricket', 'six', 'bat', 'boundary', 'bowler', 'wicket']},
  {prop: 'football', words: ['football', 'soccer', 'goal', 'kick', 'ball', 'sport', 'game', 'match']},
  {prop: 'car', variant: 'full', words: ['car', 'vehicle', 'bus', 'truck', 'motor', 'road', 'traffic', 'engine', 'wheel']},
  {prop: 'plane', words: ['plane', 'aircraft', 'aeroplane', 'flight', 'airport', 'pilot', 'fly']},
  {prop: 'tree', words: ['tree', 'forest', 'wood', 'plant', 'crop', 'agriculture', 'garden', 'seed', 'forestry']},
  {prop: 'leaf', words: ['leaf', 'leaves', 'photosynthesis', 'chlorophyll', 'chloroplast', 'plastid', 'stomata']},
  {prop: 'atom', variant: 'shells', words: ['atom', 'molecule', 'electron', 'proton', 'neutron', 'particle', 'element', 'chemical']},
  {prop: 'cell', variant: 'animal', words: ['cell', 'cells', 'organelle', 'cytoplasm', 'membrane', 'tissue', 'organism', 'dna', 'mitochondria', 'unicellular', 'multicellular']},
  {prop: 'microscope', words: ['microscope', 'microscopic', 'magnified', 'specimen']},
  {prop: 'magnet', words: ['magnet', 'magnetic', 'magnetism', 'attract', 'repel']},
  {prop: 'bulb', words: ['bulb', 'lamp', 'electric', 'electrical', 'circuit', 'battery', 'glow']},
  {prop: 'balance', words: ['balance', 'weigh', 'weight', 'mass', 'kilogram', 'gram']},
  {prop: 'ruler', words: ['ruler', 'measure', 'measurement', 'measuring', 'length', 'metre', 'meter', 'centimetre', 'distance']},
  {prop: 'planet', variant: 'earth', words: ['planet', 'earth', 'globe', 'world', 'continent', 'map', 'geography', 'latitude', 'ocean', 'country', 'nation', 'climate', 'environment', 'global']},
  {prop: 'sun', words: ['sun', 'solar', 'sunlight', 'star', 'daylight', 'light', 'radiation', 'energy']},
  {prop: 'cloud', variant: 'rain', words: ['cloud', 'rain', 'weather', 'monsoon', 'forecast', 'storm', 'atmosphere', 'precipitation']},
  {prop: 'flask', variant: 'liquid', words: ['flask', 'experiment', 'reaction', 'acid', 'solution', 'laboratory', 'lab', 'beaker', 'osmosis', 'diffusion', 'mixture', 'test']},
  {prop: 'magnifier', words: ['magnifier', 'observe', 'observation', 'investigate', 'examine', 'inspect', 'microscope', 'evidence', 'magnification', 'lens', 'discover', 'discovery', 'study']},
  {prop: 'compass', words: ['compass', 'direction', 'navigate', 'navigation', 'explore', 'exploration', 'voyage', 'route']},
  {prop: 'thermometer', words: ['thermometer', 'temperature', 'hot', 'cold', 'heat', 'fever', 'degree']},
  {prop: 'house', words: ['house', 'home', 'village', 'city', 'settlement', 'building', 'shelter', 'town', 'urban', 'rural', 'architecture', 'palace', 'fort']},
  {prop: 'book', words: ['book', 'textbook', 'read', 'story', 'law', 'constitution', 'rule', 'history', 'record', 'chronicle', 'document', 'theory', 'definition', 'writing', 'literature', 'poem', 'sutra', 'scripture']},
  {prop: 'clock', words: ['clock', 'time', 'hour', 'minute', 'second', 'speed', 'duration', 'period', 'era', 'century', 'schedule', 'age']},
  {prop: 'sack', words: ['sack', 'rice', 'grain', 'wheat', 'food', 'cereal', 'farmer', 'harvest', 'trade', 'market', 'goods', 'merchant', 'economy', 'price']},
  {prop: 'drop', words: ['drop', 'water', 'river', 'flood', 'liquid', 'lake', 'sea', 'irrigation', 'moisture']},
  {prop: 'phone', words: ['phone', 'smartphone', 'mobile', 'technology', 'device', 'digital', 'internet', 'computer', 'machine', 'robot', 'communication']},
  {prop: 'person', variant: 'kid', words: ['person', 'people', 'student', 'family', 'child', 'citizen', 'society', 'community', 'scientist', 'teacher', 'human', 'worker', 'king', 'ruler', 'leader']},
  {prop: 'dam', words: ['dam', 'reservoir', 'electricity', 'hydro', 'canal']},
];
const PROP_INDEX = new Map<string, PropRule[]>();
for (const r of PROP_RULES) for (const w of r.words) { const k = stem(w); PROP_INDEX.set(k, [...(PROP_INDEX.get(k) ?? []), r]); }

export type PropPick = {prop: string; variant?: string; score: number};
/** Best prop for a text: a prop keyword scores 1, title/first-words count more. `used` lets callers prefer a variety of props. */
export function propFor(text: string, used: Set<string> = new Set()): PropPick | null {
  const score = new Map<PropRule, number>();
  const ws = (text.toLowerCase().match(/[a-z]+/g) ?? []);
  ws.forEach((w, i) => { for (const r of PROP_INDEX.get(stem(w)) ?? []) score.set(r, (score.get(r) ?? 0) + 1 + (i < 3 ? 0.5 : 0)); });
  let best: PropPick | null = null;
  for (const [r, s] of score) {
    const adj = s - (used.has(r.prop) ? 0.6 : 0);
    if (adj > 0 && (!best || adj > best.score)) best = {prop: r.prop, variant: r.variant, score: adj};
  }
  return best;
}
/** Every distinct prop a text mentions, strongest first (used to ground extra objects in the narration). */
export function propsMentioned(text: string): PropPick[] {
  const score = new Map<string, PropPick>();
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) for (const r of PROP_INDEX.get(stem(w)) ?? []) {
    const p = score.get(r.prop);
    score.set(r.prop, {prop: r.prop, variant: r.variant, score: (p?.score ?? 0) + 1});
  }
  return [...score.values()].sort((a, b) => b.score - a.score);
}

const SHAPE_WORDS: Record<string, string> = {circle: 'disc', disc: 'disc', ring: 'torus', sphere: 'sphere', ball: 'sphere', cube: 'cube', square: 'cube', rectangle: 'cube', box: 'cube', cylinder: 'cylinder', cone: 'cone', triangle: 'pyramid', pyramid: 'pyramid', angle: 'cone', polygon: 'pyramid', capsule: 'capsule'};
const SHAPE_CYCLE = ['sphere', 'cube', 'cylinder', 'cone', 'torus', 'capsule', 'pyramid', 'disc'];
export const PALETTE: ColorName[] = ['indigo', 'teal', 'amber', 'green', 'purple', 'pink', 'sky', 'red'];
export function shapeFor(text: string, i: number): string {
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) if (SHAPE_WORDS[w]) return SHAPE_WORDS[w];
  return SHAPE_CYCLE[i % SHAPE_CYCLE.length];
}

export type SimPick = {sim: string; params: Record<string, number>; body?: string};
/** A real simulation when the text is about a physical mechanism one of the reviewed simulations computes honestly. */
export function simFor(text: string): SimPick | null {
  const t = text.toLowerCase();
  if (/\b(chaos|chaotic|uncertain\w*|unpredictab\w*|forecast\w*|butterfly)\b/.test(t)) return {sim: 'ensemble', params: {n: 7, spread: 0.01, speed: 1.2}};
  if (/\b(air resistance|drag|free fall|falls?|falling|dropped?|gravity)\b/.test(t) && !/\b(thrown|throw|kick|trajectory|projectile|six)\b/.test(t)) return {sim: 'fall', params: {height: 4.5, drag: /air resistance|drag/.test(t) ? 0.6 : 0, slow: 0.45}};
  if (/\b(thrown|throw|kick\w*|trajectory|projectile|fly|flies|flight|six|launch\w*|shoot\w*|hit)\b/.test(t)) return {sim: 'projectile', params: {speed: 24, angle: 42, drag: /air resistance|drag/.test(t) ? 0.3 : 0, drag2: -1, slow: 0.6}, body: /cricket|six|bat/.test(t) ? 'cricket_ball' : 'football'};
  if (/\b(pendulum|swing\w*|oscillat\w*)\b/.test(t)) return {sim: 'pendulum', params: {length: 3, amp: 35}};
  if (/\b(orbit\w*|revolv\w*|satellite|moon)\b/.test(t)) return {sim: 'orbit', params: {radius: 5, period: 8}};
  return null;
}

/** Environments that suit a motif; the compiler takes the first one that differs from the previous scene. */
export const ENV_FOR: Record<string, string[]> = {
  hook: ['daylight', 'studio', 'night'], radial: ['studio', 'blueprint', 'daylight'], anatomy: ['blueprint', 'lab', 'studio'], simplify: ['studio', 'blueprint', 'lab'],
  sort: ['studio', 'lab', 'blueprint'], compare: ['studio', 'daylight', 'blueprint'], misconception: ['studio', 'night', 'blueprint'], scenario: ['daylight', 'studio', 'night'],
  equation: ['blueprint', 'lab', 'night'], timeline: ['night', 'blueprint', 'daylight'], process: ['blueprint', 'lab', 'studio'], cycle: ['daylight', 'blueprint', 'night'],
  cause: ['lab', 'blueprint', 'daylight'], quiz: ['studio', 'night', 'blueprint'], graph: ['blueprint', 'night', 'lab'], experiment: ['lab', 'daylight', 'studio'], recap: ['night', 'studio', 'blueprint'],
};

export function curveFrom(text: string): number[] {
  const t = text.toLowerCase();
  const seg = (a: number, b: number, n: number) => Array.from({length: n}, (_, i) => a + ((b - a) * (i + 1)) / n);
  const parts: number[][] = [];
  const phases = t.split(/\bthen\b|,|;|\bbefore\b|\bafter\b|\bwhile\b/).map((s) => s.trim()).filter(Boolean);
  let level = 12;
  for (const p of phases.length ? phases : [t]) {
    const up = /(rise|increas|grow|steep|climb|exponential|higher|more|accelerat)/.test(p), down = /(fall|decreas|declin|drop|lower|less|decay|shrink)/.test(p), flat = /(flat|steady|constant|low|stable|same)/.test(p);
    const steep = /(steep|sharp|rapid|exponential|sudden)/.test(p);
    const next = up ? Math.min(92, level + (steep ? 55 : 28)) : down ? Math.max(8, level - (steep ? 50 : 26)) : flat ? level : level + 10;
    parts.push(seg(level, next, Math.max(3, Math.round(12 / Math.max(1, phases.length)))));
    level = next;
  }
  const out = [12, ...parts.flat()];
  return out.slice(0, 20).map((v) => Math.round(Math.min(100, Math.max(0, v))));
}
