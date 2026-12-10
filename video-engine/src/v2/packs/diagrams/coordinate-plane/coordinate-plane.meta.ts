// diagrams.coordinate_plane: metadata (no React). Axes, grid, points, lines, function curves and shaded regions on a plane.
import type {ComponentMeta, Issue, At} from '../../../types.ts';
import {p} from '../../../params.ts';
import {parseExpression} from '../lib/expr.ts';
import {pair, colorIdx, atOpt, titleOpt} from '../lib/schema.ts';
import {err, warn} from '../lib/issue.ts';

export type Axis = {min: number; max: number; step?: number; label?: string};
export type PlanePoint = {x: number; y: number; label?: string; at?: At; color?: number; highlightAt?: At; guides?: boolean};
export type PlaneLine = {from: [number, number]; to: [number, number]; kind?: 'segment' | 'line' | 'ray'; label?: string; at?: At; dashed?: boolean; color?: number; ms?: number};
export type PlaneCurve = {expr?: string; samples?: [number, number][]; domain?: [number, number]; label?: string; at?: At; ms?: number; dashed?: boolean; color?: number};
export type PlaneRegion = {kind: 'under' | 'polygon'; curve?: number; from?: number; to?: number; baseline?: number; points?: [number, number][]; at?: At; color?: number; label?: string};
export type PlaneInterval = {axis: 'x' | 'y'; from: number; to: number; label?: string; at?: At; color?: number};
export type CoordinatePlaneParams = {
  title?: string; x: Axis; y: Axis; grid?: boolean; equalAspect?: boolean;
  points?: PlanePoint[]; lines?: PlaneLine[]; curves?: PlaneCurve[]; regions?: PlaneRegion[]; intervals?: PlaneInterval[];
};

const axis = p.obj({min: p.num(), max: p.num(), step: p.optional(p.num({min: 0})), label: p.optional(p.str({maxLength: 24}))});

