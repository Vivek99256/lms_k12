// diagrams.motion_stage: metadata (no React). A small 2D stage where simple sprites move along keyframes or paths.
import type {ComponentMeta, Issue, At} from '../../../types.ts';
import {p} from '../../../params.ts';
import {atOpt, colorIdx, pair, titleOpt} from '../lib/schema.ts';
import {err, warn} from '../lib/issue.ts';
import {safePath} from '../lib/svg-path.ts';
import {TRACK_EASINGS} from '../lib/track.ts';
import type {LShape} from '../labeled-diagram/labeled-diagram.meta.ts';

export type MKey = {at?: At; x?: number; y?: number; rotate?: number; scale?: number; opacity?: number; p?: number; easing?: string};
export type MPath = {kind: 'line'; points: [number, number][]} | {kind: 'orbit'; cx: number; cy: number; rx: number; ry?: number; startDeg?: number; clockwise?: boolean};
export type MActor = {
  id: string; sprite: 'circle' | 'square' | 'triangle' | 'arrow' | 'path'; d?: string; size: number; color?: number; label?: string;
  keys: MKey[]; path?: MPath; orient?: boolean; squash?: number; trail?: boolean; showPath?: boolean;
};
export type MotionStageParams = {title?: string; viewBox: [number, number]; scenery?: LShape[]; actors: MActor[]};

