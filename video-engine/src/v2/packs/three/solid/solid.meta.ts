// Metadata for three.solid (no React here: importable by plain Node).
import type {ComponentMeta} from '../../../types.ts';
import {p} from '../../../params.ts';
import {CAMERA_PRESETS} from '../lib/camera.ts';
import {SECTION_PLANES, SOLID_KINDS} from './solids.ts';
import {planSolid, verifySolid, type SolidParams} from './solid-plan.ts';

const dims = p.optional(p.obj({
  a: p.optional(p.num({min: 0.2, max: 6})), b: p.optional(p.num({min: 0.2, max: 6})), c: p.optional(p.num({min: 0.2, max: 6})),
}), {description: 'Sizes. cube: a = side. cuboid: a length, b height, c width. triangular_prism: a triangle base, b triangle height, c length. square_pyramid: a base side, b height. triangular_pyramid: a base side, b height. cylinder and cone: a radius, b height. sphere: a radius.'});
const camera = p.optional(p.obj({
  preset: p.optional(p.str({oneOf: [...CAMERA_PRESETS]})), to: p.optional(p.str({oneOf: [...CAMERA_PRESETS]})), at: p.optional(p.at()),
  ms: p.optional(p.num({min: 200, max: 8000})), sweepDeg: p.optional(p.num({min: -180, max: 180})),
}));

export const meta: ComponentMeta<SolidParams> = {
  id: 'three.solid',
  version: 1,
  title: 'Geometric solid',
  summary: 'A 3D geometric solid (cube, cuboid, cylinder, cone, sphere, triangular or square pyramid, triangular prism) that the camera orbits. On cues it counts and highlights faces, edges and vertices (counts computed from the solid), sweeps a cross-section plane through it, and unfolds into its net and folds back.',
  intents: ['define', 'represent', 'classify', 'measure', 'transform', 'construct'],
  modes: ['3d'],
  scripts: ['any'],
  cost: 3,
  params: p.obj({
    shape: p.str({oneOf: [...SOLID_KINDS], description: 'Which solid.'}),
    dims,
    counts: p.optional(p.obj({
      faces: p.optional(p.at({description: 'When faces are counted.'})),
      edges: p.optional(p.at({description: 'When edges are counted.'})),
      vertices: p.optional(p.at({description: 'When vertices are counted.'})),
      ms: p.optional(p.num({min: 300, max: 12000, description: 'Length of each count.'})),
    }), {description: 'Count and highlight faces, edges and vertices one by one, with a running counter.'}),
    section: p.optional(p.obj({
      plane: p.optional(p.str({oneOf: [...SECTION_PLANES], description: 'horizontal (default), vertical, or oblique (polyhedra only). For cylinder, cone and sphere "vertical" is the cut through the axis.'})),
      at: p.optional(p.at()), ms: p.optional(p.num({min: 500, max: 12000})),
      tiltDeg: p.optional(p.num({min: 5, max: 80})), from: p.optional(p.num({min: 0, max: 1})), to: p.optional(p.num({min: 0, max: 1})),
      label: p.optional(p.str({maxLength: 60, description: 'Text shown while the cut is on screen (for example the name of the shape of the cut).'})),
    }), {description: 'A cross-section plane sweeps through the solid and the cut shape is shown.'}),
    net: p.optional(p.obj({
      at: p.optional(p.at({description: 'When the faces start to unfold.'})), ms: p.optional(p.num({min: 500, max: 12000})),
      foldAt: p.optional(p.at({description: 'When the net folds back into the solid (omit to stay flat).'})),
    }), {description: 'Unfold the solid into its net (not for the sphere).'}),
    camera,
    labels: p.optional(p.obj({faces: p.optional(p.str({maxLength: 24})), edges: p.optional(p.str({maxLength: 24})), vertices: p.optional(p.str({maxLength: 24}))}), {description: 'Counter words; defaults come from a small en/hi/gu table.'}),
    faceColors: p.optional(p.bool({description: 'Give every face its own colour from the start.'})),
  }),
  examples: [
    {name: 'cube_counts', params: {shape: 'cube', counts: {}, camera: {preset: 'orbit'}}, ms: 12000},
    {name: 'cuboid_net', params: {shape: 'cuboid', net: {ms: 2600}}, ms: 9000},
    {name: 'pyramid_section', params: {shape: 'square_pyramid', section: {plane: 'horizontal'}}, ms: 9000},
    {name: 'cylinder_net', params: {shape: 'cylinder', net: {foldAt: {ms: 6500}}}, ms: 11000},
    {name: 'cone_counts', params: {shape: 'cone', counts: {}, camera: {preset: 'iso'}}, ms: 8000},
    {name: 'prism_net', params: {shape: 'triangular_prism', net: {}}, ms: 8000},
    {name: 'sphere_section', params: {shape: 'sphere', section: {plane: 'horizontal'}}, ms: 8000},
  ],
  verify: (params) => verifySolid(params),
  naturalMs: (params) => { try { return planSolid(params).total; } catch { return 8000; } },
};
