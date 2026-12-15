// Metadata for three.fraction_solids (no React here: importable by plain Node).
import type {ComponentMeta} from '../../../types.ts';
import {p} from '../../../params.ts';
import {WHOLES} from './geometry.ts';
import {FRAC_OPS, planFractions, verifyFractions, type FractionParams} from './fraction-plan.ts';
import {CAMERA_PRESETS} from '../lib/camera.ts';

export type FractionSolidsParams = FractionParams & {
  splitAt?: unknown; shadeAt?: unknown; resliceAt?: unknown; moveAt?: unknown; joinAt?: unknown;
  camera?: {preset?: string; to?: string; at?: unknown; ms?: number; sweepDeg?: number};
  equation?: boolean;
};

const whole = p.optional(p.str({oneOf: [...WHOLES], description: 'The solid that is divided: bar (slab), cylinder (cake), sphere, cube. Default bar.'}));

export const meta: ComponentMeta<FractionSolidsParams> = {
  id: 'three.fraction_solids',
  version: 1,
  title: 'Fraction solids',
  summary: 'A 3D solid (bar, cylinder cake, sphere or cube) cut into n exactly equal parts that separate, k of them coloured as the numerator; optionally a second solid to compare, add, subtract, or re-slice into a common number of parts or into equivalent parts. Phases follow narration cues.',
  intents: ['partition', 'compare', 'combine', 'represent', 'transform'],
  modes: ['3d'],
  scripts: ['any'],
  cost: 3,
  params: p.obj({
    whole,
    parts: p.int({min: 1, max: 24, description: 'Number of equal parts (the denominator).'}),
    shaded: p.int({min: 0, max: 24, description: 'Parts coloured as the numerator (0 to parts).'}),
    second: p.optional(p.obj({
      whole,
      parts: p.int({min: 1, max: 24, description: 'Second object: parts. For "equivalent" this is the target number of parts.'}),
      shaded: p.optional(p.int({min: 0, max: 24, description: 'Second object: shaded parts (derived for "equivalent").'})),
    })),
    operation: p.optional(p.str({oneOf: [...FRAC_OPS], description: 'show (default) | compare | add | subtract | equivalent. Everything shown is computed exactly from the integers.'})),
    commonParts: p.optional(p.bool({description: 'Re-slice unlike denominators into the common number of parts (default true).'})),
    join: p.optional(p.bool({description: 'Put the parts back together at the end (default true).'})),
    splitAt: p.optional(p.at({description: 'When the parts separate.'})),
    shadeAt: p.optional(p.at({description: 'When the numerator parts are coloured.'})),
    resliceAt: p.optional(p.at({description: 'When each object is re-cut into the common (or equivalent) number of parts.'})),
    moveAt: p.optional(p.at({description: 'When the parts move: lift to compare, slide in to add, lift away to subtract.'})),
    joinAt: p.optional(p.at({description: 'When the parts come back together.'})),
    equation: p.optional(p.bool({description: 'Write the fractions under the solids (default true).'})),
    camera: p.optional(p.obj({
      preset: p.optional(p.str({oneOf: [...CAMERA_PRESETS]})),
      to: p.optional(p.str({oneOf: [...CAMERA_PRESETS]})),
      at: p.optional(p.at()),
      ms: p.optional(p.num({min: 200, max: 8000})),
      sweepDeg: p.optional(p.num({min: -180, max: 180})),
    })),
  }),
  examples: [
    {name: 'cake_three_eighths', params: {whole: 'cylinder', parts: 8, shaded: 3}, ms: 7000},
    {name: 'compare_bars', params: {whole: 'bar', parts: 3, shaded: 2, operation: 'compare', second: {parts: 4, shaded: 3}}, ms: 11000},
    {name: 'add_unlike', params: {whole: 'cylinder', parts: 4, shaded: 3, operation: 'add', second: {parts: 6, shaded: 1}}, ms: 12000},
    {name: 'equivalent_sphere', params: {whole: 'sphere', parts: 2, shaded: 1, operation: 'equivalent', second: {parts: 8}}, ms: 9000},
    {name: 'subtract_cube', params: {whole: 'cube', parts: 8, shaded: 5, operation: 'subtract', second: {parts: 8, shaded: 2}}, ms: 10000},
  ],
  verify: (params) => verifyFractions(params),
  naturalMs: (params) => {
    try { return planFractions(params).total; } catch { return 8000; }
  },
};
