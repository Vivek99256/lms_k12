// Pure maths for three.orbit_system: bodies on circular orbits around a parent (or the centre), with tilt and inclination. Every position is a plain
// function of the timeline fraction tau (0..1) and the number of cycles, so it is periodic, continuous and identical on every render.
import type {Issue} from '../../../types.ts';
import {add, rad, rotateAxis, type V3} from '../lib/vec.ts';

export type Body = {
  id?: string;
  name?: string;
  /** Display radius. */
  radius: number;
  /** Distance from the parent (or the centre). 0 = sits at the parent. */
  orbit?: number;
  /** Time for one orbit relative to the others (period 1 = one cycle per `cycles`). Negative runs the other way. Default 1. */
  period?: number;
  /** Starting angle on the orbit, degrees. */
  phase?: number;
  /** Tilt of the body's own axis, degrees. */
  tilt?: number;
  /** Tilt of the orbit plane about the x axis, degrees. */
  incline?: number;
  /** Rotations about its own axis per cycle (default 0). */
  spin?: number;
  /** Id of the body it orbits. */
  parent?: string;
  /** Accent colour index (0..4). */
  color?: number;
  ring?: {inner: number; outer: number};
  /** Draw its orbit line (default: the scene setting). */
  showOrbit?: boolean;
  label?: boolean;
};
export type OrbitParams = {
  bodies: Body[];
  /** Revolutions of a period-1 body over the run. */
  cycles?: number;
  runMs?: number;
  startAt?: unknown;
  showOrbits?: boolean;
  highlight?: {at: unknown; body: string; ms?: number}[];
  camera?: {preset?: string; to?: string; at?: unknown; ms?: number; sweepDeg?: number};
};

export const idOf = (b: Body, i: number) => b.id ?? `b${i}`;

export function verifyOrbit(p: OrbitParams): Issue[] {
  const out: Issue[] = [];
  const e = (path: string, message: string) => out.push({path, message, level: 'error'});
  if (!Array.isArray(p.bodies) || p.bodies.length < 1) { e('bodies', 'needs at least one body'); return out; }
  if (p.bodies.length > 16) e('bodies', 'at most 16 bodies');
  const ids = p.bodies.map(idOf);
  if (new Set(ids).size !== ids.length) e('bodies', 'ids must be unique');
  p.bodies.forEach((b, i) => {
    const at = `bodies[${i}]`;
    if (!(b.radius > 0)) e(`${at}.radius`, 'must be above 0');
    if (b.orbit !== undefined && b.orbit < 0) e(`${at}.orbit`, 'cannot be negative');
    if (b.period !== undefined && b.period === 0) e(`${at}.period`, 'cannot be 0');
    if (b.parent !== undefined && !ids.includes(b.parent)) e(`${at}.parent`, `"${b.parent}" is not a body id`);
    if (b.parent === idOf(b, i)) e(`${at}.parent`, 'a body cannot orbit itself');
    if (b.ring && !(b.ring.outer > b.ring.inner && b.ring.inner >= b.radius * 0.9)) e(`${at}.ring`, 'outer must be larger than inner, and inner at least about the body radius');
    // orbit loops
    let cur: Body | undefined = b, hops = 0;
    while (cur?.parent !== undefined && hops++ < 20) cur = p.bodies.find((x, j) => idOf(x, j) === cur!.parent);
    if (hops >= 20) e(`${at}.parent`, 'parents form a loop');
  });
  p.bodies.forEach((b, i) => { if (b.orbit && b.orbit > 0 && b.orbit < b.radius * 0.5) out.push({path: `bodies[${i}].orbit`, message: 'is smaller than the body: it will overlap its parent', level: 'warning'}); });
  p.highlight?.forEach((h, i) => { if (!ids.includes(h.body)) e(`highlight[${i}].body`, `"${h.body}" is not a body id`); });
  if (p.cycles !== undefined && !(p.cycles > 0 && p.cycles <= 40)) e('cycles', 'must be above 0 and at most 40');
  return out;
}

/** Angle (radians) of body `b` on its orbit at timeline fraction tau. */
export const orbitAngle = (b: Body, tau: number, cycles: number): number => rad(b.phase ?? 0) + (2 * Math.PI * cycles * tau) / (b.period ?? 1);

/** Position of a body relative to its parent. The orbit is a circle in the xz plane tilted about the x axis by `incline`. */
export function relativePosition(b: Body, tau: number, cycles: number): V3 {
  const r = b.orbit ?? 0;
  if (r === 0) return [0, 0, 0];
  const a = orbitAngle(b, tau, cycles);
  return rotateAxis([r * Math.cos(a), 0, r * Math.sin(a)], [1, 0, 0], rad(b.incline ?? 0));
}

/** World position of body `i` (parents first). */
export function worldPosition(bodies: Body[], i: number, tau: number, cycles: number): V3 {
  const b = bodies[i];
  const rel = relativePosition(b, tau, cycles);
  if (b.parent === undefined) return rel;
  const pi = bodies.findIndex((x, j) => idOf(x, j) === b.parent);
  return pi < 0 ? rel : add(rel, worldPosition(bodies, pi, tau, cycles));
}

/** Upper bound of a body's distance from the centre: the sum of orbit radii along its parent chain. */
export function reach(bodies: Body[], i: number): number {
  const b = bodies[i];
  const pi = b.parent === undefined ? -1 : bodies.findIndex((x, j) => idOf(x, j) === b.parent);
  return (b.orbit ?? 0) + (pi >= 0 ? reach(bodies, pi) : 0);
}

/** Points that must stay in view: a sphere of the largest reach (flattened by the steepest inclination) plus body sizes. */
export function orbitPoints(bodies: Body[]): V3[] {
  // tight: each body contributes its own reach plus its own size, so one big star at the centre does not pad the outer edge
  let E = 0, Y = 0;
  bodies.forEach((b, i) => { const r = reach(bodies, i), size = Math.max(b.radius, b.ring?.outer ?? 0) * 1.1; E = Math.max(E, r + size); Y = Math.max(Y, r * Math.abs(Math.sin(rad(b.incline ?? 0))) + size); });
  const pts: V3[] = [];
  for (let k = 0; k < 24; k++) { const a = (k * Math.PI) / 12; pts.push([E * Math.cos(a), 0, E * Math.sin(a)], [E * Math.cos(a), Y, E * Math.sin(a)], [E * Math.cos(a), -Y, E * Math.sin(a)]); }
  return pts;
}
