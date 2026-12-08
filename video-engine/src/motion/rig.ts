// A camera for the cartoon scenes: pan and zoom as a pure function of the frame, eased between keyframes that scenes place on the narration's phase starts.
// `x`,`y` are the world point shown at the centre of the screen (as an offset from the screen centre), `z` the zoom. No keyframes: a still, wide shot.
import {ease, prog} from '../lib/anim.ts';

export type CamKey = {f: number; x?: number; y?: number; z?: number};
export type Cam = {x: number; y: number; z: number};

export function rig(frame: number, keys: CamKey[], len = 36): Cam {
  let cam: Cam = {x: 0, y: 0, z: 1};
  const sorted = [...keys].sort((a, b) => a.f - b.f);
  for (const k of sorted) {
    const t = ease.inOutCubic(prog(frame, k.f, len));
    cam = {x: cam.x + ((k.x ?? cam.x) - cam.x) * t, y: cam.y + ((k.y ?? cam.y) - cam.y) * t, z: cam.z + ((k.z ?? cam.z) - cam.z) * t};
    if (t < 1) break; // later keys have not started yet
  }
  return cam;
}

/** SVG transform for a camera: the screen shows the world as seen from (960 + x, 540 + y) at zoom z. */
export const camTransform = (c: Cam): string => `translate(960 540) scale(${c.z}) translate(${-(960 + c.x)} ${-(540 + c.y)})`;
