// Authoring aid for the Phase 0 proof of concept: writes data/explainer/poc.spec.json, a hand-authored storyboard in the SAME schema
// the AI planner will emit in later phases (src/explainer/engine/types.ts). Anchors are (sentence, word, offsetMs) of the approved narration.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'poc.spec.json');
const A = (sentence, word, offsetMs) => ({sentence, ...(word !== undefined ? {word} : {}), ...(offsetMs ? {offsetMs} : {})});
const act = (actor, doo, at, dur, params, ease) => ({actor, do: doo, at, dur, params, ...(ease ? {ease} : {})});
const move = (at, dur, to, ease) => ({at, dur, to, ...(ease ? {ease} : {})});

const scenes = [];

// 1. Cells divide, form tissues, tissues form an organ (narration s1 sentences 2 and 3)
scenes.push({
  id: 'cells', narration: {scene: 's1', sentences: [2, 3]}, renderer: 'svg', concepts: ['cell', 'cell division', 'tissue', 'organ'], mood: 'cool',
  actors: [
    {id: 'bg', asset: 'common.env.micro', at: {x: 0, y: 0}},
    {id: 'lens', asset: 'biology.cell-colony', props: {lens: 380}, at: {x: 960, y: 540}, layer: 1},
    {id: 'teacher', asset: 'common.character', props: {role: 'teacher', item: 'pointer'}, at: {x: 300, y: 1050, scale: 0.95}, layer: 5, speaks: true},
  ],
  actions: [
    act('teacher', 'pose', A(2, 3), 0.7, {rx: 150, ry: -88, lean: 3, expr: 'smile'}),
    act('lens', 'divide', A(2, 7), 1.2, {generation: 1}),
    act('lens', 'divide', A(2, 9), 1.2, {generation: 2}),
    act('lens', 'divide', A(2, 12), 1.2, {generation: 3}),
    act('lens', 'divide', A(2, 14), 1.3, {generation: 4}),
    act('teacher', 'pose', A(3, 0), 0.7, {rx: 120, ry: -40, lean: 0}),
    act('lens', 'organize', A(3, 2), 2.2, {amount: 1}),
    act('teacher', 'pose', A(3, 5), 0.8, {rx: 165, ry: -110, lean: 4}),
    act('lens', 'organ', A(3, 6), 2.6, {amount: 1}),
  ],
  camera: {start: {x: 960, y: 540, zoom: 1.5}, moves: [move(A(2, 7), 3.6, {zoom: 1.0}), move(A(3, 6), 3.0, {zoom: 0.9, y: 520})]},
  background: '#0a1f33',
});

