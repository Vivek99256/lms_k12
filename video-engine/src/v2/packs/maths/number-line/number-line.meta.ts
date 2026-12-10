import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {tickValues, rat, jumpText} from './number-line-layout.ts';

export type NLPoint = {value: string; label?: string; color?: number; at?: At};
export type NLJump = {from: string; to: string; /** default: the exact signed difference, e.g. +3/4 */ label?: string; color?: number; at?: At; side?: 'above' | 'below'};
export type NLInterval = {from: string; to: string; fromOpen?: boolean; toOpen?: boolean; color?: number; at?: At};
export type NLDistance = {from: string; to: string; label?: string; color?: number; at?: At};
export type NLZoom = {from: string; to: string; /** tick step inside the zoomed range */ step: string; at?: At; ms?: number};
export type NumberLineParams = {
  min: string;
  max: string;
  /** Tick step; default is chosen so there are at most 11 ticks. Exact: `1`, `1/4`, `0.5`. */
  step?: string;
  labels?: 'auto' | 'integer' | 'decimal' | 'fraction' | 'mixed' | 'none';
  points?: NLPoint[];
  jumps?: NLJump[];
  intervals?: NLInterval[];
  distance?: NLDistance;
  zoom?: NLZoom;
  enter?: At;
};

const POINT = p.obj({value: p.math(), label: p.optional(p.str()), color: p.optional(p.int({min: 0, max: 4})), at: p.optional(p.at())});
const JUMP = p.obj({from: p.math(), to: p.math(), label: p.optional(p.str()), color: p.optional(p.int({min: 0, max: 4})), at: p.optional(p.at()), side: p.optional(p.str({oneOf: ['above', 'below']}))});
const INTERVAL = p.obj({from: p.math(), to: p.math(), fromOpen: p.optional(p.bool()), toOpen: p.optional(p.bool()), color: p.optional(p.int({min: 0, max: 4})), at: p.optional(p.at())});

