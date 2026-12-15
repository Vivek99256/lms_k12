// Scene builder: the small, safe API every motif uses. It owns ids, anchors, label budget, evidence trace and sentence binding, so motifs
// only decide WHAT is shown and WHEN, never how it is validated.
import type {Anchor, ColorName, Ev, Obj, V3} from '../types.ts';
import {LIMITS, PROPS} from '../types.ts';
import {overlapScore, shorten, tokens, unitKey, type SceneIn} from './input.ts';
import type {Claim, Evidence, TraceItem} from './evidence.ts';
import {propFor, type PropPick} from './lexicon.ts';

/** What became of one content unit: the director table shows these, so the model only judges units the compiler really drew. */
export type UnitOutcome = {key: string; text: string; became: string; hinted: boolean};

/** A director choice is used only if it names a prop (and variant) from the renderer's own list; anything else is ignored. */
export function hintedProp(value: string | undefined): PropPick | null | undefined {
  if (value === undefined) return undefined;
  if (value === 'none') return null;
  const [prop, variant] = value.split(':');
  const def = PROPS[prop];
  if (!def || (variant !== undefined && !def.variants.includes(variant))) return undefined;
  return {prop, variant: variant ?? def.variants[0], score: 9};
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export class Builder {
  objs: Obj[] = []; evs: Ev[] = []; trace: TraceItem[] = []; claims: Claim[] = []; notes: string[] = [];
  focus = new Map<number, string[]>();
  usedProps = new Set<string>();
  units: UnitOutcome[] = [];
  fallbacks: {level: "derived-units" | "generic-motif"; reason: string}[] = [];
  motif = '';
  sync = {word: 0, sentence: 0};
  readonly starts: number[];
  private used = new Set<string>();
  private labelsLeft = LIMITS.labels; private wordsLeft = 24; private expect = 1;
  readonly sc: SceneIn; readonly evidence: Evidence;
  constructor(sc: SceneIn, evidence: Evidence) { this.sc = sc; this.evidence = evidence; this.starts = sc.sentences.map((s) => s.start); }

  get S() { return this.sc.sentences.length; }
  /** Unique, validator-safe id. */
  id(base: string): string {
    const b = base.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+/, '').slice(0, 18) || 'o';
    let id = b, n = 2;
    while (this.used.has(id)) id = `${b}${n++}`.slice(0, 24);
    this.used.add(id);
    return id;
  }
  /** Anchor inside sentence s (1-based; 0 = scene start), kept inside the scene. */
  A(s: number, dt = 0.12): Anchor {
    const sc = Math.max(0, Math.min(this.S, Math.round(s)));
    const base = sc === 0 ? 0 : this.starts[sc - 1];
    const t = Math.min(base + dt, this.sc.durationSec - 0.3);
    return {s: sc, dt: r2(Math.max(sc === 0 ? 0 : -0.0, t - base))};
  }
  /** Anchor on a spoken phrase: the sentence's word timing, so the visual lands with the word. */
  W(s: number, phrase: string): Anchor | null {
    const sent = this.sc.sentences[s - 1];
    if (!sent) return null;
    const want = tokens(phrase);
    if (!want.length) return null;
    const ws = sent.words.map((w) => tokens(w.word)[0] ?? '');
    for (let i = 0; i + want.length <= ws.length; i++) if (want.every((t, k) => ws[i + k] === t)) return this.A(s, sent.words[i].start - sent.start + 0.02);
    const first = ws.findIndex((w) => w === want[0]);
    return first >= 0 ? this.A(s, sent.words[first].start - sent.start + 0.02) : null;
  }
  tOf(a: Anchor) { return (a.s === 0 ? 0 : this.starts[a.s - 1]) + (a.dt ?? 0); }

  /** The prop for a content unit: the director's choice when it gave a valid one ("none" keeps the unit abstract), else the keyword table. */
  pickProp(text: string): (PropPick & {hinted: boolean}) | null {
    const h = hintedProp(this.sc.direct?.props?.[unitKey(text)]);
    if (h === null) return null;
    if (h) return {...h, hinted: true};
    const p = propFor(text, this.usedProps);
    return p ? {...p, hinted: false} : null;
  }
  /** Records what a unit became (prop name or shape) for the report and the director table. */
  unit(text: string, o: Obj, hinted = false): void {
    this.units.push({key: unitKey(text), text: shorten(text, 60, 10), became: o.type === 'prop' ? `${o.prop}${o.variant ? ':' + o.variant : ''}` : `shape:${o.shape}`, hinted});
  }

  add(o: Obj): Obj { this.objs.push(o); return o; }
  get(id: string) { return this.objs.find((o) => o.id === id); }

  planLabels(n: number) { this.expect = Math.max(1, n); }
  /** Puts a source phrase on an object as a short label, within the on-screen text budget; records where it came from. */
  lbl(o: Obj, text: string | undefined, source: string, field: 'label' | 'xLabel' | 'yLabel' = 'label', opts: {maxWords?: number; max?: number} = {}): void {
    if (!text || !text.trim()) return;
    if (field === 'label' && this.labelsLeft <= 0) return;
    const cap = Math.max(1, Math.min(opts.maxWords ?? 5, Math.floor(this.wordsLeft / Math.max(1, Math.min(this.expect, this.labelsLeft)))));
    const t = shorten(text, opts.max ?? (field === 'label' ? LIMITS.labelChars : 20), cap);
    if (!t) return;
    o[field] = t;
    this.trace.push({object: o.id, field, text: t, source});
    this.labelsLeft--; this.expect = Math.max(1, this.expect - 1); this.wordsLeft -= t.split(/\s+/).length;
  }

  /** Reveals an object during sentence s (or on a spoken phrase). */
  show(o: Obj, s: number, phrase?: string, dt = 0.15): Obj { const w = phrase ? this.W(s, phrase) : null; o.show = w ?? this.A(s, dt); if (w) this.sync.word++; else this.sync.sentence++; return o; }
  ev(s: number, target: string, action: Ev['do'] | string, extra: Partial<Ev> = {}, dt = 0.2, phrase?: string): void {
    const at = (phrase ? this.W(s, phrase) : null) ?? this.A(s, dt);
    this.evs.push({at, target, do: action, ...extra} as Ev);
  }
  focusOn(s: number, ...ids: string[]) { this.focus.set(s, ids); }
  claim(sentence: number, depicts: string, objects: string[]) { this.claims.push({sentence, quote: this.sc.sentences[sentence - 1]?.text ?? '', depicts, objects}); }

  /**
   * Binds ordered content units (steps, items, events) to sentences by word overlap with the narration and the plan's own animation cues.
   * Order is kept (units appear in the order they are spoken); with enough sentences each unit gets its own sentence.
   */
  bind(units: string[]): number[] {
    const n = units.length, m = this.S;
    if (!n) return [];
    if (!m) return units.map(() => 0);
    const sent = this.sc.sentences.map((s, j) => new Set(tokens(s.text + ' ' + this.sc.actions.filter((a) => a.at_sentence === j + 1).map((a) => a.action).join(' '))));
    const score = (i: number, j: number) => overlapScore(tokens(units[i]), sent[j]) * 1.0 - Math.abs(j - (i + 0.5) * (m / n) + 0.5) * 0.12;
    const strict = n <= m;
    const NEG = -1e9;
    const dp: number[][] = Array.from({length: n}, () => new Array(m).fill(NEG));
    const from: number[][] = Array.from({length: n}, () => new Array(m).fill(-1));
    for (let j = 0; j < m; j++) dp[0][j] = score(0, j);
    for (let i = 1; i < n; i++) for (let j = 0; j < m; j++) {
      let best = NEG, bj = -1;
      for (let k = 0; k <= (strict ? j - 1 : j); k++) if (dp[i - 1][k] > best) { best = dp[i - 1][k]; bj = k; }
      if (bj >= 0) { dp[i][j] = best + score(i, j); from[i][j] = bj; }
    }
    let j = 0, best = NEG;
    for (let k = 0; k < m; k++) if (dp[n - 1][k] > best) { best = dp[n - 1][k]; j = k; }
    const out = new Array<number>(n);
    for (let i = n - 1; i >= 0; i--) { out[i] = j + 1; j = from[i][j]; if (j < 0 && i > 0) j = 0; }
    return out;
  }
}