// 2. Onion root experiment (narration s4 sentences 1, 3, 4)
scenes.push({
  id: 'onion', narration: {scene: 's4', sentences: [1, 3, 4]}, renderer: 'svg', concepts: ['root growth', 'apical meristem', 'experiment', 'onion'], mood: 'warm',
  transitionIn: {type: 'wipe', dur: 20},
  actors: [
    {id: 'bg', asset: 'common.env.interior', props: {decor: 'lab', wall: '#E8EEF2', floor: '#B9C4CE'}, at: {x: 0, y: 0}},
    {id: 'table', asset: 'common.table', props: {width: 1080, legs: 230, color: '#B98652'}, at: {x: 1000, y: 700}, layer: 1},
    {id: 'jarA', asset: 'biology.onion-jar', props: {label: 'A', cutDay: -1}, at: {x: 700, y: 400}, layer: 2, appear: A(1, 9)},
    {id: 'jarB', asset: 'biology.onion-jar', props: {label: 'B', cutDay: 3}, at: {x: 1160, y: 400}, layer: 2, appear: A(1, 13)},
    {id: 'day', asset: 'common.counter', props: {prefix: 'Day', start: 0}, at: {x: 930, y: 150, scale: 0.95}, layer: 6, appear: A(1, 14)},
    {id: 'teacher', asset: 'common.character', props: {role: 'teacher', item: 'pointer'}, at: {x: 980, y: 930, scale: 1.15}, layer: 4, speaks: true},
  ],
  actions: [
    act('teacher', 'pose', A(1, 2), 0.6, {rx: 150, ry: 10, expr: 'smile'}),
    act('teacher', 'pose', A(1, 9), 0.4, {turn: 1, rx: 150, ry: 5}),
    act('teacher', 'pose', A(1, 13), 0.4, {turn: 0, rx: 150, ry: 5}),
    act('jarA', 'day', A(1, 14), 2.0, {d: 3}),
    act('jarB', 'day', A(1, 14), 2.0, {d: 3}),
    act('day', 'set', A(1, 14), 2.0, {value: 3}),
    // day 3: lift the onion out of jar B, snip the tips, lower it back
    act('teacher', 'hold', A(3, 1), 0.1, {item: 'scissors'}),
    act('teacher', 'pose', A(3, 1), 0.6, {rx: 100, ry: -60, snip: 0}),
    act('jarB', 'lift', A(3, 2), 0.7, {amount: 1}),
    act('teacher', 'pose', A(3, 3), 0.5, {rx: 124, ry: -124}),
    act('teacher', 'pose', A(3, 4), 0.25, {snip: 1}),
    act('teacher', 'pose', A(3, 7, -80), 0.2, {snip: 0}),
    act('jarB', 'cut', A(3, 7), 0.6, {}),
    act('jarB', 'lift', A(3, 9), 0.9, {amount: 0}),
    act('teacher', 'pose', A(3, 9), 0.6, {rx: 30, ry: 90, snip: 0}),
    act('teacher', 'hold', A(3, 12), 0.1, {item: 'pointer'}),
    act('jarA', 'day', A(3, 15), 3.4, {d: 7}),
    act('jarB', 'day', A(3, 15), 3.4, {d: 7}),
    act('day', 'set', A(3, 15), 3.4, {value: 7}),
    act('teacher', 'pose', A(4, 4), 0.4, {turn: 1, rx: 150, ry: 20}),
    act('jarA', 'measure', A(4, 5), 0.9, {}),
    act('teacher', 'pose', A(4, 9), 0.4, {turn: 0, rx: 150, ry: 20}),
    act('jarB', 'measure', A(4, 9), 0.9, {}),
  ],
  camera: {start: {x: 960, y: 540, zoom: 1.0}, moves: [move(A(1, 9), 3.0, {zoom: 1.12, y: 500}), move(A(3, 2), 1.1, {x: 1090, y: 440, zoom: 1.55}), move(A(3, 9), 1.4, {x: 960, y: 520, zoom: 1.1}), move(A(4, 5), 1.4, {zoom: 1.0, y: 540})]},
  background: '#E8EEF2',
});

// 3. Water rising through xylem (narration s10 sentences 1, 3)
scenes.push({
  id: 'xylem', narration: {scene: 's10', sentences: [1, 3]}, renderer: 'svg', concepts: ['xylem', 'water transport', 'conducting tissue'], mood: 'warm',
  transitionIn: {type: 'fade', dur: 20},
  actors: [
    {id: 'bg', asset: 'common.env.outdoor', at: {x: 0, y: 0}},
    {id: 'tree', asset: 'biology.plant-xylem', at: {x: 960, y: 840, scale: 0.95}, layer: 2},
  ],
  actions: [
    act('tree', 'cutaway', A(3, 0), 1.2, {}),
    act('tree', 'flow', A(3, 1), 1.0, {speed: 1.1}),
    act('tree', 'strength', A(3, 16), 0.8, {}),
  ],
  camera: {start: {x: 960, y: 250, zoom: 1.7}, moves: [
    move(A(1, 4), 2.3, {x: 960, y: 800, zoom: 1.35}),
    move(A(3, 0), 1.8, {x: 1170, y: 560, zoom: 1.12}),
    move(A(3, 7), 1.2, {x: 1000, y: 770, zoom: 1.5}),
    move(A(3, 9), 2.0, {x: 1000, y: 330, zoom: 1.3}),
    move(A(3, 16), 1.0, {x: 1240, y: 540, zoom: 1.35}),
  ]},
  background: '#8ec9f2',
});

