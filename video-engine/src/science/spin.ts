// Centrifuge / spinning physics (pure): speed profile, integrated rotor angle, bucket tilt tan(theta) = k w^2, separation progress.
import {clamp, easeInOut} from './timeline.ts';

export type SpinProfile = {start: number; full: number; stop: number; rampUp: number; rampDown: number};

/** Normalised speed 0..1 at time t. */
export function speedAt(p: SpinProfile, t: number): number {
  if (t <= p.start) return 0;
  const up = easeInOut((t - p.start) / Math.max(0.3, p.rampUp));
  if (t < p.stop) return up;
  return up * (1 - easeInOut((t - p.stop) / Math.max(0.3, p.rampDown)));
}

/** Rotor angle and separation progress at time t, by integrating the speed profile (1/60 s steps: smooth and deterministic). */
export function spinState(p: SpinProfile, t: number, maxRevPerSec = 1.5, sepTime = 5): {angle: number; speed: number; progress: number; tilt: number} {
  let a = 0, s2 = 0;
  const dt = 1 / 60;
  for (let x = p.start; x < t; x += dt) { const w = speedAt(p, x); a += w * maxRevPerSec * Math.PI * 2 * dt; s2 += w * w * dt; }
  const w = speedAt(p, t);
  return {angle: a, speed: w, progress: clamp(s2 / sepTime), tilt: Math.atan(30 * w * w)};
}
