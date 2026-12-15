// Camera chooser: for every camera key it tries the reviewed angles with the SAME solver the renderer uses and keeps the one where the
// focused objects are inside the picture and nothing overlaps on screen. Deterministic, a few milliseconds, no model call.
import type {SceneSpec2} from '../types.ts';
import {timeOf} from '../validate2.ts';
import {screenStats} from './measure.ts';

const ANGLES = ['three_quarter', 'front', 'right', 'low', 'left', 'high', 'top'];

export function optimiseCamera(spec0: SceneSpec2, starts: number[], dur: number, prevAngle?: string): {spec: SceneSpec2; notes: string[]} {
  let spec: SceneSpec2 = {...spec0, camera: spec0.camera.map((k) => ({...k}))};
  const notes: string[] = [];
  let changed = 0;
  for (let i = 0; i < spec.camera.length; i++) {
    const t0 = timeOf(spec.camera[i].at, starts), t1 = i + 1 < spec.camera.length ? timeOf(spec.camera[i + 1].at, starts) : dur;
    const probes = [Math.min(t1 - 0.2, t0 + 1.6), Math.min(t1 - 0.2, (t0 + t1) / 2 + 0.6)].filter((t) => t > t0 + 0.4);
    if (!probes.length) continue;
    const prev = i ? spec.camera[i - 1].angle : prevAngle;
    const cost = (angle: string) => {
      const cand: SceneSpec2 = {...spec, camera: spec.camera.map((k, j) => (j === i ? {...k, angle} : k))};
      let c = 0;
      for (const t of probes) { const s = screenStats(cand, starts, dur, t); c += s.off * 2 + (s.clash ? 3 : 0); }
      return c / probes.length + (angle === prev ? 0.75 : 0);
    };
    const own = spec.camera[i].angle;
    let best = own, bestC = cost(own);
    for (const a of ANGLES) { if (a === own) continue; const c = cost(a); if (c < bestC - 0.01) { best = a; bestC = c; } }
    if (best !== own) { spec = {...spec, camera: spec.camera.map((k, j) => (j === i ? {...k, angle: best} : k))}; changed++; }
  }
  if (changed) notes.push(`camera: ${changed} angle(s) chosen for readability`);
  return {spec, notes};
}