// 4. Skeletal muscle: lifting a glass, biceps contracts and relaxes (narration s16 sentences 1, 2)
scenes.push({
  id: 'muscle', narration: {scene: 's16', sentences: [1, 2]}, renderer: 'svg', concepts: ['skeletal muscle', 'voluntary movement', 'muscle contraction', 'tendon'], mood: 'warm',
  transitionIn: {type: 'push', dur: 20},
  actors: [
    {id: 'bg', asset: 'common.env.interior', props: {decor: 'classroom', wall: '#F1E6D2', floor: '#C9A27A'}, at: {x: 0, y: 0}},
    {id: 'table', asset: 'common.table', props: {width: 600, legs: 230, color: '#B98652'}, at: {x: 1250, y: 700}, layer: 1},
    {id: 'glass', asset: 'common.glass', at: {x: 1015, y: 700, scale: 1.1}, layer: 2, disappear: A(1, 5)},
    {id: 'student', asset: 'common.character', props: {role: 'student'}, at: {x: 880, y: 930, scale: 1.05}, layer: 4},
    {id: 'arm', asset: 'biology.arm-muscle', at: {x: 1480, y: 350, scale: 0.8}, layer: 5, appear: A(1, 3)},
  ],
  actions: [
    act('student', 'pose', A(1, 3), 0.5, {rx: 123, ry: 127, lean: 2}),
    act('student', 'hold', A(1, 5), 0.1, {item: 'glass'}),
    act('student', 'pose', A(1, 6), 1.4, {rx: 70, ry: -37, lean: -3}),
    act('arm', 'flex', A(1, 6), 1.4, {amount: 0.9}),
    act('student', 'pose', A(1, 8), 0.5, {expr: 'think'}),
    act('student', 'pose', A(2, 2), 1.0, {rx: 118, ry: 96, lean: 2, expr: 'smile'}),
    act('arm', 'flex', A(2, 2), 1.0, {amount: 0.12}),
    act('student', 'pose', A(2, 8), 1.0, {rx: 70, ry: -37, lean: -3}),
    act('arm', 'flex', A(2, 8), 1.0, {amount: 0.9}),
  ],
  camera: {start: {x: 960, y: 540, zoom: 1.0}, moves: [move(A(1, 3), 2.0, {x: 1060, y: 520, zoom: 1.1}), move(A(2, 8), 1.4, {x: 1330, y: 440, zoom: 1.5}), move(A(2, 12), 1.2, {x: 1200, y: 470, zoom: 1.3})]},
  background: '#F1E6D2',
});

// 5. Something hot: the hand is pulled back (narration s17 sentence 1)
scenes.push({
  id: 'hot', narration: {scene: 's17', sentences: [1]}, renderer: 'svg', concepts: ['stimulus', 'body response', 'nervous tissue'], mood: 'warm',
  transitionIn: {type: 'wipe', dur: 18},
  actors: [
    {id: 'bg', asset: 'common.env.interior', props: {decor: 'lab', wall: '#EDE7DA', floor: '#B9AE98'}, at: {x: 0, y: 0}},
    {id: 'table', asset: 'common.table', props: {width: 700, legs: 230}, at: {x: 1050, y: 700}, layer: 1},
    {id: 'plate', asset: 'common.hot-plate', at: {x: 1030, y: 666}, layer: 2},
    {id: 'student', asset: 'common.character', props: {role: 'student'}, at: {x: 900, y: 930, scale: 1.05}, layer: 4},
  ],
  actions: [
    act('plate', 'heat', A(1, 0), 1.2, {}),
    act('student', 'pose', A(1, 0), 0.5, {rx: 112, ry: 60, expr: 'neutral'}),
    act('student', 'pose', A(1, 3, -120), 0.22, {rx: 40, ry: -70, lean: -10, expr: 'surprised'}, 'out'),
  ],
  camera: {start: {x: 1000, y: 560, zoom: 1.12}, moves: [move(A(1, 3, -200), 0.5, {zoom: 1.32, y: 580})]},
  background: '#EDE7DA',
});

