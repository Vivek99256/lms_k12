// A camera that is only ever a continuous function of the frame: each shot says where the camera looks, and a change of shot is a long smooth
// blend (never a cut). The position blends linearly, the zoom blends in log space so a push-in feels even. Pure functions: easy to test for jumps.
import {samplePath, type LineMotion, type Stages} from './line.ts';

export type Cam = {cx: number; z: number};
export type Shot = {t: number; at: (frame: number) => Cam};

const smoother = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * c * (c * (c * 6 - 15) + 10); };

export function cameraAt(shots: Shot[], frame: number, lead = 36): Cam {
  let k = 0;
  for (let i = 0; i < shots.length; i++) if (frame >= shots[i].t - lead) k = i;
  const cur = shots[k].at(frame);
  if (k === 0) return cur;
  const w = smoother((frame - (shots[k].t - lead)) / (2 * lead));
  if (w >= 1) return cur;
  const prev = shots[k - 1].at(frame);
  return {cx: prev.cx + (cur.cx - prev.cx) * w, z: Math.exp(Math.log(prev.z) + (Math.log(cur.z) - Math.log(prev.z)) * w)};
}

/** The shots of a journey scene, in world pixels (`px` per metre). Which shot starts when comes from the plan's own beats. */
export function planShots(m: LineMotion, st: Stages, px: number, turn: number, screenW = 1920): Shot[] {
  const w = (v: number) => v * px;
  const endX = w(m.legs[m.legs.length - 1].to);
  const fit = (a: number, b: number, margin: number, zMax: number, zMin = 0.6) => Math.max(zMin, Math.min(zMax, (screenW - 2 * margin) / Math.max(1, Math.abs(b - a))));
  const first = w(0);
  const lo = w(m.min), hi = w(m.max);
  const wideZ = fit(lo, hi, 190, 1.1);
  const dispZ = fit(Math.min(first - 420, endX), Math.max(first, endX), 150, 1.45);
  const cruise = Math.max(1e-6, m.distance / Math.max(1, st.runEnd - st.run));
  // While the person runs the camera tracks them, a little ahead of the direction of travel, using the same path the figure follows.
  const follow = (f: number): Cam => {
    let sum = 0, n = 0;
    for (let d = -14; d <= 14; d += 2) { sum += w(samplePath(m, f + d, st.run, st.runEnd, turn).x); n++; }
    const s = samplePath(m, f, st.run, st.runEnd, turn);
    // The look-ahead grows and fades with the running speed itself, so it can never flip or jump when the runner brakes and turns.
    const lookAhead = Math.sign(s.face || 1) * 120 * Math.min(1, s.speed / cruise);
    return {cx: sum / n + lookAhead, z: 1.3};
  };
  return [
    {t: 0, at: () => ({cx: first + 200, z: 1.55})},
    {t: st.run, at: follow},
    {t: st.path, at: () => ({cx: (lo + hi) / 2, z: wideZ})},
    {t: st.displacement, at: () => ({cx: (Math.min(first - 420, endX) + Math.max(first, endX)) / 2, z: dispZ})},
    {t: st.label, at: () => ({cx: (first + endX) / 2 - 60, z: Math.min(1.5, dispZ * 1.12)})},
    {t: st.conclusion, at: () => ({cx: (first + endX) / 2, z: Math.min(1.3, dispZ)})},
  ];
}
