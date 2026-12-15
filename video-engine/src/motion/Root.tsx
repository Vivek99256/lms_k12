import React from 'react';
import {Composition} from 'remotion';
import {MotionVideo, type MotionManifest} from './MotionVideo.tsx';
import {loadFonts} from '../lib/fonts';

loadFonts();

const empty: MotionManifest = {fps: 30, width: 1920, height: 1080, visualStyle: 'cartoon_motion_experimental', captions: false, cues: [], scenes: []};

export const MotionRoot: React.FC = () => (
  <Composition
    id="MotionVideo"
    component={MotionVideo}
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
