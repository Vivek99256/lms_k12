// Decides which cartoon demonstration a catalogue scene can be drawn as, from the scene's own words (template, parameters, animation beats). Pure and
// deterministic; nothing here names a chapter. A scene no rule recognises returns null and keeps its catalogue layout (Hybrid) - it is never forced into
// a wrong cartoon.
import {miniKindFor, type MiniKind} from './mini.ts';
import {deriveLineMotion, type LineMotion} from './line.ts';
import {deriveFamily} from './family.ts';

export type GraphSpec = {mode: 'build' | 'position' | 'velocity'; xLabel: string; yLabel: string; shape: string; steps: string[]};
export type MotionPlan =
  | {kind: 'journey'; motion: LineMotion}
  | {kind: 'braking'}
  | {kind: 'trip'; vehicle: string; distance: number; unit: string; hours: number; timeText: string}
  | {kind: 'graph'; graph: GraphSpec}
  | {kind: 'falling'; g: number; items: string[]}
  | {kind: 'circle'; radius: number | null; unit: string}
  | {kind: 'quiz'; question: string; options: string[]; answerIndex: number; mini: MiniKind | null}
  | {kind: 'recap'; points: string[]; minis: (MiniKind | null)[]}
  | {kind: 'equation'; rows: string[]; terms: {label: string; note: string}[]; demo: EquationDemo}
  | {kind: 'labeled'; subject: string; parts: {label: string; note: string}[]; direction: string; distance: number; unit: string}
  | {kind: 'comparison'; left: SideSpec; right: SideSpec}
  | {kind: 'numberline'; items: {label: string; note: string}[]; clock: {from: number; to: number} | null; marker: {value: number; unit: string} | null}
  | {kind: 'model'; real: string; removed: string[]; kept: string[]; overlay: string | null; jet: string[]; formula: {lhs: string; num: string; den: string} | null; unit: string | null; note: string | null}
  | {kind: 'cause'; cause: string; effects: string[]; overlay: string | null; graphNote: string | null}
  | {kind: 'sort'; question: string; keep: string[]; ignore: string[]; equation: string | null; proportion: string | null; stopLabel: string | null};
export type SideSpec = {heading: string; items: string[]};
export type EquationDemo = {kind: 'speedup'; u: number; v: number; a: number | null; t: number | null} | {kind: 'brake'} | null;

export type MotionSceneInput = {template: string; title: string; params: Record<string, unknown>; beats: string[]; texts: string[]};

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter((x) => x.trim() !== '') : []);

const VEHICLE = /\b(truck|car|bus|train|bike|bicycle|cycle|van|vehicle|tempo|scooter)\b/i;
const TRIP = new RegExp(`${VEHICLE.source}[^.]*?(\\d+(?:[.,]\\d+)?)\\s*(km|kilomet(?:re|er)s?|m|met(?:re|er)s?)\\b[^.]*?(\\d+(?:[.,]\\d+)?)\\s*(hours?|hrs?|h|minutes?|mins?|seconds?|secs?|s)\\b`, 'i');
const FORWARD = /\b(forward|forwards|ahead|onward)\b/i;
const MOVE_WORD = /\b(run|walk|move|moves|moving|travel|go|goes|drive|cycle|ride|swim|return|back)\b/i;

const toHours = (n: number, unit: string): number => (/^h/i.test(unit) ? n : /^m/i.test(unit) ? n / 60 : n / 3600);

/** "Animate 10m forward and 10m back" becomes two clauses; a clause with a distance and "forward" but no verb gets one, so deriveLineMotion reads it. */
function clauses(beats: string[]): string[] {
  return beats.flatMap((b) => b.split(/\band\b|[,;]/i)).map((c) => c.trim()).filter(Boolean).map((c) => (FORWARD.test(c) && !MOVE_WORD.test(c) ? `move ${c}` : c));
}

