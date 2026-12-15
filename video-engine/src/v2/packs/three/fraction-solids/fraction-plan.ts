// Pure planning and per-frame solving for three.fraction_solids. Everything the viewer sees (how many parts, which are shaded, what moves where, which
// fraction is written) is derived here from integers with exact arithmetic; the renderer only draws what `solveFrame` returns.
import type {Issue} from '../../../types.ts';
import {WHOLES, explodeOffset, explodedExtents, halfExtents, slotMove, type Whole} from './geometry.ts';
import {cmpFrac, gcd, lcm, reduceFrac, type Frac} from '../lib/rational.ts';
import {lerp, type V3} from '../lib/vec.ts';

export type FracOp = 'show' | 'compare' | 'add' | 'subtract' | 'equivalent';
export const FRAC_OPS: FracOp[] = ['show', 'compare', 'add', 'subtract', 'equivalent'];
export const MAX_PARTS = 24;

export type FractionParams = {
  whole?: Whole;
  parts: number;
  shaded: number;
  second?: {whole?: Whole; parts: number; shaded?: number};
  operation?: FracOp;
  /** Re-slice unlike denominators into a common number of parts before combining or comparing (default true). */
  commonParts?: boolean;
  /** Put the parts back together at the end (default true). */
  join?: boolean;
};

export type ObjPlan = {
  whole: Whole;
  /** Parts at the start and the end of the re-slice (equal when nothing is re-sliced). */
  n0: number; n1: number;
  /** Fine granularity: lcm(n0, n1). Pieces are numbered 0..L-1. */
  L: number;
  /** Shaded parts in the n0 grouping, and the same amount counted in the fine pieces. */
  k0: number; kL: number;
  accent: number;
};
export type Phase = 'enter' | 'split' | 'shade' | 'reslice' | 'move' | 'join';
export type Plan = {
  op: FracOp;
  objs: ObjPlan[];
  /** Fractions written under the objects, as exact integers. */
  frac: Frac[];
  /** Result of add / subtract in the common denominator. */
  result: Frac | null;
  relation: '<' | '=' | '>' | null;
  moves: boolean;
  reslices: boolean;
  join: boolean;
  /** Default start (ms) and length of each phase when no cue is given: phases run one after another. */
  defaults: Record<Phase, {at: number; ms: number}>;
  total: number;
};

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export function verifyFractions(params: FractionParams): Issue[] {
  const out: Issue[] = [];
  const e = (path: string, message: string) => out.push({path, message, level: 'error'});
  const op = params.operation ?? 'show';
  if (!FRAC_OPS.includes(op)) e('operation', `must be one of ${FRAC_OPS.join(', ')}`);
  if (params.whole && !WHOLES.includes(params.whole)) e('whole', `must be one of ${WHOLES.join(', ')}`);
  if (!isInt(params.parts) || params.parts < 1 || params.parts > MAX_PARTS) e('parts', `must be a whole number from 1 to ${MAX_PARTS}`);
  if (!isInt(params.shaded) || params.shaded < 0) e('shaded', 'must be a whole number, 0 or more');
  else if (isInt(params.parts) && params.shaded > params.parts) e('shaded', 'cannot be more than the number of parts');
  const s = params.second;
  if (op !== 'show' && !s) e('second', `the "${op}" operation needs a second object`);
  if (s) {
    if (s.whole && !WHOLES.includes(s.whole)) e('second.whole', `must be one of ${WHOLES.join(', ')}`);
    if (!isInt(s.parts) || s.parts < 1 || s.parts > MAX_PARTS) e('second.parts', `must be a whole number from 1 to ${MAX_PARTS}`);
    else if (s.shaded !== undefined && (!isInt(s.shaded) || s.shaded < 0 || s.shaded > s.parts)) e('second.shaded', 'must be a whole number from 0 to the number of parts');
    if (out.length === 0) {
      const n = params.parts, k = params.shaded, m = s.parts;
      if ((op === 'add' || op === 'subtract') && (s.whole ?? params.whole ?? 'bar') !== (params.whole ?? 'bar')) e('second.whole', `"${op}" needs both objects to be the same kind of whole`);
      if (op === 'equivalent') {
        if ((k * m) % n !== 0) e('second.parts', `${k}/${n} cannot be written with ${m} equal parts: ${k} x ${m} must be divisible by ${n}`);
        if (m % n !== 0 && n % m !== 0) e('second.parts', `${m} must be a multiple or a factor of ${n} so the cuts line up`);
        if (s.shaded !== undefined && n * s.shaded !== k * m) e('second.shaded', `${s.shaded}/${m} is not equal to ${k}/${n}`);
      }
      if (op === 'add' || op === 'subtract') {
        const l = s.shaded ?? 0, L = lcm(n, m);
        const a = k * (L / n), b = l * (L / m);
        if (L > MAX_PARTS * 2) e('second.parts', `${n} and ${m} need ${L} common parts: too many to draw`);
        if (op === 'add' && a + b > L) e('second.shaded', `the sum ${a + b}/${L} is more than one whole: use fewer shaded parts`);
        if (op === 'subtract' && b > a) e('second.shaded', `cannot take ${l}/${m} away from ${k}/${n}: it is more than is there`);
      }
    }
  }
  return out;
}

