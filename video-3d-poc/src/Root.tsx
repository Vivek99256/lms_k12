import React from 'react';
import {Composition} from 'remotion';
import {PocVideo} from './Video';
import {SceneV2} from './v2/Video2';
import type {SceneData2} from './v2/manifest2';
import {loadFonts} from './lib/fonts';
import type {PocManifest} from './lib/manifest';
import {Explainer, type ExplainerProps} from './explainer/engine/Explainer';
import {buildRegistry} from './explainer/libraries';
import {HqTest} from './hq/HqTest';
import {MuscleSample} from './hq/MuscleSample';
import hqTimeline from '../data/explainer/hqmuscle.timeline.json';

const explainerRegistry = buildRegistry();
const ExplainerComp: React.FC<ExplainerProps> = (p) => <Explainer {...p} registry={explainerRegistry} />;
const emptyExplainer: ExplainerProps = {spec: {version: 1, title: '', fps: 30, width: 1920, height: 1080, scenes: []}, timeline: {fps: 30, totalFrames: 30, scenes: [], amp: [], cues: []}, audio: 'explainer/poc/narration.wav', captions: true};

loadFonts();

const empty: PocManifest = {fps: 30, width: 1920, height: 1080, meta: {title: '', chapter: '', subject: '', standard: ''}, scenes: [], cues: []};

const emptyScene = {id: '', title: '', durationInFrames: 30, sentences: [], amp: [], zcr: [], cues: [], spec: null} as unknown as SceneData2;

export const Root: React.FC = () => (
  <>
  <Composition
    id="Poc3D"
    component={PocVideo}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={30}
    defaultProps={{manifest: empty}}
    calculateMetadata={({props}) => {
      const m = props.manifest;
      return {durationInFrames: Math.max(1, m.scenes.reduce((a, s) => a + s.durationInFrames, 0)), fps: m.fps, width: m.width, height: m.height};
    }}
  />
  <Composition
    id="SceneV2"
    component={SceneV2}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={30}
    defaultProps={{data: emptyScene, quality: 'high' as const, captions: true}}
    calculateMetadata={({props}) => ({durationInFrames: Math.max(1, props.data.durationInFrames)})}
  />
  <Composition
    id="Explainer"
    component={ExplainerComp}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={30}
    defaultProps={emptyExplainer}
    calculateMetadata={({props}) => ({durationInFrames: Math.max(1, props.timeline.totalFrames), fps: props.spec.fps, width: props.spec.width, height: props.spec.height})}
  />
  <Composition id="HqTest" component={HqTest} width={1920} height={1080} fps={30} durationInFrames={120} defaultProps={{clip: 'Idle_Loop'}} />
  <Composition id="HqMuscle" component={MuscleSample} width={1920} height={1080} fps={30} durationInFrames={hqTimeline.totalFrames} defaultProps={{captions: true}} />
  </>
);