export const meta: ComponentMeta<CoordinatePlaneParams> = {
  id: 'diagrams.coordinate_plane', version: 1, title: 'Coordinate plane',
  summary: 'Axes with nice ticks and a grid, plotted points with labels, segments and lines, function curves y = f(x) that draw on, a highlighted point or interval, and a shaded region. Curves come from a safe expression (x, pi, e, + - * / ^, sin cos tan sqrt abs ln) or from sample points.',
  intents: ['plot', 'locate', 'compare', 'relate', 'represent', 'emphasise'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({
    title: titleOpt,
    x: axis, y: axis,
    grid: p.optional(p.bool({default: true})),
    equalAspect: p.optional(p.bool({description: 'Make one unit the same length on both axes (for geometry on a plane).'})),
    points: p.optional(p.arr(p.obj({x: p.num(), y: p.num(), label: p.optional(p.str({maxLength: 40, description: 'Text, or "auto" for the coordinates.'})), at: atOpt, color: colorIdx, highlightAt: p.optional(p.at()), guides: p.optional(p.bool({description: 'Dashed guides and values on the axes when highlighted.'}))}), {maxItems: 40})),
    lines: p.optional(p.arr(p.obj({from: pair, to: pair, kind: p.optional(p.str({oneOf: ['segment', 'line', 'ray']})), label: p.optional(p.str({maxLength: 40})), at: atOpt, dashed: p.optional(p.bool()), color: colorIdx, ms: p.optional(p.num({min: 100, max: 8000}))}), {maxItems: 20})),
    curves: p.optional(p.arr(p.obj({expr: p.optional(p.str({maxLength: 200, description: 'y = f(x) as text, for example "x^2 - 4" or "2sin(x)".'})), samples: p.optional(p.arr(pair, {minItems: 2, maxItems: 2000})), domain: p.optional(pair), label: p.optional(p.str({maxLength: 40})), at: atOpt, ms: p.optional(p.num({min: 200, max: 12000})), dashed: p.optional(p.bool()), color: colorIdx}), {maxItems: 8})),
    regions: p.optional(p.arr(p.obj({kind: p.str({oneOf: ['under', 'polygon']}), curve: p.optional(p.int({min: 0})), from: p.optional(p.num()), to: p.optional(p.num()), baseline: p.optional(p.num()), points: p.optional(p.arr(pair, {minItems: 3, maxItems: 200})), at: atOpt, color: colorIdx, label: p.optional(p.str({maxLength: 40}))}), {maxItems: 6})),
    intervals: p.optional(p.arr(p.obj({axis: p.str({oneOf: ['x', 'y']}), from: p.num(), to: p.num(), label: p.optional(p.str({maxLength: 40})), at: atOpt, color: colorIdx}), {maxItems: 6})),
  }),
  examples: [
    {name: 'parabola', ms: 9000, params: {x: {min: -4, max: 4, label: 'x'}, y: {min: -5, max: 10, label: 'y'}, curves: [{expr: 'x^2 - 4', label: 'y = x² − 4', ms: 1800}], points: [{x: -2, y: 0, label: 'auto', at: {ms: 3200}}, {x: 2, y: 0, label: 'auto', at: {ms: 3600}}, {x: 0, y: -4, label: 'auto', at: {ms: 4000}, highlightAt: {ms: 5200}, guides: true}], intervals: [{axis: 'x', from: -2, to: 2, at: {ms: 6200}}]}},
    {name: 'line_and_area', ms: 9000, params: {x: {min: 0, max: 10, label: 'x'}, y: {min: 0, max: 8, label: 'y'}, curves: [{expr: '0.5x + 1', ms: 1400}, {expr: '3 + 2sin(x)', ms: 1800, color: 2}], regions: [{kind: 'under', curve: 1, from: 2, to: 6, at: {ms: 4200}, label: 'area'}], lines: [{from: [2, 0], to: [2, 4.82], dashed: true, at: {ms: 3800}}, {from: [6, 0], to: [6, 2.44], dashed: true, at: {ms: 4000}}]}},
    {name: 'points_equal_aspect', ms: 7000, params: {x: {min: -5, max: 5}, y: {min: -4, max: 4}, equalAspect: true, points: [{x: 1, y: 2, label: 'A', at: {ms: 800}}, {x: 4, y: 2, label: 'B', at: {ms: 1300}}, {x: 4, y: -2, label: 'C', at: {ms: 1800}}, {x: -3, y: -1, label: 'auto', at: {ms: 2300}}], lines: [{from: [1, 2], to: [4, 2], at: {ms: 2800}}, {from: [4, 2], to: [4, -2], at: {ms: 3300}}, {from: [1, 2], to: [4, -2], kind: 'line', dashed: true, at: {ms: 3800}}]}},
  ],
  verify: (params): Issue[] => {
    const out: Issue[] = [];
    for (const k of ['x', 'y'] as const) {
      const a = params[k];
      if (!a || !(a.min < a.max)) out.push(err(k, 'min must be smaller than max'));
      else if (a.step !== undefined && (a.max - a.min) / a.step > 60) out.push(warn(`${k}.step`, 'more than 60 ticks: the labels will be thinned out'));
    }
    (params.curves ?? []).forEach((c, i) => {
      if (!c.expr && !c.samples) out.push(err(`curves[${i}]`, 'give an expression or sample points'));
      if (c.expr) { const r = parseExpression(c.expr); if (!r.ok) out.push(err(`curves[${i}].expr`, r.error)); }
      if (c.samples && c.samples.some((s) => !Number.isFinite(s[0]) || !Number.isFinite(s[1]))) out.push(err(`curves[${i}].samples`, 'sample points must be numbers'));
      if (c.domain && !(c.domain[0] < c.domain[1])) out.push(err(`curves[${i}].domain`, 'domain start must be smaller than its end'));
    });
    (params.regions ?? []).forEach((r, i) => {
      if (r.kind === 'under') {
        if (r.curve === undefined || !(params.curves ?? [])[r.curve]) out.push(err(`regions[${i}].curve`, 'refers to a curve that does not exist'));
        if (r.from === undefined || r.to === undefined || !(r.from < r.to)) out.push(err(`regions[${i}]`, '"under" needs from < to'));
      } else if (!r.points || r.points.length < 3) out.push(err(`regions[${i}].points`, 'a polygon needs at least 3 points'));
    });
    (params.points ?? []).forEach((pt, i) => {
      if (params.x && params.y && (pt.x < params.x.min || pt.x > params.x.max || pt.y < params.y.min || pt.y > params.y.max)) out.push(warn(`points[${i}]`, 'lies outside the axes and will not be drawn'));
    });
    return out;
  },
  naturalMs: (params) => 1200 + 650 * ((params.points?.length ?? 0) + (params.lines?.length ?? 0) + (params.curves?.length ?? 0) * 2 + (params.regions?.length ?? 0)),
};
export default meta;
