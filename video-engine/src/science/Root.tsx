import React from 'react';
import {Composition} from 'remotion';
import {ScienceVideo, type ScienceManifest} from './ScienceVideo.tsx';
import {loadFonts} from '../lib/fonts';

loadFonts();

const empty: ScienceManifest = {fps: 30, width: 1920, height: 1080, visualStyle: 'cinematic_science', captions: false, cues: [], scenes: []};

export const ScienceRoot: React.FC = () => (
  <Composition
    id="ScienceVideo"
    component={ScienceVideo}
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
);