// ---- layout solver ------------------------------------------------------------------------------------------------------------------------
export type Pt = [number, number];
/** n x-positions centred on cx, no closer than `gap`, squeezed into `width` when there is room. */
export function rowXs(n: number, width: number, gap: number, cx = 0): number[] {
  if (n <= 1) return [cx];
  const sp = Math.max(gap, Math.min(width / (n - 1), 4.2));
  return Array.from({length: n}, (_, i) => r2(cx + (i - (n - 1) / 2) * sp));
}
/** Ring on the ground plane (flattened in depth so the front stays readable), chord never below `gap`. */
export function ringPts(n: number, gap: number, cx = 0, cz = 0, rMin = 2.6, flat = 0.75): {pts: Pt[]; R: number} {
  const R = Math.max(rMin, (n * gap) / (2 * Math.PI) * 1.15);
  const pts = Array.from({length: n}, (_, i) => { const a = Math.PI + (i / n) * Math.PI * 2 - Math.PI / 2; return [r2(cx + Math.cos(a) * R), r2(cz + Math.sin(a) * R * flat)] as Pt; });
  return {pts, R};
}
export const clampStage = (p: V3): V3 => [Math.max(-LIMITS.x, Math.min(LIMITS.x, p[0])), Math.max(0, Math.min(LIMITS.yMax, p[1])), Math.max(LIMITS.zMin, Math.min(LIMITS.zMax, p[2]))];
export const col = (i: number, list: ColorName[]): ColorName => list[i % list.length];
