// diagrams.chart: metadata (no React). Bar, grouped bar, line, pie, donut and histogram from data.
import type {ComponentMeta, Issue, At} from '../../../types.ts';
import {p} from '../../../params.ts';
import {atOpt, colorIdx, titleOpt} from '../lib/schema.ts';
import {err, warn} from '../lib/issue.ts';

export type ChartKind = 'bar' | 'hbar' | 'line' | 'pie' | 'donut' | 'histogram';
export type ChartSeries = {name: string; values: number[]; color?: number};
export type ChartParams = {
  kind: ChartKind; title?: string; categories?: string[]; series?: ChartSeries[];
  data?: number[]; bins?: {from: number; to: number; count: number}[]; binWidth?: number; binStart?: number;
  axis?: {min?: number; max?: number; step?: number; label?: string}; categoryLabel?: string;
  valueLabels?: boolean; decimals?: number; prefix?: string; suffix?: string; indian?: boolean; legend?: boolean;
  highlight?: {category: number; series?: number; at?: At}; showPercent?: boolean; centerLabel?: string; at?: At;
};

export const meta: ComponentMeta<ChartParams> = {
  id: 'diagrams.chart', version: 1, title: 'Chart',
  summary: 'Data as vertical or horizontal bars (grouped for several series), a line chart, a pie or donut, or a histogram of raw values. Bars grow with a stagger, value labels appear, the axis uses readable tick steps, and one datum can be highlighted on a cue while the rest dims.',
  intents: ['compare', 'plot', 'measure', 'represent', 'classify', 'emphasise'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({
    kind: p.str({oneOf: ['bar', 'hbar', 'line', 'pie', 'donut', 'histogram']}),
    title: titleOpt,
    categories: p.optional(p.arr(p.str({maxLength: 60}), {maxItems: 24})),
    series: p.optional(p.arr(p.obj({name: p.str({maxLength: 40}), values: p.arr(p.num(), {maxItems: 24}), color: colorIdx}), {minItems: 1, maxItems: 5})),
    data: p.optional(p.arr(p.num(), {minItems: 1, maxItems: 5000})),
    bins: p.optional(p.arr(p.obj({from: p.num(), to: p.num(), count: p.num({min: 0})}), {maxItems: 60})),
    binWidth: p.optional(p.num({min: 0})), binStart: p.optional(p.num()),
    axis: p.optional(p.obj({min: p.optional(p.num()), max: p.optional(p.num()), step: p.optional(p.num({min: 0})), label: p.optional(p.str({maxLength: 40}))})),
    categoryLabel: p.optional(p.str({maxLength: 40})),
    valueLabels: p.optional(p.bool({default: true})),
    decimals: p.optional(p.int({min: 0, max: 4})), prefix: p.optional(p.str({maxLength: 4})), suffix: p.optional(p.str({maxLength: 6})),
    indian: p.optional(p.bool({description: 'Indian digit grouping (12,34,567).'})),
    legend: p.optional(p.bool()),
    highlight: p.optional(p.obj({category: p.int({min: 0}), series: p.optional(p.int({min: 0})), at: p.optional(p.at())})),
    showPercent: p.optional(p.bool({description: 'Pie and donut: label slices with their percentage.'})),
    centerLabel: p.optional(p.str({maxLength: 30})),
    at: atOpt,
  }),
  examples: [
    {name: 'grouped_bars', ms: 8000, params: {kind: 'bar', title: 'Marks by term', categories: ['Term 1', 'Term 2', 'Term 3'], series: [{name: 'Class A', values: [62, 71, 80]}, {name: 'Class B', values: [55, 68, 74]}], axis: {label: 'Marks'}, highlight: {category: 2, at: {ms: 5200}}}},
    {name: 'line', ms: 8000, params: {kind: 'line', categories: ['2019', '2020', '2021', '2022', '2023'], series: [{name: 'North', values: [12, 18, 15, 24, 30]}, {name: 'South', values: [8, 10, 17, 19, 22]}], axis: {min: 0}, highlight: {category: 3, series: 0, at: {ms: 5200}}}},
    {name: 'pie', ms: 8000, params: {kind: 'pie', categories: ['Water', 'Fuel', 'Food', 'Other'], series: [{name: 'Share', values: [30, 20, 35, 15]}], showPercent: true, highlight: {category: 2, at: {ms: 5200}}}},
    {name: 'donut', ms: 8000, params: {kind: 'donut', categories: ['Done', 'In progress', 'Not started'], series: [{name: 'Tasks', values: [18, 7, 5]}], centerLabel: 'Tasks', showPercent: true}},
    {name: 'histogram', ms: 8000, params: {kind: 'histogram', data: [41, 45, 47, 52, 53, 55, 58, 61, 62, 63, 64, 66, 67, 68, 71, 72, 74, 78, 81, 84, 88, 92], binWidth: 10, axis: {label: 'Students'}, categoryLabel: 'Score'}},
    {name: 'horizontal_bars', ms: 8000, params: {kind: 'hbar', categories: ['Cricket', 'Football', 'Kabaddi', 'Badminton', 'Athletics'], series: [{name: 'Students', values: [34, 28, 19, 15, 9]}], highlight: {category: 0, at: {ms: 4200}}}},
  ],
  verify: (params): Issue[] => {
    const out: Issue[] = [];
    const n = params.categories?.length ?? 0;
    if (params.kind === 'histogram') {
      if (!params.data && !params.bins) out.push(err('data', 'a histogram needs raw values in "data" or prepared "bins"'));
      (params.bins ?? []).forEach((b, i) => { if (!(b.from < b.to)) out.push(err(`bins[${i}]`, 'bin start must be smaller than its end')); });
      return out;
    }
    if (!params.series?.length) { out.push(err('series', 'at least one series is needed')); return out; }
    if (n === 0) out.push(err('categories', 'categories are needed for this kind of chart'));
    params.series.forEach((s, i) => {
      if (n && s.values.length !== n) out.push(err(`series[${i}].values`, `has ${s.values.length} values but there are ${n} categories`));
      if (s.values.some((v) => !Number.isFinite(v))) out.push(err(`series[${i}].values`, 'values must be numbers'));
      if ((params.kind === 'pie' || params.kind === 'donut') && s.values.some((v) => v < 0)) out.push(err(`series[${i}].values`, 'a pie cannot show negative values'));
    });
    if ((params.kind === 'pie' || params.kind === 'donut')) {
      if (params.series.length > 1) out.push(warn('series', 'a pie shows only the first series'));
      if ((params.series[0].values.reduce((a, b) => a + (b > 0 ? b : 0), 0)) <= 0) out.push(err('series[0].values', 'a pie needs at least one positive value'));
      if (n > 8) out.push(warn('categories', 'more than 8 slices are hard to tell apart'));
    }
    if (params.highlight && params.highlight.category >= n) out.push(err('highlight.category', 'refers to a category that does not exist'));
    if (params.highlight?.series !== undefined && params.highlight.series >= params.series.length) out.push(err('highlight.series', 'refers to a series that does not exist'));
    if (params.axis?.min !== undefined && params.axis.max !== undefined && params.axis.min >= params.axis.max) out.push(err('axis', 'min must be smaller than max'));
    return out;
  },
  naturalMs: (params) => 1500 + 250 * (params.categories?.length ?? params.bins?.length ?? 8),
};
export default meta;
