// Test-only fixtures: two trivial components registered under the pack id `test` (never part of `meta-index.ts`, never shipped in a pack) and a sample
// scene, so the registry, validation, timeline and layout can be tested end to end in plain Node.
import type {Pack, SceneV2, ComponentDef, Issue} from '../types.ts';
import type {SceneManifest} from '../../schema.ts';
import {p} from '../params.ts';
import {registerPack} from '../registry.ts';

const noRender = (() => null) as unknown as ComponentDef['render'];

export const testPack: Pack = {
  id: 'test', title: 'Test pack', summary: 'Fixtures for unit tests.', guidance: 'Never used by a planner.',
  components: [
    {
      id: 'test.box', version: 1, title: 'Test box', summary: 'A labelled box that teaches how parts compare to a whole.',
      intents: ['compare', 'partition'], modes: ['2d'], scripts: ['any'], cost: 1,
      params: p.obj({title: p.str({minLength: 1}), count: p.optional(p.int({min: 1, max: 12})), reveal: p.optional(p.at())}),
      examples: [{name: 'basic', params: {title: 'Halves', count: 2}, ms: 4000}],
      verify: (params: any): Issue[] => (params.title === 'WRONG' ? [{path: 'title', message: 'is provably wrong', level: 'error'}] : []),
      naturalMs: () => 2000,
      render: noRender,
    },
    {
      id: 'test.label', version: 1, title: 'Test label', summary: 'A line of text with an underline, for naming a thing.',
      intents: ['define', 'emphasise'], modes: ['whiteboard'], scripts: ['latin', 'devanagari', 'gujarati'], cost: 2,
      params: p.obj({text: p.str()}),
      examples: [{name: 'basic', params: {text: 'Numerator'}}],
      render: noRender,
    },
    {
      id: 'test.globe', version: 1, title: 'Test globe', summary: 'A rotating model for representing a three dimensional object.',
      intents: ['represent'], modes: ['3d'], scripts: ['any'], cost: 3,
      params: p.obj({}),
      examples: [{name: 'basic', params: {}}],
      render: noRender,
    },
  ],
};

export function registerTestPack() { registerPack(testPack); }

export const sampleScene = (): SceneV2 => ({
  version: 2,
  layout: {preset: 'split'},
  background: 'paper',
  captions: 'word',
  lang: 'en-IN',
  panels: [
    {id: 'a', component: 'test.box', region: 'left', params: {title: 'Halves', count: 2}, enter: {sentence: 0}},
    {id: 'b', component: 'test.label', region: 'right', params: {text: 'Numerator'}, enter: {after: 'a'}, transition: {type: 'slide-right', ms: 500}, emphasis: [{at: {cue: 'look'}, kind: 'pulse'}]},
  ],
  camera: [{at: {cue: 'look'}, focus: 'b', zoom: 1.5}],
});

export const sampleManifestScene = (scene: SceneV2 = sampleScene()): SceneManifest => ({
  id: 's1', title: 'Sample', template: 'scene_v2', onScreenText: [], concepts: [], audio: null, durationInFrames: 450,
  beats: [{frame: 30, action: 'show'}, {frame: 150, action: 'name'}],
  sentences: [
    {text: 'First we look at it', startFrame: 30, endFrame: 120, tokens: [{i: 0, text: 'First', start: 1, end: 1.3}, {i: 1, text: 'we', start: 1.3, end: 1.5}, {i: 2, text: 'look', start: 1.5, end: 1.9}, {i: 3, text: 'at', start: 1.9, end: 2.0}, {i: 4, text: 'it', start: 2.0, end: 2.4}], cues: [{id: 'look', tokenIndex: 2, time: 1.5}]},
    {text: 'Then we name the top number', startFrame: 150, endFrame: 270},
  ],
  params: scene as unknown as Record<string, unknown>,
});
