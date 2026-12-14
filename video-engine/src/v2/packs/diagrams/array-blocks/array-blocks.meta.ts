// diagrams.array_blocks: metadata (no React). Counters in arrays, base-ten tiles, tally marks and groups of counters, with partition and regroup animations.
import type {ComponentMeta, Issue, At} from '../../../types.ts';
import {p} from '../../../params.ts';
import {atOpt, colorIdx, pair, titleOpt} from '../lib/schema.ts';
import {err, warn} from '../lib/issue.ts';
import {MAX_BLOCK_VALUE, decompose, regroupStates} from '../lib/blocks.ts';

export type ArrayHighlight = {rows?: [number, number]; cols?: [number, number]; at?: At; color?: number; label?: string};
export type ArrayBlocksParams = {
  mode: 'array' | 'base_ten' | 'tally' | 'groups'; title?: string;
  rows?: number; cols?: number; shape?: 'counter' | 'square'; showCounts?: boolean; showProduct?: boolean;
  partition?: {axis: 'cols' | 'rows'; at: number; split?: At};
  highlights?: ArrayHighlight[];
  value?: number; regroup?: {from: 'hundreds' | 'tens' | 'ones'; mode?: 'break' | 'make'; at?: At}; showValue?: boolean;
  count?: number;
  groups?: number[]; groupLabels?: string[]; merge?: At;
  labels?: {hundreds?: string; tens?: string; ones?: string};
};

const MAX_CELLS = 400;
export const meta: ComponentMeta<ArrayBlocksParams> = {
  id: 'diagrams.array_blocks', version: 1, title: 'Arrays and blocks',
  summary: 'Concrete counting models. An array of counters or squares (rows x columns, the multiplication or area model) that can be partitioned and highlighted in parts; base-ten flats, rods and units for a number, with a regroup animation (one ten becomes ten ones, or ten ones make a ten); tally marks in fives; groups of counters that merge into one total.',
  intents: ['represent', 'combine', 'partition', 'compare', 'measure', 'define', 'transform'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({
    mode: p.str({oneOf: ['array', 'base_ten', 'tally', 'groups']}),
    title: titleOpt,
    rows: p.optional(p.int({min: 1, max: 20})), cols: p.optional(p.int({min: 1, max: 20})),
    shape: p.optional(p.str({oneOf: ['counter', 'square']})),
    showCounts: p.optional(p.bool({description: 'Show the number of rows and columns beside the array.'})),
    showProduct: p.optional(p.bool({description: 'Show "rows x cols = total" (computed).'})),
    partition: p.optional(p.obj({axis: p.str({oneOf: ['cols', 'rows']}), at: p.int({min: 1}), split: p.optional(p.at())})),
    highlights: p.optional(p.arr(p.obj({rows: p.optional(pair), cols: p.optional(pair), at: atOpt, color: colorIdx, label: p.optional(p.str({maxLength: 30}))}), {maxItems: 6})),
    value: p.optional(p.int({min: 0, max: MAX_BLOCK_VALUE})),
    regroup: p.optional(p.obj({from: p.str({oneOf: ['hundreds', 'tens', 'ones']}), mode: p.optional(p.str({oneOf: ['break', 'make']})), at: atOpt})),
    showValue: p.optional(p.bool({default: true})),
    count: p.optional(p.int({min: 0, max: 100})),
    groups: p.optional(p.arr(p.int({min: 0, max: 30}), {minItems: 1, maxItems: 6})),
    groupLabels: p.optional(p.arr(p.str({maxLength: 24}), {maxItems: 6})),
    merge: atOpt,
    labels: p.optional(p.obj({hundreds: p.optional(p.str({maxLength: 20})), tens: p.optional(p.str({maxLength: 20})), ones: p.optional(p.str({maxLength: 20}))})),
  }),
  examples: [
    {name: 'array_product', ms: 9000, params: {mode: 'array', rows: 4, cols: 6, showCounts: true, showProduct: true, highlights: [{rows: [0, 1], cols: [0, 5], at: {ms: 5000}, color: 1, label: 'Top two rows'}]}},
    {name: 'array_partition', ms: 9000, params: {mode: 'array', rows: 4, cols: 7, shape: 'square', showCounts: true, showProduct: true, partition: {axis: 'cols', at: 3, split: {ms: 4000}}}},
    {name: 'base_ten_regroup', ms: 9000, params: {mode: 'base_ten', value: 243, regroup: {from: 'tens', mode: 'break', at: {ms: 3500}}}},
    {name: 'base_ten_make', ms: 9000, params: {mode: 'base_ten', value: 138, regroup: {from: 'ones', mode: 'make', at: {ms: 3500}}}},
    {name: 'tally', ms: 7000, params: {mode: 'tally', count: 17}},
    {name: 'groups_merge', ms: 9000, params: {mode: 'groups', groups: [5, 3, 4], merge: {ms: 4500}}},
  ],
  verify: (params): Issue[] => {
    const out: Issue[] = [];
    if (params.mode === 'array') {
      if (!params.rows || !params.cols) out.push(err('rows', 'an array needs rows and cols'));
      else {
        if (params.rows * params.cols > MAX_CELLS) out.push(err('rows', `more than ${MAX_CELLS} cells`));
        const pt = params.partition;
        if (pt) {
          const n = pt.axis === 'cols' ? params.cols : params.rows;
          if (pt.at >= n) out.push(err('partition.at', `must be smaller than the number of ${pt.axis} (${n})`));
        }
        (params.highlights ?? []).forEach((h, i) => {
          for (const [k, lim] of [['rows', params.rows!], ['cols', params.cols!]] as const) {
            const r = h[k];
            if (r && (r[0] > r[1] || r[0] < 0 || r[1] >= lim)) out.push(err(`highlights[${i}].${k}`, `must be a range inside 0..${lim - 1}`));
          }
        });
      }
    } else if (params.mode === 'base_ten') {
      if (params.value === undefined) out.push(err('value', 'base-ten blocks need a value'));
      else if (params.regroup) {
        const mode = params.regroup.mode ?? 'break';
        if (!regroupStates(params.value, params.regroup.from, mode)) {
          const d = decompose(params.value);
          out.push(err('regroup', mode === 'break' ? `cannot break ${params.regroup.from}: the number ${params.value} has ${d[params.regroup.from]} of them` : `cannot make from ${params.regroup.from}: the number ${params.value} has no tile of the next level up to break`));
        }
      }
    } else if (params.mode === 'tally') {
      if (params.count === undefined) out.push(err('count', 'tally marks need a count'));
    } else if (params.mode === 'groups') {
      if (!params.groups?.length) out.push(err('groups', 'give the number of counters in each group'));
      else {
        if (params.groups.reduce((a, b) => a + b, 0) > 60) out.push(warn('groups', 'more than 60 counters will be small'));
        if (params.groupLabels && params.groupLabels.length !== params.groups.length) out.push(warn('groupLabels', 'should have one label per group'));
      }
    }
    return out;
  },
  naturalMs: (params) => (params.mode === 'array' ? 2600 : params.mode === 'base_ten' ? (params.regroup ? 6000 : 2400) : params.mode === 'tally' ? 1500 + 90 * (params.count ?? 0) : 5000),
};
export default meta;
