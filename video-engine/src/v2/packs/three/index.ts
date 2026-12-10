import type {Pack} from '../../types.ts';
import meta from './meta.ts';
import {Solid} from './solid/solid.tsx';
import {UnitCubes} from './unit-cubes/unit-cubes.tsx';
import {OrbitSystem} from './orbit-system/orbit-system.tsx';
import {FractionSolids} from './fraction-solids/fraction-solids.tsx';

// Pairs each component's metadata with its React renderer.
const RENDER: Record<string, Pack['components'][number]['render']> = {
  'three.fraction_solids': FractionSolids,
  'three.solid': Solid,
  'three.unit_cubes': UnitCubes,
  'three.orbit_system': OrbitSystem,
};
const pack: Pack = {...meta, components: meta.components.map((c) => ({...c, render: RENDER[c.id]}))};
export default pack;