export function deriveMotionPlan(s: MotionSceneInput): MotionPlan | null {
  const setup = list(s.params.setup);
  if (setup.length > 0) {
    const m = deriveLineMotion(setup);
    if (m) return {kind: 'journey', motion: m};
  }
  const steps = list(s.params.steps);
  if (s.template === 'knowledge_check') {
    const options = list(s.params.options), a = Number(s.params.answer_index);
    if (str(s.params.question).trim() !== '' && options.length >= 2 && Number.isInteger(a) && a >= 0 && a < options.length) return {kind: 'quiz', question: str(s.params.question).trim(), options, answerIndex: a, mini: miniKindFor([str(s.params.question), ...options, ...s.beats, ...s.texts].join(' '))};
  }
  if (s.template === 'recap' && list(s.params.points).length >= 2) return {kind: 'recap', points: list(s.params.points), minis: list(s.params.points).map((p) => miniKindFor(p))};
  if (s.template === 'graph_trend') {
    const y = str(s.params.y_label).toLowerCase();
    return {kind: 'graph', graph: {mode: /veloc|speed/.test(y) ? 'velocity' : 'position', xLabel: str(s.params.x_label) || 'Time', yLabel: str(s.params.y_label) || 'Position', shape: str(s.params.shape), steps: []}};
  }
  if (s.template === 'process_flow' && steps.length >= 3 && /\b(axis|axes|plot|graph)\b/i.test(steps.join(' '))) {
    return {kind: 'graph', graph: {mode: 'build', xLabel: 'Time (s)', yLabel: 'Position (m)', shape: '', steps}};
  }
  if (s.template === 'equation_walkthrough' && str(s.params.expression).trim() !== '') {
    const eq = deriveEquation(s); // an equation scene that is really a measured walk (no terms, no demo) stays a journey
    if (eq.terms.length > 0 || eq.demo) return eq;
  }
  const fam = deriveFamily(s);
  if (fam) return fam;
  const trip = TRIP.exec(str(s.params.scenario));
  if (trip) {
    const unit = /^k/i.test(trip[3]) ? 'km' : 'm';
    return {kind: 'trip', vehicle: trip[1].toLowerCase(), distance: Number(trip[2].replace(',', '.')), unit, hours: toHours(Number(trip[4].replace(',', '.')), trip[5]), timeText: `${trip[4]} ${/^h/i.test(trip[5]) ? 'h' : trip[5]}`};
  }
  const words = [s.title, ...s.texts, ...s.beats, ...Object.values(s.params).map((v) => (Array.isArray(v) ? v.join(' ') : str(v)))].join(' ');
  const special = deriveFallingOrCircle(s, words);
  if (special) return special;
  if (/\bbrak\w*|\bstopping distance/i.test(words) && VEHICLE.test(words)) return {kind: 'braking'};
  const m = deriveLineMotion(clauses(s.beats));
  return m ? {kind: 'journey', motion: m} : null;
}

const num = (v: string) => Number(v.replace(',', '.'));

function deriveEquation(s: MotionSceneInput): Extract<MotionPlan, {kind: 'equation'}> {
  const rows = str(s.params.expression).split(/\s*&\s*/).map((r) => r.trim()).filter(Boolean);
  const terms = (Array.isArray(s.params.terms) ? s.params.terms : []).map((t) => (t && typeof t === 'object' ? {label: str((t as Record<string, unknown>).label), note: str((t as Record<string, unknown>).note)} : {label: str(t), note: ''})).filter((t) => t.label !== '');
  const text = [...s.beats, ...s.texts].join(' ; ');
  const range = /from\s+(-?\d+(?:[.,]\d+)?)\s*m\/s\s+to\s+(-?\d+(?:[.,]\d+)?)\s*m\/s/i.exec(text);
  if (range) {
    const calc = /\(\s*(-?\d+(?:[.,]\d+)?)\s*[×x*]\s*(\d+(?:[.,]\d+)?)\s*\)/.exec(text);
    return {kind: 'equation', rows, terms, demo: {kind: 'speedup', u: num(range[1]), v: num(range[2]), a: calc ? num(calc[1]) : null, t: calc ? num(calc[2]) : null}};
  }
  return {kind: 'equation', rows, terms, demo: /\bbrak\w*|\bslow\w* down/i.test(text) && VEHICLE.test(text) ? {kind: 'brake'} : null};
}

/** Free fall (something released under gravity, with g stated) and circular motion (a circle with a radius or circumference). */
function deriveFallingOrCircle(s: MotionSceneInput, words: string): MotionPlan | null {
  if (/\b(free fall|falling|dropped|released)\b/i.test(words) && /\bgravity\b|\bg\s*=|9\.8/i.test(words)) {
    const g = /(\d+(?:[.,]\d+)?)\s*(?:m\/s²|m\/s\^2|metres per second squared|meters per second squared)/i.exec(words);
    const items = (Array.isArray(s.params.items) ? s.params.items : []).map((i) => (i && typeof i === 'object' ? str((i as Record<string, unknown>).label) : str(i))).filter(Boolean);
    return {kind: 'falling', g: g ? num(g[1]) : 9.8, items};
  }
  if (/\b(circumference|radius)\b|2\s*\*?\s*(?:π|pi)\s*\*?\s*R\b/i.test(words) && /\b(circle|circular|circumference)\b/i.test(words)) {
    const r = /\bR\s*(?:=|equals)\s*(\d+(?:[.,]\d+)?)\s*(m|km|cm)?\b/i.exec(words);
    return {kind: 'circle', radius: r ? num(r[1]) : null, unit: r?.[2] ?? 'm'};
  }
  return null;
}
