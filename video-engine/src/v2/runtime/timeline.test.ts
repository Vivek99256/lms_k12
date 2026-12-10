import assert from 'node:assert/strict';
import test from 'node:test';
import {buildTimeline, effectiveSpeed, schedulePanels, sceneCues, sentenceTokens} from './timeline.ts';
import {resolveAt} from '../panel-time.ts';
import type {SceneManifest} from '../../schema.ts';
import type {PanelSpec} from '../types.ts';

const FPS = 30;
const panels = (list: Partial<PanelSpec>[]): PanelSpec[] => list.map((p) => ({component: 'test.box', params: {}, ...p}) as PanelSpec);
const scene = (over: Partial<SceneManifest> = {}): SceneManifest => ({
  id: 's1', title: 'T', template: 'scene_v2', onScreenText: [], concepts: [], audio: null, durationInFrames: 600,
  beats: [{frame: 40, action: 'a'}, {frame: 200, action: 'b'}],
  sentences: [
    {text: 'First we look at it', startFrame: 30, endFrame: 120, tokens: [{i: 0, text: 'First', start: 1, end: 1.3}, {i: 1, text: 'we', start: 1.3, end: 1.5}, {i: 2, text: 'look', start: 1.5, end: 1.9}, {i: 3, text: 'at', start: 1.9, end: 2.0}, {i: 4, text: 'it', start: 2.0, end: 2.4}],
      cues: [{id: 'look', tokenIndex: 2, time: 1.5}]},
    {text: 'Then we add them', startFrame: 150, endFrame: 240, cues: [{id: 'add', tokenIndex: 2, time: 5.5}]},
  ],
  params: {version: 2, layout: {preset: 'split'}, panels: panels([{id: 'a', region: 'left'}, {id: 'b', region: 'right', enter: {after: 'a'}}, {id: 'c', enter: {cue: 'add'}}, {id: 'd', enter: {sentence: 0, token: 3}}])},
  ...over,
});

test('sentences keep their frames and tokens become scene frames', () => {
  const tl = buildTimeline(scene(), FPS);
  assert.equal(tl.durationInFrames, 600);
  assert.deepEqual(tl.beats, [40, 200]);
  assert.equal(tl.sentences[0].tokens?.length, 5);
  assert.deepEqual(tl.sentences[0].tokens?.[2], {i: 2, text: 'look', startFrame: 45, endFrame: 57});
  assert.equal(tl.sentences[1].tokens, undefined);
  assert.equal(resolveAt(tl, {sentence: 0, token: 3}), 57);
  assert.equal(resolveAt(tl, {sentence: 1}), 150);
  assert.equal(resolveAt(tl, {beat: 1}), 200);
});

test('cue markers resolve to the frame of the voice engine time', () => {
  const tl = buildTimeline(scene(), FPS);
  assert.deepEqual(tl.cues, {look: 45, add: 165});
  assert.equal(resolveAt(tl, {cue: 'add', offsetMs: 200}), 171);
  assert.equal(resolveAt(tl, {cue: 'missing'}), null);
  assert.deepEqual(sceneCues([{text: '', startFrame: 0, endFrame: 1, cues: [{id: 'x', time: 1}]}, {text: '', startFrame: 0, endFrame: 1, cues: [{id: 'x', time: 9}]}], FPS), {x: 30});
});

test('legacy word times stand in for tokens only when they line up with the text', () => {
  const ok = sentenceTokens({text: 'one two', startFrame: 0, endFrame: 60, words: [{word: 'one', start: 0, end: 0.5}, {word: 'two', start: 0.5, end: 1}]}, FPS);
  assert.deepEqual(ok?.map((t) => [t.text, t.startFrame]), [['one', 0], ['two', 15]]);
  assert.equal(sentenceTokens({text: 'one two three', startFrame: 0, endFrame: 60, words: [{word: 'one', start: 0, end: 0.5}, {word: 'two', start: 0.5, end: 1}]}, FPS), undefined);
});

test('panels resolve in dependency order, also when written out of order', () => {
  const tl = buildTimeline(scene({params: {version: 2, layout: {preset: 'split'}, panels: panels([{id: 'b', enter: {after: 'a'}, transition: {type: 'fade', ms: 600}}, {id: 'a', enter: {sentence: 1}, transition: {type: 'fade', ms: 300}}, {id: 'c', enter: {after: 'b', offsetMs: 100}}])}}), FPS);
  assert.equal(tl.panelEnds.a, 150 + 9);
  assert.equal(tl.panelEnds.b, 150 + 9 + 18);
  const s = schedulePanels(scene().params.panels as PanelSpec[], tl);
  assert.ok(s.order.indexOf('a') < s.order.indexOf('b'));
  const t2 = buildTimeline(scene({params: {version: 2, layout: {preset: 'split'}, panels: panels([{id: 'b', enter: {after: 'a'}}, {id: 'a', enter: {sentence: 1}}, {id: 'c', enter: {after: 'b', offsetMs: 100}}])}}), FPS);
  assert.equal(schedulePanels(panels([{id: 'b', enter: {after: 'a'}}, {id: 'a', enter: {sentence: 1}}, {id: 'c', enter: {after: 'b', offsetMs: 100}}]), t2).enter.c, t2.panelEnds.b + 3);
});

test('natural duration of a component counts toward "finished entering"; speed shortens it', () => {
  const list = panels([{id: 'a', transition: {type: 'draw'}}, {id: 'b', enter: {after: 'a'}}]);
  const tl = buildTimeline(scene({params: {version: 2, layout: {preset: 'full'}, panels: list}}), FPS, {naturalMs: () => 3000});
  assert.equal(tl.panelEnds.a, 90);
  const fast = buildTimeline(scene({params: {version: 2, layout: {preset: 'full'}, panels: list, speed: 2}}), FPS, {naturalMs: () => 3000});
  assert.equal(fast.panelEnds.a, 45);
  assert.equal(effectiveSpeed({speed: 2}, 1.5), 3);
  assert.equal(effectiveSpeed({speed: 9}, 9), 4);
  assert.equal(effectiveSpeed({}, undefined), 1);
});

test('a cycle or an unknown reference never loses a panel', () => {
  const s = schedulePanels(panels([{id: 'a', enter: {after: 'b'}}, {id: 'b', enter: {after: 'a'}}, {id: 'c', enter: {after: 'nope'}}]), buildTimeline(scene(), FPS));
  assert.deepEqual(s.cyclic.sort(), ['a', 'b']);
  assert.deepEqual(Object.keys(s.enter).sort(), ['a', 'b', 'c']);
  assert.equal(s.enter.c, 0);
});

test('exit references resolve; an unresolved enter falls back to the scene start', () => {
  const s = schedulePanels(panels([{id: 'a', enter: {cue: 'unknown'}, exit: {sentence: 1}}, {id: 'b'}]), buildTimeline(scene(), FPS));
  assert.equal(s.enter.a, 0);
  assert.equal(s.exit.a, 150);
  assert.equal(s.exit.b, null);
});

test('a scene without sentences or panels still builds', () => {
  const tl = buildTimeline(scene({sentences: [], beats: [], params: {version: 2}}), FPS);
  assert.deepEqual(tl.sentences, []);
  assert.deepEqual(tl.panelEnds, {});
});
