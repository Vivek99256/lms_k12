import type {PackMeta} from '../../types.ts';
import {meta as fractionSolids} from './fraction-solids/fraction-solids.meta.ts';
import {meta as solid} from './solid/solid.meta.ts';
import {meta as unitCubes} from './unit-cubes/unit-cubes.meta.ts';
import {meta as orbitSystem} from './orbit-system/orbit-system.meta.ts';

// One `ComponentMeta` per component, each defined in its own `*.meta.ts` (no React in this module: importable by plain Node).
const meta: PackMeta = {
  id: 'three',
  title: '3D objects',
  summary: 'Embedded 3D educational objects in a sized region (fractions of a solid, geometric solids with nets and cross-sections, unit-cube volume, orbiting bodies), driven by the same cues as 2D.',
  guidance: [
    '3D is for ideas whose meaning is depth, volume, or a shape that turns, unfolds, or is cut. It costs 3 on the slide budget, so use it for at most one panel per slide, and give it a large region (at least about half the slide).',
    'Use three.fraction_solids when a fraction should be seen as equal parts of a real solid (bar, cube, cylinder cake, sphere) and the operation changes the parts: equivalent fractions (re-slicing), add or subtract with unlike denominators, comparing two fractions.',
    'Use three.solid for faces, edges and vertices of a cube, cuboid, cylinder, cone, triangular prism, square pyramid or sphere; for a net that folds or unfolds (cube, cuboid, prism, pyramid, cylinder, cone); and for a cross-section sweep (horizontal or vertical plane).',
    'Use three.unit_cubes when volume is built from unit cubes layer by layer, or when a box is packed with a given number of cubes.',
    'Use three.orbit_system for bodies that move around a centre (planets and moons, electron shells, a wheel on an axle); name the bodies and highlight one at a time with cues.',
    'Do NOT use 3D when a flat picture says the same thing: a fraction of a circle or bar with no operation (use a 2D fraction or bar model), plane shapes, number lines, graphs, tables and charts (use the maths and diagrams packs), a labelled diagram of a structure (use diagrams), or anything that is mostly text.',
    'Also avoid 3D for more than about six items to count, for steps that need exact reading of small numbers, and when the slide already holds another 3D panel.',
    'Set the camera with the preset names front, iso, top or orbit; a cue can move it from one preset to another. Say what to look at in the narration, because the camera moves slowly.',
  ].join(' '),
  components: [fractionSolids, solid, unitCubes, orbitSystem],
};
export default meta;
