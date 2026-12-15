import type {CamKey, V3} from '../spec/types';
import {ease, clamp} from '../lib/anim';
import {addV, lerpV} from './common';
import type {Sent} from '../lib/manifest';
import {at} from '../lib/manifest';

export type Refs = {ball: V3; guide: V3; car: V3};
type RK = {t: number; pos: (r: Refs) => V3; look: (r: Refs) => V3; fov: number};

export function resolveCamera(keys: CamKey[], sentences: Sent[], defaultFov = 42): RK[] {
  return keys
    .map((k): RK => ({
      t: at(k.at, sentences),
      pos: (r) => ('abs' in k.pos ? k.pos.abs : addV(r[k.pos.rel], k.pos.off)),
      look: (r) => (typeof k.look === 'string' ? (k.look === 'guide' ? addV(r.guide, [0, 1.4, 0]) : k.look === 'car' ? addV(r.car, [0, 0.9, 0]) : r[k.look]) : k.look),
      fov: k.fov ?? defaultFov,
    }))
    .sort((a, b) => a.t - b.t);
}

/** Camera for time t: eased moves between keys, hard cuts where two keys share (almost) the same time. */
export function cameraAt(keys: RK[], t: number, r: Refs): {pos: V3; look: V3; fov: number} {
  let i = 0;
  for (let j = 0; j < keys.length; j++) if (keys[j].t <= t) i = j;
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  const span = b.t - a.t;
  const k = span < 0.02 ? 0 : ease.inOutCubic(clamp((t - a.t) / span));
  const pos = lerpV(a.pos(r), b.pos(r), k);
  // slight hand-held drift so the camera never looks locked off
  const drift: V3 = [Math.sin(t * 0.7) * 0.05, Math.sin(t * 0.93 + 1) * 0.035, Math.sin(t * 0.55 + 2) * 0.05];
  return {pos: addV(pos, drift), look: lerpV(a.look(r), b.look(r), k), fov: a.fov + (b.fov - a.fov) * k};
}
