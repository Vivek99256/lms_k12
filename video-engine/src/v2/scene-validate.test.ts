import assert from 'node:assert/strict';
import test from 'node:test';
import {isRenderable, validateScene} from './scene-validate.ts';
import {registerTestPack, sampleScene} from './runtime/test-fixtures.ts';
import type {SceneV2} from './types.ts';

registerTestPack();
const errors = (s: unknown, o = {}) => validateScene(s as SceneV2, o).filter((i) => i.level === 'error');
const mutate = (f: (s: any) => void): SceneV2 => { const s: any = sampleScene(); f(s); return s; };
const has = (issues: {path: string; message: string}[], path: string, text?: string) => issues.some((i) => i.path === path && (!text || i.message.includes(text)));

test('the sample scene is valid and renderable', () => {
  assert.deepEqual(validateScene(sampleScene(), {knownCues: ['look']}), []);
  assert.ok(isRenderable(validateScene(sampleScene())));
});

test('version, scalars and unknown top-level fields', () => {
  assert.ok(has(errors(mutate((s) => { s.version = 1; })), 'version'));
  assert.ok(has(errors(mutate((s) => { s.speed = 9; })), 'speed'));
  assert.ok(has(errors(mutate((s) => { s.speed = 0.1; })), 'speed'));
  assert.deepEqual(errors(mutate((s) => { s.speed = 0.25; })), []);
  assert.ok(has(errors(mutate((s) => { s.captions = 'karaoke'; })), 'captions'));
  assert.ok(has(errors(mutate((s) => { s.background = 'neon'; })), 'background'));
  assert.ok(validateScene(mutate((s) => { s.extra = 1; })).some((i) => i.path === 'extra' && i.level === 'warning'));
  assert.ok(errors(null as any).length === 1);
});

test('components: unknown ids, schema and verify hooks', () => {
  assert.ok(has(errors(mutate((s) => { s.panels[0].component = 'maths.nothing'; })), 'panels[0].component', 'unknown component'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].params = {count: 2}; })), 'panels[0].params.title', 'required'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].params = {title: 'x', count: 99}; })), 'panels[0].params.count'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].params = {title: 'x', other: 1}; })), 'panels[0].params.other'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].params = {title: 'WRONG'}; })), 'panels[0].params.title', 'provably wrong'));
  assert.ok(!errors(mutate((s) => { s.panels[0].params = {title: 'WRONG'}; }), {skipVerify: true}).length);
});

test('regions must exist in the resolved layout; duplicate ids', () => {
  assert.ok(has(errors(mutate((s) => { s.panels[0].region = 'centre'; })), 'panels[0].region', 'available: left, right, main'));
  assert.deepEqual(errors(mutate((s) => { s.panels[0].region = undefined; })), [], 'main always exists');
  assert.ok(has(errors(mutate((s) => { s.layout = {preset: 'nope'}; })), 'layout.preset'));
  assert.ok(has(errors(mutate((s) => { s.layout = {regions: {a: {x: 0, y: 0, w: 120, h: 50}}}; s.panels[0].region = 'a'; s.panels[1].region = 'a'; })), 'layout.regions.a'));
  assert.deepEqual(errors(mutate((s) => { s.layout = {regions: {a: {x: 0, y: 0, w: 50, h: 50}}}; s.panels[0].region = 'a'; s.panels[1].region = 'main'; })), []);
  assert.ok(has(errors(mutate((s) => { s.panels[1].id = 'a'; s.panels[1].enter = undefined; })), 'panels[1].id', 'duplicate'));
});

test('time references: after, cycles, cues, sentences and beats', () => {
  assert.ok(has(errors(mutate((s) => { s.panels[1].enter = {after: 'zzz'}; })), 'panels[1].enter.after'));
  const cyc = errors(mutate((s) => { s.panels[0].enter = {after: 'b'}; }));
  assert.ok(cyc.some((i) => i.message.includes('circular')), 'a -> b -> a');
  assert.ok(errors(mutate((s) => { s.panels[0].enter = {after: 'a'}; })).some((i) => i.message.includes('circular')), 'self reference');
  assert.deepEqual(errors(mutate((s) => { s.panels[1].emphasis = [{at: {cue: 'unknown'}, kind: 'pulse'}]; })), [], 'cues are not checked unless the narration cues are given');
  assert.ok(has(errors(mutate((s) => { s.panels[1].emphasis = [{at: {cue: 'unknown'}, kind: 'pulse'}]; }), {knownCues: ['look']}), 'panels[1].emphasis[0].at.cue', 'not written in the narration'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].enter = {sentence: 5}; }), {sentenceCount: 2}), 'panels[0].enter.sentence'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].enter = {beat: 3}; }), {beatCount: 2}), 'panels[0].enter.beat'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].enter = {fraction: 1.5}; })), 'panels[0].enter.fraction'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].enter = {}; })), 'panels[0].enter'));
  assert.ok(has(errors(mutate((s) => { s.camera = [{at: {cue: 'nope'}}]; }), {knownCues: ['look']}), 'camera[0].at.cue'));
});

test('cue references inside component parameters are checked too', () => {
  const s = mutate((x) => { x.panels[0].params = {title: 'x', reveal: {cue: 'missing'}}; });
  assert.ok(has(errors(s, {knownCues: ['look']}), 'panels[0].params.reveal.cue'));
  assert.deepEqual(errors(s), []);
  assert.ok(has(errors(mutate((x) => { x.panels[0].params = {title: 'x', reveal: 5}; })), 'panels[0].params.reveal'));
});

test('camera focus, zoom and keys', () => {
  assert.ok(has(errors(mutate((s) => { s.camera = [{at: {ms: 0}, focus: 'nope'}]; })), 'camera[0].focus'));
  assert.deepEqual(errors(mutate((s) => { s.camera = [{at: {ms: 0}, focus: {x: 0, y: 0, w: 100, h: 100}, zoom: 2}]; })), []);
  assert.ok(has(errors(mutate((s) => { s.camera = [{at: {ms: 0}, focus: {x: 0, y: 0, w: 0, h: 100}}]; })), 'camera[0].focus'));
  assert.ok(validateScene(mutate((s) => { s.camera = [{at: {ms: 0}, zoom: 3}]; })).some((i) => i.path === 'camera[0].zoom' && i.level === 'warning'));
  assert.ok(has(errors(mutate((s) => { s.camera = [{at: {ms: 0}, zoom: -1}]; })), 'camera[0].zoom'));
});

test('transitions and emphasis shapes', () => {
  assert.ok(has(errors(mutate((s) => { s.panels[0].transition = {type: 'wipe'}; })), 'panels[0].transition.type'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].transition = {type: 'fade', ms: -5}; })), 'panels[0].transition.ms'));
  assert.ok(has(errors(mutate((s) => { s.panels[0].emphasis = [{at: {ms: 0}, kind: 'sparkle'}]; })), 'panels[0].emphasis[0].kind'));
  assert.ok(has(errors(mutate((s) => { s.panels = []; })), 'panels'));
});

test('real built-in metadata validates without any renderer (legacy and other packs)', () => {
  const issues = validateScene({version: 2, layout: {preset: 'full'}, panels: [{id: 'x', component: 'maths.does_not_exist', params: {}}]});
  assert.ok(has(issues, 'panels[0].component', 'unknown component'));
});