export function planFractions(params: FractionParams): Plan {
  const issues = verifyFractions(params);
  if (issues.length) throw new Error(`Invalid fraction_solids parameters: ${issues.map((i) => `${i.path} ${i.message}`).join('; ')}`);
  const op = params.operation ?? 'show';
  const whole = params.whole ?? 'bar';
  const s = params.second;
  const n = params.parts, k = params.shaded;
  const common = params.commonParts !== false;
  const objs: ObjPlan[] = [];
  let reslices = false;
  const mk = (w: Whole, n0: number, n1: number, k0: number, accent: number): ObjPlan => {
    const L = lcm(n0, n1);
    return {whole: w, n0, n1, L, k0, kL: (k0 * L) / n0, accent};
  };
  if (op === 'show') objs.push(mk(whole, n, n, k, 0));
  else if (op === 'equivalent') { objs.push(mk(whole, n, s!.parts, k, 0)); reslices = s!.parts !== n; }
  else {
    const m = s!.parts, l = s!.shaded ?? 0, w2 = s!.whole ?? whole;
    const L = lcm(n, m), unlike = n !== m && common;
    objs.push(mk(whole, n, unlike ? L : n, k, 0));
    objs.push(mk(w2, m, unlike ? L : m, l, 1));
    reslices = unlike;
  }
  const frac: Frac[] = objs.map((o) => ({n: o.k0, d: o.n0}));
  let result: Frac | null = null, relation: Plan['relation'] = null;
  if (op === 'add' || op === 'subtract') {
    const L = objs[0].L;
    const a = objs[0].kL, b = objs[1].kL;
    result = {n: op === 'add' ? a + b : a - b, d: L};
    if (!reslices && objs[0].n0 !== objs[1].n0) result = null; // commonParts: false with unlike denominators: no sum can be shown
  }
  if (op === 'compare') { const c = cmpFrac(frac[0], frac[1]); relation = c < 0 ? '<' : c > 0 ? '>' : '='; }
  const moves = op === 'add' || op === 'subtract' || op === 'compare';
  const join = params.join !== false;
  // phases run one after another unless a cue says otherwise
  let t = 0;
  const seq = (ms: number, gap: number, on = true) => { const at = t; if (on) t += ms + gap; return {at, ms}; };
  const defaults: Plan['defaults'] = {
    enter: seq(800, 300),
    split: seq(1200, 500),
    shade: seq(900, 700),
    reslice: seq(1500, 700, reslices),
    move: seq(1500, 600, moves),
    join: seq(1100, 0, join),
  };
  return {op, objs, frac, result, relation, moves, reslices, join, defaults, total: t + 1200};
}

