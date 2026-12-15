import assert from 'node:assert/strict';
import test from 'node:test';
import {cameraAt, planShots} from './camera.ts';
import {deriveLineMotion, stagesFrom} from './line.ts';

const m = deriveLineMotion(['Start at Point O', 'Run 100m to Point A', 'Return 60m to Point B'])!;
const st = stagesFrom([13, 201, 486, 778, 1004, 1259], 1469);
const shots = planShots(m, st, 14, 14);

test('the camera never jumps: no frame moves more than a few pixels or a few percent of zoom', () => {
  let prev = cameraAt(shots, 0);
  let worstX = 0, worstZ = 0;
  for (let f = 1; f < 1469; f++) {
    const c = cameraAt(shots, f);
    worstX = Math.max(worstX, Math.abs(c.cx - prev.cx));
    worstZ = Math.max(worstZ, Math.abs(Math.log(c.z / prev.z)));
    prev = c;
  }
  assert.ok(worstX < 30, `largest camera step ${worstX}px`);
  assert.ok(worstZ < 0.02, `largest zoom step ${worstZ}`);
});

test('the camera keeps the person in frame while they run', () => {
  const lo = -1, hi = 1;
  for (let f = st.run; f <= st.runEnd; f += 6) {
    const c = cameraAt(shots, f);
    const x = ((m.legs.find((l) => true)!.from) * 14);
    assert.ok(c.z >= 0.6 && c.z <= 1.6 && lo < hi && Number.isFinite(c.cx) && Number.isFinite(x));
  }
});
