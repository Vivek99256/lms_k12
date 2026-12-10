import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {MAX_PARTS, MAX_WHOLES, readModelFraction, wholesFor} from './fraction-model-layout.ts';

export type FractionModelParams = {
  /** One to three fractions as text: `3/4`, `7/4`, `1 3/4`, `0.75`. */
  fractions: string[];
  kind?: 'bar' | 'circle' | 'grid';
  /** Colour the first n parts (default true). False shows only the equal partition. */
  shade?: boolean;
  /** Bars only: a guide line through the shaded edge of the first fraction so equal or unequal amounts can be seen across rows. */
  overlay?: boolean;
  /** Write the exact comparison (`3/4 > 2/3`) under two models (default true). */
  relation?: boolean;
  /** Show each fraction's name beside or under its model (default true). */
  showLabels?: boolean;
  enter?: At;
  shadeAt?: At;
  labelAt?: At;
};

export const meta: ComponentMeta<FractionModelParams> = {
  id: 'maths.fraction_model',
  version: 1,
  title: 'Fraction model',
  summary: 'Draws a fraction as a bar, a circle or a grid: the whole is cut into equal parts, then the parts are shaded one by one. Two or three models can be compared, and bars can carry a guide line so equivalent fractions line up. Improper fractions use several wholes.',
  intents: ['represent', 'partition', 'compare', 'define'],
  modes: ['2d'],
  scripts: ['any'],
  cost: 1,
  params: p.obj({
    fractions: p.arr(p.math(), {minItems: 1, maxItems: 3}),
    kind: p.optional(p.str({oneOf: ['bar', 'circle', 'grid'], default: 'bar'})),
    shade: p.optional(p.bool({default: true})),
    overlay: p.optional(p.bool({default: false})),
    relation: p.optional(p.bool({default: true})),
    showLabels: p.optional(p.bool({default: true})),
    enter: p.optional(p.at()),
    shadeAt: p.optional(p.at()),
    labelAt: p.optional(p.at()),
  }),
  examples: [
    {name: 'three_quarters', params: {fractions: ['3/4'], kind: 'bar'}, ms: 5000},
    {name: 'equivalent_bars', params: {fractions: ['1/2', '2/4', '4/8'], kind: 'bar', overlay: true}, ms: 7000},
    {name: 'compare_circles', params: {fractions: ['3/4', '2/3'], kind: 'circle'}, ms: 6000},
    {name: 'improper_grid', params: {fractions: ['5/4'], kind: 'grid'}, ms: 5000},
  ],
  verify: (pr) => {
    const out: Issue[] = [];
    let maxW = 1;
    pr.fractions.forEach((f, i) => {
      const m = readModelFraction(f);
      if (!m) { out.push({path: `fractions[${i}]`, message: `"${f}" is not a non-negative fraction this picture can show`, level: 'error'}); return; }
      if (m.d > MAX_PARTS) out.push({path: `fractions[${i}]`, message: `${m.d} equal parts is too many to draw clearly (limit ${MAX_PARTS})`, level: 'error'});
      if (m.d < 1) out.push({path: `fractions[${i}]`, message: 'the denominator must be at least 1', level: 'error'});
      maxW = Math.max(maxW, wholesFor(m));
    });
    if (maxW > MAX_WHOLES) out.push({path: 'fractions', message: `needs ${maxW} wholes; at most ${MAX_WHOLES} can be drawn`, level: 'error'});
    if (pr.overlay && (pr.kind ?? 'bar') !== 'bar') out.push({path: 'overlay', message: 'the guide line only exists for bars', level: 'warning'});
    return out;
  },
  naturalMs: (pr) => 900 + (pr.shade === false ? 0 : 1100) + 400 * Math.max(0, pr.fractions.length - 1),
};