export const meta: ComponentMeta<MotionStageParams> = {
  id: 'diagrams.motion_stage', version: 1, title: 'Motion stage',
  summary: 'A small 2D stage on which simple shapes move: a ball dropping and bouncing, a marker travelling along a route, a body circling another, a shape growing, turning or fading. Each actor has keyframes (position, turn, size, opacity, progress along a path) tied to cues, with easing; optional trail, path outline and stretch with speed. Static scenery is drawn from the same simple shapes as the labelled diagram.',
  intents: ['transform', 'sequence', 'represent', 'define', 'compare'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({
    title: titleOpt,
    viewBox: p.arr(p.num({min: 10, max: 4000}), {minItems: 2, maxItems: 2}),
    scenery: p.optional(p.arr(p.obj({
      id: p.optional(p.str({maxLength: 24})), kind: p.str({oneOf: ['path', 'rect', 'circle', 'ellipse', 'line', 'polygon']}),
      d: p.optional(p.str({maxLength: 6000})), x: p.optional(p.num()), y: p.optional(p.num()), w: p.optional(p.num({min: 0})), h: p.optional(p.num({min: 0})), r: p.optional(p.num({min: 0})), rx: p.optional(p.num({min: 0})), ry: p.optional(p.num({min: 0})),
      x1: p.optional(p.num()), y1: p.optional(p.num()), x2: p.optional(p.num()), y2: p.optional(p.num()),
      points: p.optional(p.arr(pair, {minItems: 3, maxItems: 60})), color: colorIdx, fill: p.optional(p.str({oneOf: ['soft', 'solid', 'none']})), stroke: p.optional(p.str({oneOf: ['accent', 'ink', 'none']})), width: p.optional(p.num({min: 0, max: 40})), at: atOpt,
    }), {maxItems: 30})),
    actors: p.arr(p.obj({
      id: p.str({maxLength: 24}),
      sprite: p.str({oneOf: ['circle', 'square', 'triangle', 'arrow', 'path']}),
      d: p.optional(p.str({maxLength: 6000, description: 'For sprite "path": path data drawn in a 100 by 100 box centred on the origin.'})),
      size: p.num({min: 1, max: 2000, description: 'Width in stage units.'}), color: colorIdx, label: p.optional(p.str({maxLength: 24})),
      keys: p.arr(p.obj({
        at: atOpt, x: p.optional(p.num()), y: p.optional(p.num()), rotate: p.optional(p.num({description: 'Degrees, clockwise.'})), scale: p.optional(p.num({min: 0, max: 20})),
        opacity: p.optional(p.num({min: 0, max: 1})), p: p.optional(p.num({min: 0, max: 1, description: 'Progress along the actor path (needs path).'})),
        easing: p.optional(p.str({oneOf: [...TRACK_EASINGS], description: 'Shapes the move that ARRIVES at this key.'})),
      }), {minItems: 1, maxItems: 24}),
      path: p.optional(p.obj({
        kind: p.str({oneOf: ['line', 'orbit']}), points: p.optional(p.arr(pair, {minItems: 2, maxItems: 40})),
        cx: p.optional(p.num()), cy: p.optional(p.num()), rx: p.optional(p.num({min: 0.1})), ry: p.optional(p.num({min: 0.1})), startDeg: p.optional(p.num()), clockwise: p.optional(p.bool()),
      })),
      orient: p.optional(p.bool({description: 'Turn the sprite to face along its path.'})),
      squash: p.optional(p.num({min: 0, max: 0.6, description: 'Stretch with speed, 0 to 0.6.'})), trail: p.optional(p.bool()), showPath: p.optional(p.bool()),
    }), {minItems: 1, maxItems: 8}),
  }),
  examples: [
    {name: 'drop_and_route', ms: 9000, params: {viewBox: [200, 110], scenery: [{kind: 'line', x1: 10, y1: 100, x2: 190, y2: 100, stroke: 'ink'}], actors: [
      {id: 'ball', sprite: 'circle', size: 16, color: 1, squash: 0.35, keys: [{at: {ms: 500}, x: 40, y: 20}, {at: {ms: 1500}, x: 40, y: 92, easing: 'in'}, {at: {ms: 2100}, x: 40, y: 50, easing: 'out'}, {at: {ms: 2700}, x: 40, y: 92, easing: 'in'}, {at: {ms: 3100}, x: 40, y: 72, easing: 'out'}, {at: {ms: 3500}, x: 40, y: 92, easing: 'in'}]},
      {id: 'marker', sprite: 'triangle', size: 14, color: 0, orient: true, trail: true, showPath: true, path: {kind: 'line', points: [[80, 80], [120, 30], [160, 70], [185, 40]]}, keys: [{at: {ms: 3000}, p: 0}, {at: {ms: 7000}, p: 1, easing: 'inOut'}]},
    ]}},
    {name: 'orbit', ms: 9000, params: {viewBox: [200, 110], scenery: [{id: 'centre', kind: 'circle', x: 100, y: 55, r: 14, color: 2, fill: 'solid'}], actors: [
      {id: 'a', sprite: 'circle', size: 10, color: 0, trail: true, showPath: true, path: {kind: 'orbit', cx: 100, cy: 55, rx: 60, ry: 38}, keys: [{at: {ms: 500}, p: 0}, {at: {ms: 8500}, p: 1, easing: 'linear'}]},
    ]}},
    {name: 'grow_turn_fade', ms: 8000, params: {viewBox: [200, 110], actors: [
      {id: 's', sprite: 'square', size: 30, color: 3, keys: [{at: {ms: 400}, x: 50, y: 55, scale: 0.4, opacity: 0, rotate: 0}, {at: {ms: 1400}, scale: 1, opacity: 1, easing: 'out'}, {at: {ms: 3400}, x: 150, rotate: 180, easing: 'inOut'}, {at: {ms: 5400}, scale: 1.6, easing: 'back'}, {at: {ms: 7000}, opacity: 0.15, easing: 'inOut'}]},
    ]}},
  ],
  verify: (params): Issue[] => {
    const out: Issue[] = [];
    const ids = new Set<string>();
    const [vw, vh] = params.viewBox;
    params.actors.forEach((a, i) => {
      if (ids.has(a.id)) out.push(err(`actors[${i}].id`, `duplicate id "${a.id}"`)); ids.add(a.id);
      if (a.sprite === 'path' && (!a.d || !safePath(a.d))) out.push(err(`actors[${i}].d`, 'a path sprite needs valid path data'));
      const usesP = a.keys.some((k) => k.p !== undefined);
      if (usesP && !a.path) out.push(err(`actors[${i}].keys`, 'a key sets p but the actor has no path'));
      if (a.path && !usesP) out.push(warn(`actors[${i}].path`, 'the path is never used: keys need p'));
      if (a.path?.kind === 'line' && (a.path.points?.length ?? 0) < 2) out.push(err(`actors[${i}].path.points`, 'a line path needs at least two points'));
      if (a.path?.kind === 'orbit' && (a.path.rx === undefined || a.path.cx === undefined || a.path.cy === undefined)) out.push(err(`actors[${i}].path`, 'an orbit needs cx, cy and rx'));
      if (a.orient && !a.path) out.push(warn(`actors[${i}].orient`, 'orient only has an effect with a path'));
      let prevMs = -1;
      a.keys.forEach((k, j) => {
        const ms = k.at && typeof k.at === 'object' && 'ms' in k.at ? (k.at as {ms: number}).ms : undefined;
        if (ms !== undefined) { if (ms < prevMs) out.push(err(`actors[${i}].keys[${j}].at`, 'keys must be in time order')); prevMs = ms; }
        if (!a.path && ((k.x !== undefined && (k.x < -0.2 * vw || k.x > 1.2 * vw)) || (k.y !== undefined && (k.y < -0.2 * vh || k.y > 1.2 * vh)))) out.push(warn(`actors[${i}].keys[${j}]`, 'position lies well outside the stage'));
      });
      if (!a.path && !a.keys.some((k) => k.x !== undefined) ) out.push(warn(`actors[${i}].keys`, 'no key sets x, so the actor stays at the origin'));
    });
    return out;
  },
  naturalMs: (params) => {
    let m = 0;
    for (const a of params.actors) for (const k of a.keys) { const ms = k.at && typeof k.at === 'object' && 'ms' in k.at ? (k.at as {ms: number}).ms : 0; m = Math.max(m, ms); }
    return Math.max(2500, m + 800);
  },
};
export default meta;
