import React from 'react';
import {Composition} from 'remotion';
import {ChapterVideo} from './Video';
import {loadFonts} from './lib/fonts';
import type {Manifest} from './schema';

loadFonts();

// Only used by `remotion studio` to have something on screen; real renders always pass the manifest as inputProps.
const demo: Manifest = {
  fps: 30, width: 1920, height: 1080, captions: false, cues: [],
  meta: {title: 'Demo', chapter: 'Demo chapter', subject: '', standard: ''},
  scenes: [{id: 's1', title: 'Demo scene', template: 'process_flow', params: {steps: ['Observe', 'Question', 'Test']}, onScreenText: [], beats: [], sentences: [], durationInFrames: 150, audio: null, concepts: []}],
};

export const Root: React.FC = () => (
  <Composition
    id="ChapterVideo"
    component={ChapterVideo}
    width={demo.width}
    height={demo.height}
    fps={demo.fps}
    durationInFrames={demo.scenes[0].durationInFrames}
    defaultProps={{manifest: demo}}
    calculateMetadata={({props}) => {
      const m = props.manifest;
      return {durationInFrames: Math.max(1, m.scenes.reduce((a, s) => a + s.durationInFrames, 0)), fps: m.fps, width: m.width, height: m.height};
    }}
  />
);