// ------------------------------------------------------------------------------------------------ per-frame solving

export type Role = 'plain' | 'shaded0' | 'shaded1' | 'ghost';
export type Piece = {
  id: string;
  /** Which mesh to draw: part `i` of an `n`-part whole of this kind. */
  whole: Whole; n: number; i: number;
  /** Final placement: translate by `pos` after turning by `rotY` about the vertical axis. */
  pos: V3; rotY: number;
  roleA: Role; roleB: Role; mix: number;
  opacity: number;
};
export type Progress = Record<Phase, number>;
export type EqItem = {kind: 'frac'; n: number; d: number; show: number; strong?: boolean} | {kind: 'op'; text: string; show: number};

const GAP = 0.55;
/** Horizontal half-width an object needs, including its fully exploded parts. */
const halfWidth = (o: ObjPlan) => Math.max(explodedExtents(o.whole, o.n0, 1)[0], explodedExtents(o.whole, o.n1, 1)[0]);

/** World origins (centre of the whole's bounding box, resting on the ground) of each object. */
export function layoutOrigins(plan: Plan): V3[] {
  const hw = plan.objs.map(halfWidth);
  if (plan.objs.length === 1) return [[0, halfExtents(plan.objs[0].whole)[1], 0]];
  if (plan.op === 'compare' && plan.objs.every((o) => o.whole === 'bar')) {
    // two bars compare best as two rows with the same left edge, so equal lengths line up
    const [, hy0, hz0] = halfExtents(plan.objs[0].whole), [, hy1, hz1] = halfExtents(plan.objs[1].whole), step = hz0 + hz1 + GAP * 0.6;
    return [[0, hy0, -step / 2], [0, hy1, step / 2]];
  }
  const total = 2 * (hw[0] + hw[1]) + GAP;
  return [[-total / 2 + hw[0], halfExtents(plan.objs[0].whole)[1], 0], [total / 2 - hw[1], halfExtents(plan.objs[1].whole)[1], 0]];
}

/** Bounding box (min, max) of everything that can appear, for camera fitting. */
export function sceneBox(plan: Plan): {min: V3; max: V3} {
  const o = layoutOrigins(plan);
  let x0 = Infinity, x1 = -Infinity, z = 0, y = 0;
  plan.objs.forEach((ob, i) => {
    const hw = halfWidth(ob);
    const ex = Math.max(explodedExtents(ob.whole, ob.n0, 1)[2], explodedExtents(ob.whole, ob.n1, 1)[2]);
    x0 = Math.min(x0, o[i][0] - hw); x1 = Math.max(x1, o[i][0] + hw); z = Math.max(z, ex); y = Math.max(y, halfExtents(ob.whole)[1] * 2 + (plan.moves ? 0.7 : 0));
  });
  return {min: [x0, 0, -z], max: [x1, y, z]};
}

