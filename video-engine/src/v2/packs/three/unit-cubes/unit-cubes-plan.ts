// Pure logic for three.unit_cubes: where each unit cube sits, which layer it belongs to, validation, and the default timeline.
// Cubes fill a length x width x height block layer by layer (bottom layer first, rows within a layer, then columns).
import type {Issue} from '../../../types.ts';
import type {V3} from '../lib/vec.ts';

export const MAX_CUBES = 432;
export type UnitCubesParams = {
  length: number; width: number; height: number;
  /** Cubes actually placed (default length x width x height): fewer shows a partly filled box (packing, density). */
  count?: number;
  showContainer?: boolean;
  colorBy?: 'layer' | 'single';
  buildAt?: unknown;
  /** One cue per layer; layers without a cue follow the previous one. */
  layerAt?: unknown[];
  showFormula?: boolean;
  /** Text shown after the volume, for example the unit (cm³). */
  unit?: string;
  labels?: {layer?: string; cubes?: string; volume?: string};
  camera?: {preset?: string; to?: string; at?: unknown; ms?: number; sweepDeg?: number};
};

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export function verifyUnitCubes(p: UnitCubesParams): Issue[] {
  const out: Issue[] = [];
  const e = (path: string, message: string) => out.push({path, message, level: 'error'});
  for (const k of ['length', 'width', 'height'] as const) if (!isInt(p[k]) || p[k] < 1 || p[k] > 12) e(k, 'must be a whole number from 1 to 12');
  if (out.length === 0) {
    const total = p.length * p.width * p.height;
    if (total > MAX_CUBES) e('length', `${p.length} x ${p.width} x ${p.height} = ${total} cubes: more than ${MAX_CUBES} cannot be drawn`);
    if (p.count !== undefined && (!isInt(p.count) || p.count < 1 || p.count > total)) e('count', `must be a whole number from 1 to ${total}`);
    if (p.layerAt && p.layerAt.length > p.height) e('layerAt', `has ${p.layerAt.length} cues for ${p.height} layers`);
  }
  return out;
}

export type CubesPlan = {
  l: number; w: number; h: number;
  perLayer: number;
  /** Cubes placed and layers touched. */
  count: number; layers: number;
  full: boolean;
  /** Volume in unit cubes of the whole block (l x w x h). */
  volume: number;
  layerMs: number; gapMs: number; dropMs: number;
  total: number;
};

export function planUnitCubes(p: UnitCubesParams): CubesPlan {
  const issues = verifyUnitCubes(p);
  if (issues.length) throw new Error(`Invalid unit_cubes parameters: ${issues.map((i) => `${i.path} ${i.message}`).join('; ')}`);
  const perLayer = p.length * p.width;
  const volume = perLayer * p.height;
  const count = p.count ?? volume;
  const layers = Math.ceil(count / perLayer);
  // a layer takes about a second plus a little per cube, so large layers do not drag
  const gapMs = Math.max(18, Math.min(70, 900 / perLayer));
  const dropMs = 520;
  const layerMs = Math.round(Math.min(perLayer, 40) * gapMs + dropMs + 450);
  return {l: p.length, w: p.width, h: p.height, perLayer, count, layers, full: count === volume, volume, layerMs, gapMs, dropMs, total: 600 + layers * layerMs + 1800};
}

export type CubeSlot = {i: number; x: number; y: number; z: number; layer: number; inLayer: number};

/** Cube i (0-based): its grid cell and layer. x runs along the length, z along the width, y up. */
export function cubeSlot(plan: CubesPlan, i: number): CubeSlot {
  const layer = Math.floor(i / plan.perLayer), inLayer = i % plan.perLayer;
  return {i, x: inLayer % plan.l, z: Math.floor(inLayer / plan.l), y: layer, layer, inLayer};
}

/** World centre of a cell: the block is centred on x and z and rests on y = 0, unit cubes. */
export function cellCentre(plan: CubesPlan, s: Pick<CubeSlot, 'x' | 'y' | 'z'>): V3 {
  return [s.x - (plan.l - 1) / 2, s.y + 0.5, s.z - (plan.w - 1) / 2];
}

/** How many cubes of each layer are placed (the last layer may be partial). */
export function layerSizes(plan: CubesPlan): number[] {
  return Array.from({length: plan.layers}, (_, k) => Math.min(plan.perLayer, plan.count - k * plan.perLayer));
}

/** The container box corners and the extra height the cubes fall from, for camera fitting. */
export function cubesPoints(plan: CubesPlan, drop = 2): V3[] {
  const pts: V3[] = [];
  for (const x of [-plan.l / 2, plan.l / 2]) for (const y of [0, plan.h + drop]) for (const z of [-plan.w / 2, plan.w / 2]) pts.push([x, y, z]);
  return pts;
}
