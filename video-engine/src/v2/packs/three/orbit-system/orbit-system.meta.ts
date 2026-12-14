// Metadata for three.orbit_system (no React here: importable by plain Node).
import type {ComponentMeta} from '../../../types.ts';
import {p} from '../../../params.ts';
import {CAMERA_PRESETS} from '../lib/camera.ts';
import {verifyOrbit, type OrbitParams} from './orbit-math.ts';

const body = p.obj({
  id: p.optional(p.str({maxLength: 24, description: 'Id used by `parent` and `highlight` (default b0, b1, ...).'})),
  name: p.optional(p.str({maxLength: 40, description: 'Label shown next to the body.'})),
  radius: p.num({min: 0.02, max: 6, description: 'Display radius.'}),
  orbit: p.optional(p.num({min: 0, max: 40, description: 'Distance from its parent (or the centre). 0 = sits at the parent.'})),
  period: p.optional(p.num({min: -100, max: 100, description: 'Relative time for one orbit (default 1). Negative = the other way.'})),
  phase: p.optional(p.num({min: -360, max: 360, description: 'Starting angle in degrees.'})),
  tilt: p.optional(p.num({min: -90, max: 90, description: 'Tilt of its own axis in degrees (shows an axis line).'})),
  incline: p.optional(p.num({min: -90, max: 90, description: 'Tilt of its orbit plane in degrees.'})),
  spin: p.optional(p.num({min: -50, max: 50, description: 'Rotations about its own axis per cycle.'})),
  parent: p.optional(p.str({maxLength: 24, description: 'Id of the body it orbits (a moon orbits a planet).'})),
  color: p.optional(p.int({min: 0, max: 4, description: 'Accent colour index.'})),
  ring: p.optional(p.obj({inner: p.num({min: 0.02, max: 12}), outer: p.num({min: 0.02, max: 12})})),
  showOrbit: p.optional(p.bool()),
  label: p.optional(p.bool({description: 'Show the name label (default true when it has a name).'})),
});

export const meta: ComponentMeta<OrbitParams> = {
  id: 'three.orbit_system',
  version: 1,
  title: 'Orbiting bodies',
  summary: 'Bodies that orbit and spin from a data list: spheres with axial tilt, rings, orbit lines and moons around a parent, with name labels and a cue-driven highlight of one body at a time. Subject-agnostic: planets, an atom with electron shells, a wheel on an axle, a clock.',
  intents: ['represent', 'sequence', 'relate', 'define', 'compare'],
  modes: ['3d'],
  scripts: ['any'],
  cost: 3,
  params: p.obj({
    bodies: p.arr(body, {minItems: 1, maxItems: 16, description: 'The first body without an orbit sits at the centre.'}),
    cycles: p.optional(p.num({min: 0.1, max: 40, description: 'Revolutions of a period-1 body over the run (default 2).'})),
    runMs: p.optional(p.num({min: 1000, max: 120000, description: 'How long the motion lasts (default 12000).'})),
    startAt: p.optional(p.at({description: 'When the motion starts.'})),
    showOrbits: p.optional(p.bool({description: 'Draw orbit lines (default true).'})),
    highlight: p.optional(p.arr(p.obj({at: p.at(), body: p.str({maxLength: 24}), ms: p.optional(p.num({min: 200, max: 6000}))}), {maxItems: 16, description: 'In order: at each cue one body is emphasised and the others quieten.'})),
    camera: p.optional(p.obj({
      preset: p.optional(p.str({oneOf: [...CAMERA_PRESETS]})), to: p.optional(p.str({oneOf: [...CAMERA_PRESETS]})), at: p.optional(p.at()),
      ms: p.optional(p.num({min: 200, max: 8000})), sweepDeg: p.optional(p.num({min: -180, max: 180})),
    })),
  }),
  examples: [
    {
      name: 'star_and_planets',
      params: {
        bodies: [
          {id: 'star', name: 'Star', radius: 1.1, color: 2, spin: 0.5},
          {id: 'a', name: 'Planet A', radius: 0.3, orbit: 2.6, period: 1, phase: 20, tilt: 23, color: 1, spin: 6, incline: 4},
          {id: 'b', name: 'Planet B', radius: 0.42, orbit: 4, period: 2.2, phase: 140, color: 0, tilt: 12, spin: 3, incline: -3},
          {id: 'moon', name: 'Moon', radius: 0.12, orbit: 0.85, period: 0.25, parent: 'b', color: 4},
          {id: 'c', name: 'Planet C', radius: 0.5, orbit: 5.8, period: 4.5, phase: 250, color: 3, tilt: 27, ring: {inner: 0.75, outer: 1.15}, spin: 2},
        ],
        cycles: 2, runMs: 12000,
        highlight: [{at: {ms: 2500}, body: 'a'}, {at: {ms: 5000}, body: 'moon'}, {at: {ms: 8000}, body: 'c'}],
        camera: {preset: 'iso', sweepDeg: 40},
      },
      ms: 14000,
    },
    {
      name: 'shells_around_a_nucleus',
      params: {
        bodies: [
          {id: 'n', name: 'Nucleus', radius: 0.5, color: 4},
          {id: 'e1', name: 'Shell 1', radius: 0.14, orbit: 1.5, period: 1, color: 0},
          {id: 'e2', radius: 0.14, orbit: 1.5, period: 1, phase: 180, color: 0},
          {id: 'e3', name: 'Shell 2', radius: 0.14, orbit: 2.6, period: 1.8, incline: 60, color: 1},
          {id: 'e4', radius: 0.14, orbit: 2.6, period: 1.8, phase: 180, incline: 60, color: 1},
        ],
        cycles: 3, runMs: 10000,
        camera: {preset: 'orbit'},
      },
      ms: 11000,
    },
  ],
  verify: (params) => verifyOrbit(params),
  naturalMs: (params) => (params.runMs ?? 12000) + 1500,
};