/** Points that must stay in view: the outline of every object at full explosion (tighter than a bounding box for round wholes). */
export function scenePoints(plan: Plan): V3[] {
  const o = layoutOrigins(plan);
  const pts: V3[] = [];
  plan.objs.forEach((ob, i) => {
    const [hx, hy, hz] = halfExtents(ob.whole);
    const lift = plan.moves ? 0.7 : 0;
    const ex = Math.max(explodedExtents(ob.whole, ob.n0, 1)[0], explodedExtents(ob.whole, ob.n1, 1)[0]);
    const ez = Math.max(explodedExtents(ob.whole, ob.n0, 1)[2], explodedExtents(ob.whole, ob.n1, 1)[2]);
    const at = (x: number, y: number, z: number): V3 => [o[i][0] + x, o[i][1] + y, o[i][2] + z];
    if (ob.whole === 'cylinder' || ob.whole === 'sphere') {
      for (let a = 0; a < 24; a++) {
        const c = Math.cos((a * Math.PI) / 12), s = Math.sin((a * Math.PI) / 12);
        pts.push(at(ex * c, hy + lift, ez * s), at(ex * c, -hy, ez * s));
      }
    } else for (const x of [-ex, ex]) for (const y of [-hy, hy + lift]) for (const z of [-hz, hz]) pts.push(at(x, y, z));
  });
  return pts;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function objectPieces(plan: Plan, oi: number, ph: Progress, origins: V3[]): Piece[] {
  const ob = plan.objs[oi];
  const out: Piece[] = [];
  const e = ph.split * (plan.join ? 1 - ph.join : 1);
  const r = ph.reslice;
  const drop: V3 = [0, (1 - ph.enter) * 1.4, 0];
  const fadeIn = clamp(ph.enter * 1.6);
  const shadedRole: Role = ob.accent === 0 ? 'shaded0' : 'shaded1';
  const coarse = r <= 0 && ob.n0 < ob.L ? ob.n0 : r >= 1 && ob.n1 < ob.L ? ob.n1 : 0;
  const count = coarse || ob.L;
  const kCount = coarse ? (ob.kL * coarse) / ob.L : ob.kL;
  const isAdd = plan.op === 'add', isSub = plan.op === 'subtract', isCmp = plan.op === 'compare';
  const other = plan.objs[1 - oi];
  const lB = !isAdd || !other ? 0 : (other.kL * count) / other.L; // pieces that arrive here (add only, counted in this object's granularity)
  for (let j = 0; j < count; j++) {
    const g0 = coarse ? j : Math.floor((j * ob.n0) / ob.L), g1 = coarse ? j : Math.floor((j * ob.n1) / ob.L);
    const n0 = coarse ? coarse : ob.n0, n1 = coarse ? coarse : ob.n1;
    const off = lerp(explodeOffset(ob.whole, n0, g0, e), explodeOffset(ob.whole, n1, g1, e), coarse ? 0 : r);
    // colour arrives with the shade phase: plain -> shaded
    const shaded = j < kCount;
    let roleA: Role = 'plain', roleB: Role = shaded ? shadedRole : 'plain', mix = shaded ? ph.shade : 0;
    let opacity = fadeIn, lift = 0;
    if (isCmp && shaded) lift = 0.55 * ph.move;
    if (isSub && ob === plan.objs[0]) {
      const removed = (plan.objs[1].kL * count) / plan.objs[1].L;
      if (shaded && j >= kCount - removed && ph.move > 0) { roleA = shadedRole; roleB = 'ghost'; mix = ph.move; lift = 0.5 * Math.sin(Math.PI * Math.min(1, ph.move * 1.4)); opacity = fadeIn * (1 - 0.7 * ph.move); }
    }
    if (isAdd && oi === 0 && lB > 0 && j >= kCount && j < kCount + lB) opacity = fadeIn * (1 - clamp(ph.move * 2)); // a part arrives into this slot
    if (isAdd && oi === 1 && shaded && ph.move > 0) continue; // these pieces travel: see `travellers`
    if (isAdd && oi === 1 && !shaded && ph.join > 0) opacity = fadeIn * (1 - 0.7 * ph.join);
    out.push({
      id: `${oi}:${count}:${j}`, whole: ob.whole, n: count, i: j,
      pos: [origins[oi][0] + off[0], origins[oi][1] + off[1] + lift + drop[1], origins[oi][2] + off[2]], rotY: 0,
      roleA, roleB, mix, opacity,
    });
  }
  return out;
}

/** The pieces of object B that travel into object A during an `add` (they carry colour 1 so the viewer can see where they came from). */
function travellers(plan: Plan, ph: Progress, origins: V3[]): Piece[] {
  if (plan.op !== 'add' || ph.move <= 0) return [];
  const a = plan.objs[0], b = plan.objs[1];
  const out: Piece[] = [];
  const e = ph.split * (plan.join ? 1 - ph.join : 1), r = ph.reslice;
  const coarseA = r <= 0 && a.n0 < a.L ? a.n0 : r >= 1 && a.n1 < a.L ? a.n1 : 0;
  const coarseB = r <= 0 && b.n0 < b.L ? b.n0 : r >= 1 && b.n1 < b.L ? b.n1 : 0;
  // both objects have the same granularity whenever they are re-sliced together; if only one is coarse they share the finer one
  const count = Math.max(coarseA || a.L, coarseB || b.L) === (coarseA || a.L) ? (coarseA || a.L) : (coarseB || b.L);
  const kA = (a.kL * count) / a.L, kB = (b.kL * count) / b.L;
  const mv = ph.move;
  for (let t = 0; t < kB; t++) {
    const from = t, to = kA + t;
    const offFrom = explodeOffset(b.whole, count, from, e), offTo = explodeOffset(a.whole, count, to, e);
    const move = slotMove(a.whole, count, from, to, mv);
    const arc = 0.9 * Math.sin(Math.PI * mv);
    const pos: V3 = [
      lerp(origins[1], origins[0], mv)[0] + move.shift[0] + offFrom[0] + (offTo[0] - offFrom[0]) * mv,
      lerp(origins[1], origins[0], mv)[1] + offFrom[1] + (offTo[1] - offFrom[1]) * mv + arc + (1 - ph.enter) * 1.4,
      lerp(origins[1], origins[0], mv)[2] + move.shift[2] + offFrom[2] + (offTo[2] - offFrom[2]) * mv,
    ];
    out.push({id: `m:${count}:${t}`, whole: b.whole, n: count, i: from, pos, rotY: move.rotY, roleA: 'shaded1', roleB: 'shaded1', mix: 0, opacity: 1});
  }
  return out;
}

export function solveFrame(plan: Plan, ph: Progress): Piece[] {
  const origins = layoutOrigins(plan);
  const pieces: Piece[] = [];
  plan.objs.forEach((_, i) => pieces.push(...objectPieces(plan, i, ph, origins)));
  pieces.push(...travellers(plan, ph, origins));
  return pieces;
}

/** The sentence under the objects: terms and signs with a 0..1 reveal each, driven by the same phases. */
export function equationItems(plan: Plan, ph: Progress): EqItem[] {
  const items: EqItem[] = [];
  const A = plan.frac[0], B = plan.frac[1];
  const f = (x: Frac, show: number, strong = false): EqItem => ({kind: 'frac', n: x.n, d: x.d, show, strong});
  const o = (text: string, show: number): EqItem => ({kind: 'op', text, show});
  const common = (ob: ObjPlan): Frac => ({n: ob.kL, d: ob.L});
  items.push(f(A, ph.shade));
  if (plan.op === 'equivalent') {
    if (plan.reslices) { const c = plan.objs[0]; items.push(o('=', ph.reslice), f({n: (c.k0 * c.n1) / c.n0, d: c.n1}, ph.reslice, true)); }
  } else if (plan.op === 'compare') {
    items.push(o(plan.relation ?? '=', ph.move), f(B, ph.shade));
    // the re-sliced pair is a restatement of the same comparison, not a continuation of the chain
    if (plan.reslices) items.push(o('→', ph.reslice), f(common(plan.objs[0]), ph.reslice), o(plan.relation ?? '=', ph.reslice), f(common(plan.objs[1]), ph.reslice));
  } else if (plan.op === 'add' || plan.op === 'subtract') {
    const sign = plan.op === 'add' ? '+' : '\u2212';
    items.push(o(sign, ph.shade), f(B, ph.shade));
    if (plan.reslices) items.push(o('=', ph.reslice), f(common(plan.objs[0]), ph.reslice), o(sign, ph.reslice), f(common(plan.objs[1]), ph.reslice));
    if (plan.result) {
      const red = reduceFrac(plan.result);
      items.push(o('=', Math.max(ph.move, 0)), f(plan.result, ph.move, true));
      if (red.d !== plan.result.d) items.push(o('=', ph.join), f(red, ph.join, true));
    }
  }
  return items;
}

export const gcdOf = gcd;
