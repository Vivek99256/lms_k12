// Metadata for three.unit_cubes (no React here: importable by plain Node).
import type {ComponentMeta} from '../../../types.ts';
import {p} from '../../../params.ts';
import {CAMERA_PRESETS} from '../lib/camera.ts';
import {MAX_CUBES, planUnitCubes, verifyUnitCubes, type UnitCubesParams} from './unit-cubes-plan.ts';

export const meta: ComponentMeta<UnitCubesParams> = {
  id: 'three.unit_cubes',
  version: 1,
  title: 'Unit cubes',
  summary: 'Unit cubes drop in and stack layer by layer to build a length by width by height block, with a layer counter, a running cube count and the volume written from the dimensions. With a smaller count it shows a partly filled box (packing, capacity, density).',
  intents: ['measure', 'construct', 'represent', 'combine'],
  modes: ['3d'],
  scripts: ['any'],
  cost: 3,
  params: p.obj({
    length: p.int({min: 1, max: 12, description: 'Cubes along the length.'}),
    width: p.int({min: 1, max: 12, description: 'Cubes along the width.'}),
    height: p.int({min: 1, max: 12, description: `Layers. length x width x height must be at most ${MAX_CUBES}.`}),
    count: p.optional(p.int({min: 1, max: MAX_CUBES, description: 'Cubes placed (default: all). Fewer shows a partly filled box.'})),
    showContainer: p.optional(p.bool({description: 'Draw the full box as an outline (default true when count is below the full block).'})),
    colorBy: p.optional(p.str({oneOf: ['layer', 'single'], description: 'layer (default): each layer has its own colour.'})),
    buildAt: p.optional(p.at({description: 'When the first layer starts.'})),
    layerAt: p.optional(p.arr(p.at(), {maxItems: 12, description: 'One cue per layer.'})),
    showFormula: p.optional(p.bool({description: 'Write length x width x height = volume at the end (default true).'})),
    unit: p.optional(p.str({maxLength: 12, description: 'Unit written after the volume, for example cm³.'})),
    labels: p.optional(p.obj({layer: p.optional(p.str({maxLength: 20})), cubes: p.optional(p.str({maxLength: 20})), volume: p.optional(p.str({maxLength: 20}))})),
    camera: p.optional(p.obj({
      preset: p.optional(p.str({oneOf: [...CAMERA_PRESETS]})), to: p.optional(p.str({oneOf: [...CAMERA_PRESETS]})), at: p.optional(p.at()),
      ms: p.optional(p.num({min: 200, max: 8000})), sweepDeg: p.optional(p.num({min: -180, max: 180})),
    })),
  }),
  examples: [
    {name: 'block_4x3x2', params: {length: 4, width: 3, height: 2, unit: 'cm³'}, ms: 9000},
    {name: 'packing_box', params: {length: 4, width: 4, height: 3, count: 30, showContainer: true, colorBy: 'single'}, ms: 10000},
  ],
  verify: (params) => verifyUnitCubes(params),
  naturalMs: (params) => { try { return planUnitCubes(params).total; } catch { return 8000; } },
};