// 6. Neuron in 3D: receives, transmits along the axon, the muscle fibre contracts (narration s17 sentences 2 and 5)
scenes.push({
  id: 'neuron', narration: {scene: 's17', sentences: [2, 5]}, renderer: 'r3f', concepts: ['neuron', 'axon', 'dendrite', 'nervous tissue', 'signal'], mood: 'cool',
  transitionIn: {type: 'iris', dur: 22, origin: [960, 540]},
  actors: [
    {id: 'bg', asset: 'common.env.void3d', props: {color: '#0d2236'}, at: {x: 0, y: 0}},
    {id: 'neuron', asset: 'biology.neuron-3d', at: {x: 0, y: 0, z: 0}, layer: 1},
  ],
  actions: [
    act('neuron', 'receive', A(2, 9), 1.6, {}),
    act('neuron', 'fire', A(2, 12), 2.2, {}, 'linear'),
    act('neuron', 'fire', A(5, 3), 2.0, {}, 'linear'),
    act('neuron', 'deliver', A(5, 7, 700), 1.4, {}),
  ],
  camera: {start: {az: 0.5, el: 0.15, dist: 9, tx: 0.5, ty: 0, tz: 0}, moves: [
    move(A(2, 0), 2.2, {az: -0.15}),
    move(A(2, 8), 1.4, {az: 0.55, dist: 12.5, tx: 2.2}),
    move(A(2, 9), 1.4, {az: -0.6, el: 0.25, dist: 6.5, tx: -1.2}),
    move(A(2, 12), 2.2, {az: 1.0, el: 0.12, dist: 8, tx: 4}),
    move(A(5, 3), 2.0, {az: 1.25, dist: 8, tx: 12.5}),
    move(A(5, 7), 1.6, {az: 0.9, el: 0.18, dist: 9.5, tx: 15.4}),
  ]},
  background: '#0d2236',
});

// 7. The message reaches the muscle and the body responds (narration s17 sentence 6): licensed picture + 2D student
scenes.push({
  id: 'response', narration: {scene: 's17', sentences: [6]}, renderer: 'svg', concepts: ['motor neuron', 'muscle', 'body response', 'coordination'], mood: 'warm',
  transitionIn: {type: 'fade', dur: 16},
  actors: [
    {id: 'bg', asset: 'common.env.interior', props: {decor: 'lab', wall: '#EDE7DA', floor: '#B9AE98'}, at: {x: 0, y: 0}},
    {id: 'table', asset: 'common.table', props: {width: 520, legs: 230}, at: {x: 880, y: 700}, layer: 1},
    {id: 'plate', asset: 'common.hot-plate', at: {x: 900, y: 666}, layer: 2},
    {id: 'student', asset: 'common.character', props: {role: 'student'}, at: {x: 700, y: 930, scale: 1.05}, layer: 4},
    {id: 'diagram', asset: 'biology.motor-pathway-diagram', props: {size: 640, credit: 'Picture: DBCLS, CC BY 4.0 (Wikimedia Commons)'}, at: {x: 1490, y: 500}, layer: 5},
  ],
  actions: [
    act('diagram', 'show', A(6, 0), 0.6, {}),
    act('student', 'pose', A(6, 0), 0.4, {rx: 150, ry: 62, expr: 'worried'}),
    act('diagram', 'signal', A(6, 1), 2.3, {}, 'linear'),
    act('diagram', 'muscle', A(6, 8, 200), 2.0, {}),
    act('student', 'pose', A(6, 9), 0.22, {rx: 40, ry: -70, lean: -10, expr: 'surprised'}, 'out'),
  ],
  camera: {start: {x: 960, y: 540, zoom: 1.0}, moves: [move(A(6, 9), 1.6, {zoom: 1.08, x: 1000})]},
  background: '#EDE7DA',
});

fs.writeFileSync(out, JSON.stringify({version: 1, title: 'Tissues in Action: educational explainer proof of concept', fps: 30, width: 1920, height: 1080, scenes}, null, 1));
console.log('wrote', path.relative(process.cwd(), out), scenes.length, 'scenes');
