import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {boxCorners, cameraFor, poseFromAngles, presetAngles, project, specAngles, type Box} from './camera.ts';
import {placeLabels, textBox} from './labels.ts';

const BOX: Box = {min: [-1.5, 0, -0.6], max: [1.5, 1, 0.6]};

test('project matches a THREE.PerspectiveCamera exactly', () => {
  const pose = poseFromAngles({az: 0.6, el: 0.4}, [0.2, 0.3, 0], 7, 34);
  const cam = new THREE.PerspectiveCamera(34, 1600 / 800, 0.1, 100);
  cam.position.set(...pose.pos); cam.up.set(0, 1, 0); cam.lookAt(...pose.look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  for (const p of [[0, 0, 0], [1, 1, 1], [-1.4, 0.2, 0.5], [0.3, 2, -1]] as [number, number, number][]) {
    const v = new THREE.Vector3(...p).project(cam);
    const q = project(pose, 1600, 800, p);
    assert.ok(Math.abs(q.x - (v.x * 0.5 + 0.5) * 1600) < 1e-6 && Math.abs(q.y - (-v.y * 0.5 + 0.5) * 800) < 1e-6, `point ${p}`);
  }
});

test('the fitted camera keeps the whole box inside the panel (wide and narrow) and inside the insets', () => {
  for (const [w, h] of [[1600, 800], [780, 800], [600, 900]]) {
    const ins = {left: 20, right: 20, top: 20, bottom: 150};
    for (const spec of [{preset: 'iso'}, {preset: 'orbit'}, {preset: 'top'}, {preset: 'front', to: 'iso'}] as const) {
      for (const pr of [0, 0.3, 0.7, 1]) {
        const pose = cameraFor(spec, pr, pr, boxCorners(BOX), 34, w, h, ins);
        for (const c of boxCorners(BOX)) {
          const q = project(pose, w, h, c);
          assert.ok(q.visible && q.x >= ins.left - 1 && q.x <= w - ins.right + 1 && q.y >= ins.top - 1 && q.y <= h - ins.bottom + 1, `${w}x${h} ${spec.preset} p=${pr} corner ${q.x.toFixed(0)},${q.y.toFixed(0)}`);
        }
      }
    }
  }
});

test('camera motion is continuous: no frame-to-frame jump larger than a small step', () => {
  let prev = cameraFor({preset: 'orbit'}, 0, 0, boxCorners(BOX), 34, 1600, 800).pos;
  let worst = 0;
  for (let i = 1; i <= 300; i++) {
    const pose = cameraFor({preset: 'orbit'}, i / 300, 0, boxCorners(BOX), 34, 1600, 800);
    worst = Math.max(worst, Math.hypot(pose.pos[0] - prev[0], pose.pos[1] - prev[1], pose.pos[2] - prev[2]));
    prev = pose.pos;
  }
  assert.ok(worst < 0.1, `largest step ${worst}`);
});

test('preset angles are monotone in the sweep and start/end gently', () => {
  const a = Array.from({length: 11}, (_, i) => presetAngles('orbit', i / 10).az);
  for (let i = 1; i < a.length; i++) assert.ok(a[i] >= a[i - 1]);
  assert.ok(a[1] - a[0] < a[5] - a[4], 'eased start');
  assert.equal(specAngles({preset: 'front', to: 'top'}, 0, 1).el, presetAngles('top', 0).el);
});

test('labels stay inside the panel and apart', () => {
  const items = [0, 1, 2, 3].map((i) => ({id: 'l' + i, x: 300 + i * 4, y: 300 + i * 2, ...textBox('Label ' + i, 32)}));
  items.push({id: 'edge', x: -50, y: 900, w: 200, h: 50});
  const out = placeLabels(items, {w: 800, h: 600});
  for (const l of out) assert.ok(l.x - l.w / 2 >= 0 && l.x + l.w / 2 <= 800 && l.y - l.h / 2 >= 0 && l.y + l.h / 2 <= 600, l.id);
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i], b = out[j];
    assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2, `${a.id} overlaps ${b.id}`);
  }
});

test('labels: a crowded cluster ends up with no overlaps, deterministically', () => {
  const items = Array.from({length: 9}, (_, i) => ({id: 'n' + i, x: 400 + (i % 3) * 20, y: 300 + (i % 2) * 10, ...textBox('Planet ' + i, 34), priority: i === 4 ? 5 : 0}));
  const a = placeLabels(items, {w: 1000, h: 700}), b = placeLabels(items, {w: 1000, h: 700});
  assert.deepEqual(a, b);
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) assert.ok(Math.abs(a[i].x - a[j].x) >= (a[i].w + a[j].w) / 2 || Math.abs(a[i].y - a[j].y) >= (a[i].h + a[j].h) / 2, a[i].id + ' vs ' + a[j].id);
  const top = a.find((l) => l.id === 'n4')!;
  assert.ok(Math.abs(top.y - 300) < 1e-9, 'the highest priority label does not move');
});