export const meta: ComponentMeta<NumberLineParams> = {
  id: 'maths.number_line',
  version: 1,
  title: 'Number line',
  summary: 'A horizontal scale with exact ticks labelled as whole numbers, decimals or stacked fractions. Points, jump arrows with their signed amounts (+3/4), intervals and a distance bracket appear on the narration cues, and the scale can zoom in to subdivide a stretch (between 0 and 1 into quarters).',
  intents: ['locate', 'compare', 'combine', 'measure', 'represent'],
  modes: ['2d'],
  scripts: ['any'],
  cost: 1,
  params: p.obj({
    min: p.math(),
    max: p.math(),
    step: p.optional(p.math()),
    labels: p.optional(p.str({oneOf: ['auto', 'integer', 'decimal', 'fraction', 'mixed', 'none'], default: 'auto'})),
    points: p.optional(p.arr(POINT, {maxItems: 12})),
    jumps: p.optional(p.arr(JUMP, {maxItems: 8})),
    intervals: p.optional(p.arr(INTERVAL, {maxItems: 6})),
    distance: p.optional(p.obj({from: p.math(), to: p.math(), label: p.optional(p.str()), color: p.optional(p.int({min: 0, max: 4})), at: p.optional(p.at())})),
    zoom: p.optional(p.obj({from: p.math(), to: p.math(), step: p.math(), at: p.optional(p.at()), ms: p.optional(p.num({min: 300, max: 6000}))})),
    enter: p.optional(p.at()),
  }),
  examples: [
    {name: 'integers_jumps', params: {min: '-5', max: '5', jumps: [{from: '0', to: '3'}, {from: '3', to: '-1'}], points: [{value: '-1', label: 'x'}]}, ms: 9000},
    {name: 'fractions_addition', params: {min: '0', max: '2', step: '1/4', labels: 'fraction', jumps: [{from: '0', to: '3/4'}, {from: '3/4', to: '3/2'}], points: [{value: '3/2'}]}, ms: 10000},
    {name: 'zoom_quarters', params: {min: '0', max: '3', step: '1', zoom: {from: '0', to: '1', step: '1/4'}, points: [{value: '3/4', label: '3/4'}]}, ms: 10000},
    {name: 'interval_distance', params: {min: '-2', max: '8', intervals: [{from: '1', to: '6', fromOpen: true}], distance: {from: '1', to: '6'}}, ms: 8000},
  ],
  verify: (pr) => {
    const out: Issue[] = [];
    const lo = rat(pr.min), hi = rat(pr.max);
    if (!lo) out.push({path: 'min', message: `"${pr.min}" is not an exact number`, level: 'error'});
    if (!hi) out.push({path: 'max', message: `"${pr.max}" is not an exact number`, level: 'error'});
    if (!lo || !hi) return out;
    if (!lo.lt(hi)) { out.push({path: 'max', message: 'max must be greater than min', level: 'error'}); return out; }
    if (pr.step !== undefined) {
      const st = rat(pr.step);
      if (!st || st.sign() <= 0) out.push({path: 'step', message: 'step must be a positive exact number', level: 'error'});
      else if (tickValues(lo, hi, st, 200).length === 0) out.push({path: 'step', message: 'this step gives no ticks or more than 200 (too many to read)', level: 'error'});
      else if (tickValues(lo, hi, st, 200).length > 21) out.push({path: 'step', message: 'more than 21 ticks: labels will be thinned out', level: 'warning'});
    }
    const within = (v: string, path: string, a = lo, b = hi) => {
      const x = rat(v);
      if (!x) { out.push({path, message: `"${v}" is not an exact number`, level: 'error'}); return null; }
      if (x.lt(a) || x.gt(b)) out.push({path, message: `${v} lies outside the scale ${pr.min} to ${pr.max}`, level: 'error'});
      return x;
    };
    pr.points?.forEach((pt, i) => within(pt.value, `points[${i}].value`));
    pr.intervals?.forEach((iv, i) => { const a = within(iv.from, `intervals[${i}].from`), b = within(iv.to, `intervals[${i}].to`); if (a && b && a.gt(b)) out.push({path: `intervals[${i}]`, message: 'from must not be greater than to', level: 'error'}); });
    pr.jumps?.forEach((j, i) => {
      const a = within(j.from, `jumps[${i}].from`), b = within(j.to, `jumps[${i}].to`);
      if (a && b && j.label !== undefined) {
        const m = /^\s*([+\-−])\s*(.+)$/.exec(j.label);
        const stated = m ? rat((m[1] === '+' ? '' : '-') + m[2]) : null;
        if (stated && !stated.eq(b.sub(a))) out.push({path: `jumps[${i}].label`, message: `label ${j.label} is wrong: the jump from ${j.from} to ${j.to} is ${jumpText(a, b)}`, level: 'error'});
      }
    });
    if (pr.distance) { within(pr.distance.from, 'distance.from'); within(pr.distance.to, 'distance.to'); }
    if (pr.zoom) {
      const a = within(pr.zoom.from, 'zoom.from'), b = within(pr.zoom.to, 'zoom.to'), st = rat(pr.zoom.step);
      if (a && b && !a.lt(b)) out.push({path: 'zoom', message: 'zoom.from must be less than zoom.to', level: 'error'});
      if (!st || st.sign() <= 0) out.push({path: 'zoom.step', message: 'zoom.step must be a positive exact number', level: 'error'});
      else if (a && b && (tickValues(a, b, st, 40).length === 0)) out.push({path: 'zoom.step', message: 'this step gives no ticks or more than 40 inside the zoomed range', level: 'error'});
    }
    return out;
  },
  naturalMs: (pr) => 1400 + 900 * ((pr.points?.length ?? 0) + (pr.jumps?.length ?? 0) + (pr.intervals?.length ?? 0) + (pr.distance ? 1 : 0)) + (pr.zoom ? (pr.zoom.ms ?? 1600) + 800 : 0),
};
