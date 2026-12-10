// diagrams.geometry: metadata (no React). Figures from points in a unit space: segments, polygons, circles, arcs, angles, marks and transformations.
import type {ComponentMeta, Issue, At} from '../../../types.ts';
import {p} from '../../../params.ts';
import {atOpt, colorIdx, pair, titleOpt} from '../lib/schema.ts';
import {err, warn} from '../lib/issue.ts';
import {angleAt, dist, interiorAngles, isSimplePolygon, signedArea, type P2} from '../lib/geom.ts';

export type GPoint = {id: string; x: number; y: number; label?: string; dot?: boolean};
export type GShape = {
  kind: 'segment' | 'polygon' | 'circle' | 'arc' | 'angle' | 'line';
  a?: string; b?: string;                 // segment, line
  ids?: string[]; closed?: boolean;       // polygon
  center?: string; r?: number; through?: string;  // circle, arc
  from?: string; to?: string;             // arc
  vertex?: string; right?: boolean;       // angle (rays vertex->a and vertex->b)
  label?: string; ticks?: number; parallel?: number; dashed?: boolean; arrow?: boolean; fill?: number; color?: number; at?: At; ms?: number;
};
export type GTransform = {
  kind: 'translate' | 'reflect' | 'rotate' | 'scale'; of: string[];
  dx?: number; dy?: number; axis?: [[number, number], [number, number]]; center?: [number, number]; deg?: number; k?: number;
  showPath?: boolean; suffix?: string; at?: At; ms?: number;
};
export type GeometryParams = {title?: string; points: GPoint[]; shapes?: GShape[]; transform?: GTransform};

