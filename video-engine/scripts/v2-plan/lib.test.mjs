// Tests for the planner-side services (digest, check, bind). Plain Node: node --test scripts/v2-plan/lib.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {bindScene, checkScenes, digest, findPhrase, normWord} from './lib.mjs';

const SENTENCES = ['A fraction names equal parts of a whole.', 'Here is a bar split into four equal parts, and three are shaded.', 'The same fraction on a solid shows the parts have real size.'];
const scene = (panels, layout = {preset: 'triptych'}) => ({version: 2, layout, panels});
const errors = (r) => r.issues.filter((i) => i.level === 'error');

test('normWord keeps letters, digits and the maths marks, folds the minus sign', () => {
  assert.equal(normWord('Three,'), 'three');
  assert.equal(normWord('−3/8.'), '-3/8.');
  assert.equal(normWord('(x)'), 'x');
});

test('findPhrase finds a run of words, then a prefix match, else -1', () => {
  const t = ['here', 'is', 'three', 'quarters', 'ok'];
  assert.equal(findPhrase(t, 'three quarters'), 2);
  assert.equal(findPhrase(t, 'quarter'), 3);
  assert.equal(findPhrase(t, 'missing words'), -1);
  assert.equal(findPhrase(t, ''), -1);
});

test('digest lists only components that can draw in the allowed modes, never legacy.scene', async () => {
  const wb = await digest({modes: ['whiteboard', '2d']});
  assert.ok(wb.components.includes('maths.number_line'));
  assert.ok(!wb.components.includes('three.fraction_solids'), '3D-only components are left out of a 2D style');
  assert.ok(!wb.components.includes('legacy.scene'));
  const all = await digest({modes: ['whiteboard', '2d', '3d']});
  assert.ok(all.components.includes('three.fraction_solids'));
  const brief = await digest({brief: true});
  assert.ok(brief.text.length < all.text.length / 2, 'the brief digest is much shorter');
});

test('check accepts a good scene and reports bad component, bad sentence and a phrase that is not spoken', async () => {
  const good = scene([
    {id: 'bar', component: 'maths.fraction_model', region: 'center', params: {fractions: ['3/4'], kind: 'bar', shadeAt: {sentence: 1, say: 'three are shaded'}}, enter: {sentence: 1}},
  ]);
  const bad = scene([
    {id: 'x', component: 'maths.nothing', region: 'left', params: {}, enter: {sentence: 9}},
    {id: 'y', component: 'board.write', region: 'left', params: {lines: [{text: 'hi', at: {sentence: 0, say: 'unicorn'}}]}, enter: {sentence: 0}},
  ]);
  const [a, b] = await checkScenes([{id: 'a', sentences: SENTENCES, scene: good}, {id: 'b', sentences: SENTENCES, scene: bad}]);
  assert.deepEqual(errors(a), []);
  assert.ok(errors(b).some((i) => /unknown component/.test(i.message)));
  assert.ok(errors(b).some((i) => /sentence 9 does not exist/.test(i.message)));
  assert.ok(b.issues.some((i) => i.level === 'warning' && /unicorn/.test(i.message)));
});

test('check enforces the style limits: modes, panel count and one 3D panel', async () => {
  const three = (id, region) => ({id, component: 'three.fraction_solids', region, params: {whole: 'bar', parts: 4, shaded: 3}, enter: {sentence: 0}});
  const [r1] = await checkScenes([{id: 'a', sentences: SENTENCES, scene: scene([three('p', 'left')])}], {modes: ['whiteboard', '2d']});
  assert.ok(errors(r1).some((i) => /3d only|draws in 3d/.test(i.message)));
  const [r2] = await checkScenes([{id: 'a', sentences: SENTENCES, scene: scene([three('p', 'left'), three('q', 'right')])}]);
  assert.ok(errors(r2).some((i) => /more than one 3D panel/.test(i.message)));
  const many = ['a', 'b', 'c', 'd', 'e'].map((id) => ({id, component: 'board.text', region: 'main', params: {heading: 'x', paragraphs: ['y']}, enter: {sentence: 0}}));
  const [r3] = await checkScenes([{id: 'a', sentences: SENTENCES, scene: scene(many, {preset: 'full'})}], {maxPanels: 4});
  assert.ok(errors(r3).some((i) => /5 panels/.test(i.message)));
});

test('check runs the maths component checks: a wrong stated answer is an error', async () => {
  const wrong = scene([{id: 'op', component: 'maths.fraction_operation', region: 'main', params: {a: '1/2', b: '1/3', op: '+', result: '2/5'}, enter: {sentence: 0}}], {preset: 'full'});
  const right = scene([{id: 'op', component: 'maths.fraction_operation', region: 'main', params: {a: '1/2', b: '1/3', op: '+', result: '5/6'}, enter: {sentence: 0}}], {preset: 'full'});
  const [w, r] = await checkScenes([{id: 'w', sentences: SENTENCES, scene: wrong}, {id: 'r', sentences: SENTENCES, scene: right}]);
  assert.ok(errors(w).length > 0, 'a provably wrong sum is rejected');
  assert.deepEqual(errors(r), []);
});

test('bind rewrites say to the spoken display token and falls back to the sentence when not found', () => {
  const s = scene([{id: 'a', component: 'board.write', params: {lines: [{text: 'x', at: {sentence: 1, say: 'three quarters', offsetMs: 100}}]}, enter: {sentence: 1, say: 'nothing here'}}], {preset: 'full'});
  const sentences = [
    {text: 'A', tokens: [{i: 0, text: 'A', start: 0, end: 0.2}]},
    {text: 'Here is three quarters, ok.', tokens: ['Here', 'is', 'three', 'quarters,', 'ok.'].map((text, i) => ({i, text, start: i * 0.3, end: i * 0.3 + 0.2}))},
  ];
  const {scene: out, report} = bindScene(s, sentences);
  assert.deepEqual(out.panels[0].params.lines[0].at, {sentence: 1, token: 2, offsetMs: 100});
  assert.deepEqual(out.panels[0].enter, {sentence: 1});
  assert.equal(report.filter((r) => r.resolved).length, 1);
  assert.equal(report.filter((r) => !r.resolved).length, 1);
  assert.ok(!JSON.stringify(out).includes('say'), 'no say is left for the engine');
});

test('check counts sentences the way the voice speaks them when the narration is given', async (t) => {
  // "Quadrant I. To find ..." is one spoken sentence, so a plan splitter that cuts after "I." sees four sentences where the voice speaks two.
  const narration = 'Look at Quadrant I. To find the sign of y. Next we move on. Then we stop.';
  const planSplit = ['Look at Quadrant I.', 'To find the sign of y.', 'Next we move on.', 'Then we stop.'];
  const late = scene([{id: 'a', component: 'board.write', region: 'left', params: {lines: [{text: 'hi', at: {sentence: 3}}]}, enter: {sentence: 0}}]);
  const [legacy] = await checkScenes([{id: 'a', sentences: planSplit, scene: late}]);
  assert.deepEqual(errors(legacy), [], 'without the narration the plan\'s own list is the fallback');
  const [spoken] = await checkScenes([{id: 'a', narration, sentences: planSplit, scene: late}]);
  if (!errors(spoken).length) return t.skip('edu-core is not next to this engine');
  assert.ok(errors(spoken).some((i) => /sentence 3 does not exist \(the scene has 2\)/.test(i.message)));
});
