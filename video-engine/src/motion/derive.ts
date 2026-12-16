// Decides which cartoon demonstration a catalogue scene can be drawn as, from the scene's own words (template, parameters, animation beats). Pure and
// deterministic; nothing here names a chapter. A scene no rule recognises returns null and keeps its catalogue layout (Hybrid) - it is never forced into
// a wrong cartoon.
import {miniKindFor, type MiniKind} from './mini.ts';
import {deriveLineMotion, type LineMotion} from './line.ts';
import {deriveFamily} from './family.ts';
import type {StorySpec} from './StoryScene.tsx';
import type {GuideCard, GuideLayout} from './GuideScene.tsx';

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
  | {kind: 'story'; story: StorySpec}
  | {kind: 'guide'; layout: GuideLayout; cards: GuideCard[]; headings: string[]; formula: string | null; numbered: boolean}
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

export function deriveMotionPlan(s: MotionSceneInput, opts: {guideFallback?: boolean} = {}): MotionPlan | null {
  const story = readStory(s.params.story);
  if (story) return {kind: 'story', story};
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
  if (m) return {kind: 'journey', motion: m};
  return opts.guideFallback === true ? deriveGuide(s) : null;
}

const STAGE_KINDS = ['village', 'terrace', 'wedding', 'kashi', 'courtyard', 'home'];
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A story spec carried in the scene's parameters, or null when it is missing or malformed (then the scene is judged by the other rules, never half-drawn). */
export function readStory(v: unknown): StorySpec | null {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  if (!o || !STAGE_KINDS.includes(str(o.stage)) || !Array.isArray(o.cast) || !Array.isArray(o.moments)) return null;
  const cast = o.cast.filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && str((c as Record<string, unknown>).id) !== '' && str((c as Record<string, unknown>).look) !== '' && isNum((c as Record<string, unknown>).x));
  const moments = o.moments.filter((m): m is Record<string, unknown> => !!m && typeof m === 'object' && Number.isInteger((m as Record<string, unknown>).at) && ((m as Record<string, unknown>).at as number) >= 1);
  if (cast.length === 0 || cast.length !== o.cast.length || moments.length === 0 || moments.length !== o.moments.length) return null;
  return {stage: str(o.stage) as StorySpec['stage'], cast: cast as unknown as StorySpec['cast'], props: Array.isArray(o.props) ? (o.props as StorySpec['props']) : [], moments: moments as unknown as StorySpec['moments']};
}

const TONES: GuideCard['tone'][] = ['indigo', 'teal', 'amber', 'green', 'red', 'indigo'];
const card = (head: string, text: string, i: number, col?: 0 | 1): GuideCard => ({head, text, tone: TONES[i % TONES.length], ...(col === undefined ? {} : {col})});
const pairs = (v: unknown): {label: string; note: string}[] => (Array.isArray(v) ? v : []).map((t) => (t && typeof t === 'object' ? {label: str((t as Record<string, unknown>).label), note: str((t as Record<string, unknown>).note)} : {label: str(t), note: ''})).filter((t) => t.label !== '');
const sideOf = (v: unknown): {heading: string; items: string[]} | null => {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  const items = o ? list(o.items) : [];
  return o && str(o.heading).trim() !== '' && items.length > 0 ? {heading: str(o.heading).trim(), items} : null;
};

/** The cards a taught idea is drawn as when no demonstration fits it (only used when the manifest asks for it): the scene's own lists, nothing invented. */
export function deriveGuide(s: MotionSceneInput): MotionPlan | null {
  const p = s.params, plan = (layout: GuideLayout, cards: GuideCard[], extra: Partial<{headings: string[]; formula: string | null; numbered: boolean}> = {}): MotionPlan | null =>
    cards.length === 0 ? null : {kind: 'guide', layout, cards: cards.slice(0, 8), headings: extra.headings ?? [], formula: extra.formula ?? null, numbered: extra.numbered ?? false};
  switch (s.template) {
    case 'process_flow': case 'cycle': return plan('list', list(p.steps).map((t, i) => card('', t, i)), {numbered: true});
    case 'timeline': return plan('list', pairs(p.events).map((e, i) => card(e.label, e.note, i)), {numbered: true});
    case 'labeled_diagram': return plan('list', pairs(p.parts).map((e, i) => card(e.label, e.note, i)), {numbered: true});
    case 'animated_illustration': return plan('list', pairs(p.items).map((e, i) => card(e.label, e.note, i)), {numbered: true});
    case 'equation_walkthrough': return str(p.expression).trim() === '' ? null : plan('formula', pairs(p.terms).map((e, i) => card(e.label, e.note, i)), {formula: str(p.expression).trim()});
    case 'comparison': {
      const l = sideOf(p.left), r = sideOf(p.right);
      return l && r ? plan('columns', [...l.items.map((t, i) => card('', t, 0, 0)), ...r.items.map((t, i) => card('', t, 1, 1))], {headings: [l.heading, r.heading]}) : null;
    }
    case 'real_life_example': return plan('list', [card('The situation', str(p.scenario), 0), card('The idea', str(p.connects_to), 1)].filter((c) => c.text.trim() !== ''));
    case 'misconception_fix': return plan('list', [{...card('A common idea', str(p.wrong), 4), tone: 'red' as const}, {...card('Why it is tempting', str(p.why_tempting), 2), tone: 'amber' as const}, {...card('The right idea', str(p.right), 3), tone: 'green' as const}].filter((c) => c.text.trim() !== ''));
    case 'concept_intro': return plan('banner', [card('', str(p.question), 0), ...(str(p.hook).trim() ? [card('', str(p.hook), 1)] : [])].filter((c) => c.text.trim() !== ''));
    case 'cause_effect': return str(p.cause).trim() === '' ? null : plan('list', [{...card('Cause', str(p.cause), 2), tone: 'amber' as const}, ...list(p.effects).map((t, i) => card('Effect', t, i))]);
    default: return null;
  }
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