const ref = p.str({maxLength: 12});
export const meta: ComponentMeta<GeometryParams> = {
  id: 'diagrams.geometry', version: 1, title: 'Geometry figure',
  summary: 'A figure built from named points in a unit space (auto-fitted): segments, polygons, circles, arcs, angles with arc marks and degree labels, equal-length and parallel marks, right-angle squares. Constructions draw step by step; a translation, reflection, rotation or scaling shows the original as a ghost, the image and the path of the points. verify catches impossible figures.',
  intents: ['construct', 'represent', 'transform', 'derive', 'measure', 'define', 'relate'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({
    title: titleOpt,
    points: p.arr(p.obj({id: ref, x: p.num(), y: p.num(), label: p.optional(p.str({maxLength: 20})), dot: p.optional(p.bool({default: true}))}), {minItems: 1, maxItems: 40}),
    shapes: p.optional(p.arr(p.obj({
      kind: p.str({oneOf: ['segment', 'polygon', 'circle', 'arc', 'angle', 'line']}),
      a: p.optional(ref), b: p.optional(ref), ids: p.optional(p.arr(ref, {minItems: 2, maxItems: 24})), closed: p.optional(p.bool({default: true})),
      center: p.optional(ref), r: p.optional(p.num({min: 0})), through: p.optional(ref), from: p.optional(ref), to: p.optional(ref), vertex: p.optional(ref), right: p.optional(p.bool()),
      label: p.optional(p.str({maxLength: 30, description: 'Text; for an angle "auto" shows the measured degrees.'})), ticks: p.optional(p.int({min: 1, max: 4})), parallel: p.optional(p.int({min: 1, max: 3})),
      dashed: p.optional(p.bool()), arrow: p.optional(p.bool()), fill: colorIdx, color: colorIdx, at: atOpt, ms: p.optional(p.num({min: 200, max: 8000})),
    }), {maxItems: 40})),
    transform: p.optional(p.obj({
      kind: p.str({oneOf: ['translate', 'reflect', 'rotate', 'scale']}), of: p.arr(ref, {minItems: 1, maxItems: 24}),
      dx: p.optional(p.num()), dy: p.optional(p.num()), axis: p.optional(p.arr(pair, {minItems: 2, maxItems: 2})), center: p.optional(pair), deg: p.optional(p.num()), k: p.optional(p.num()),
      showPath: p.optional(p.bool({default: true})), suffix: p.optional(p.str({maxLength: 3})), at: atOpt, ms: p.optional(p.num({min: 400, max: 10000})),
    })),
  }),
  examples: [
    {name: 'triangle_angles', ms: 9000, params: {points: [{id: 'A', x: 0, y: 0, label: 'A'}, {id: 'B', x: 6, y: 0, label: 'B'}, {id: 'C', x: 2, y: 4, label: 'C'}], shapes: [{kind: 'polygon', ids: ['A', 'B', 'C'], fill: 0}, {kind: 'angle', vertex: 'A', a: 'B', b: 'C', label: 'auto'}, {kind: 'angle', vertex: 'B', a: 'C', b: 'A', label: 'auto'}, {kind: 'angle', vertex: 'C', a: 'A', b: 'B', label: 'auto'}]}},
    {name: 'right_triangle_marks', ms: 9000, params: {points: [{id: 'P', x: 0, y: 0, label: 'P'}, {id: 'Q', x: 4, y: 0, label: 'Q'}, {id: 'R', x: 4, y: 3, label: 'R'}, {id: 'S', x: 0, y: 3, label: 'S'}], shapes: [{kind: 'polygon', ids: ['P', 'Q', 'R', 'S']}, {kind: 'segment', a: 'P', b: 'R', dashed: true, label: 'd'}, {kind: 'angle', vertex: 'Q', a: 'R', b: 'P', right: true}, {kind: 'segment', a: 'P', b: 'Q', parallel: 1, label: 'b'}, {kind: 'segment', a: 'S', b: 'R', parallel: 1}]}},
    {name: 'construction', ms: 10000, params: {points: [{id: 'O', x: 0, y: 0, label: 'O'}, {id: 'A', x: 3, y: 0, label: 'A'}, {id: 'B', x: 0, y: 3, label: 'B'}, {id: 'C', x: -2.1, y: 2.1, label: 'C'}], shapes: [{kind: 'circle', center: 'O', through: 'A', fill: 1}, {kind: 'segment', a: 'O', b: 'A', ticks: 1, label: 'r'}, {kind: 'segment', a: 'O', b: 'B', ticks: 1}, {kind: 'segment', a: 'O', b: 'C', ticks: 1}, {kind: 'angle', vertex: 'O', a: 'A', b: 'B', right: true}, {kind: 'angle', vertex: 'O', a: 'B', b: 'C', label: 'auto'}]}},
    {name: 'reflection', ms: 9000, params: {points: [{id: 'A', x: 1, y: 1, label: 'A'}, {id: 'B', x: 4, y: 1, label: 'B'}, {id: 'C', x: 2, y: 3.5, label: 'C'}, {id: 'M', x: -1, y: -1, dot: false}, {id: 'N', x: -1, y: 5, dot: false}], shapes: [{kind: 'polygon', ids: ['A', 'B', 'C']}, {kind: 'line', a: 'M', b: 'N', dashed: true, color: 3}], transform: {kind: 'reflect', of: ['A', 'B', 'C'], axis: [[-1, -1], [-1, 5]], suffix: '\u2032', at: {ms: 3500}}}},
    {name: 'rotation', ms: 9000, params: {points: [{id: 'A', x: 2, y: 0, label: 'A'}, {id: 'B', x: 5, y: 0, label: 'B'}, {id: 'C', x: 2, y: 2, label: 'C'}, {id: 'O', x: 0, y: 0, label: 'O'}], shapes: [{kind: 'polygon', ids: ['A', 'B', 'C']}], transform: {kind: 'rotate', of: ['A', 'B', 'C'], center: [0, 0], deg: 90, suffix: '\u2032', at: {ms: 3000}}}},
  ],
  verify: (params): Issue[] => {
    const out: Issue[] = [];
    const pts = new Map<string, P2>();
    params.points.forEach((pt, i) => {
      if (pts.has(pt.id)) out.push(err(`points[${i}].id`, `"${pt.id}" is used twice`));
      pts.set(pt.id, {x: pt.x, y: pt.y});
    });
    const need = (path: string, id: string | undefined, what: string): P2 | null => {
      if (!id) { out.push(err(path, `${what} is required`)); return null; }
      const q = pts.get(id);
      if (!q) { out.push(err(path, `refers to point "${id}", which does not exist`)); return null; }
      return q;
    };
    const shapes = params.shapes ?? [];
    const angleLabels: {vertex: string; value: number}[] = [];
    const tickGroups = new Map<number, {len: number; i: number}[]>();
    const parGroups = new Map<number, {dir: P2; i: number}[]>();
    shapes.forEach((s, i) => {
      const path = `shapes[${i}]`;
      if (s.kind === 'segment' || s.kind === 'line') {
        const a = need(`${path}.a`, s.a, 'a'), b = need(`${path}.b`, s.b, 'b');
        if (a && b) {
          if (dist(a, b) < 1e-9) out.push(err(path, 'the two ends are the same point'));
          if (s.ticks) tickGroups.set(s.ticks, [...(tickGroups.get(s.ticks) ?? []), {len: dist(a, b), i}]);
          if (s.parallel) parGroups.set(s.parallel, [...(parGroups.get(s.parallel) ?? []), {dir: {x: b.x - a.x, y: b.y - a.y}, i}]);
        }
      } else if (s.kind === 'polygon') {
        const ids = s.ids ?? [];
        if (ids.length < 3) { out.push(err(`${path}.ids`, 'a polygon needs at least 3 points')); return; }
        const poly = ids.map((id, k) => need(`${path}.ids[${k}]`, id, 'point')).filter((q): q is P2 => !!q);
        if (new Set(ids).size !== ids.length) out.push(err(`${path}.ids`, 'a point is repeated: a closed polygon lists each corner once'));
        if (poly.length === ids.length) {
          if (Math.abs(signedArea(poly)) < 1e-9) out.push(err(path, 'the points lie on one line, so the polygon is not closed around any area'));
          else if (s.closed !== false && !isSimplePolygon(poly)) out.push(err(path, 'the sides cross each other: this is not a simple polygon'));
          if (s.label && /^\s*\d+(\.\d+)?\s*°?\s*$/.test(s.label)) out.push(warn(`${path}.label`, 'a polygon label is not an angle'));
        }
      } else if (s.kind === 'circle') {
        const c = need(`${path}.center`, s.center, 'center');
        if (s.r === undefined && !s.through) out.push(err(path, 'give a radius r or a point it passes through'));
        if (s.through) need(`${path}.through`, s.through, 'through');
        if (c && s.r !== undefined && s.r <= 0) out.push(err(`${path}.r`, 'the radius must be positive'));
      } else if (s.kind === 'arc') {
        need(`${path}.center`, s.center, 'center'); need(`${path}.from`, s.from, 'from'); need(`${path}.to`, s.to, 'to');
      } else if (s.kind === 'angle') {
        const v = need(`${path}.vertex`, s.vertex, 'vertex'), a = need(`${path}.a`, s.a, 'a'), b = need(`${path}.b`, s.b, 'b');
        if (v && a && b) {
          if (dist(v, a) < 1e-9 || dist(v, b) < 1e-9) { out.push(err(path, 'a ray has no length (a point coincides with the vertex)')); return; }
          const deg = angleAt(a, v, b);
          if (s.right && Math.abs(deg - 90) > 0.6) out.push(err(path, `marked as a right angle but the coordinates give ${deg.toFixed(1)}\u00B0`));
          const num = s.label !== undefined ? /^\s*(-?\d+(?:\.\d+)?)\s*°?\s*$/.exec(s.label) : null;
          if (num) {
            const stated = Number(num[1]);
            if (Math.abs(stated - deg) > 1.5) out.push(err(`${path}.label`, `labelled ${stated}\u00B0 but the coordinates give ${deg.toFixed(1)}\u00B0`));
            angleLabels.push({vertex: s.vertex!, value: stated});
          } else if (s.label === 'auto') angleLabels.push({vertex: s.vertex!, value: deg});
        }
      }
    });
    for (const [n, list] of tickGroups) {
      const ref0 = list[0].len;
      for (const t of list) if (Math.abs(t.len - ref0) > ref0 * 0.02) out.push(err(`shapes[${t.i}].ticks`, `segments marked with ${n} tick(s) must be equal, but one is ${t.len.toFixed(2)} and another ${ref0.toFixed(2)}`));
    }
    for (const [n, list] of parGroups) {
      const d0 = list[0].dir;
      for (const t of list) { const cr = Math.abs(d0.x * t.dir.y - d0.y * t.dir.x) / (Math.hypot(d0.x, d0.y) * Math.hypot(t.dir.x, t.dir.y)); if (cr > 0.02) out.push(err(`shapes[${t.i}].parallel`, `segments marked parallel (${n}) are not parallel in the coordinates`)); }
    }
    // polygon angle sums: when every corner of a polygon carries a stated angle, they must add up to (n - 2) x 180
    shapes.forEach((s, i) => {
      if (s.kind !== 'polygon' || !s.ids || s.ids.length < 3) return;
      const found = s.ids.map((id) => angleLabels.filter((a) => a.vertex === id));
      if (found.every((f) => f.length === 1)) {
        const sum = found.reduce((t, f) => t + f[0].value, 0), want = (s.ids.length - 2) * 180;
        const poly = s.ids.map((id) => pts.get(id)).filter((q): q is P2 => !!q);
        const convexOnly = poly.length === s.ids.length && interiorAngles(poly).every((v) => v <= 180.0001);
        if (convexOnly && Math.abs(sum - want) > 1.5) out.push(err(`shapes[${i}]`, `the angles at the corners add up to ${sum.toFixed(1)}\u00B0, but a ${s.ids.length}-sided polygon has ${want}\u00B0`));
      }
    });
    const tr = params.transform;
    if (tr) {
      tr.of.forEach((id, k) => { if (!pts.has(id)) out.push(err(`transform.of[${k}]`, `refers to point "${id}", which does not exist`)); });
      if (tr.kind === 'translate' && tr.dx === undefined && tr.dy === undefined) out.push(err('transform', 'a translation needs dx and/or dy'));
      if (tr.kind === 'reflect' && !tr.axis) out.push(err('transform.axis', 'a reflection needs a mirror line: two points [[x1,y1],[x2,y2]]'));
      if (tr.kind === 'reflect' && tr.axis && Math.hypot(tr.axis[1][0] - tr.axis[0][0], tr.axis[1][1] - tr.axis[0][1]) < 1e-9) out.push(err('transform.axis', 'the two axis points are the same'));
      if (tr.kind === 'rotate' && (!tr.center || tr.deg === undefined)) out.push(err('transform', 'a rotation needs center and deg'));
      if (tr.kind === 'scale' && (!tr.center || tr.k === undefined)) out.push(err('transform', 'a scaling needs center and k'));
      if (tr.kind === 'scale' && tr.k === 0) out.push(err('transform.k', 'a scale factor of 0 collapses the figure'));
    }
    return out;
  },
  naturalMs: (params) => 1200 + 900 * (params.shapes?.length ?? 0) + (params.transform ? 2800 : 0),
};
export default meta;
