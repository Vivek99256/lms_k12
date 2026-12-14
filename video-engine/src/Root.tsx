import React from 'react';
import {Composition} from 'remotion';
import {ChapterVideo} from './Video';
import {loadFonts} from './lib/fonts';
import type {Manifest} from './schema';
import {PanelPreview} from './v2/dev/PanelPreview.tsx';

loadFonts();

// Only used by `remotion studio` to have something on screen; real renders always pass the manifest as inputProps.
const demo: Manifest = {
  fps: 30, width: 1920, height: 1080, captions: false, cues: [],
  meta: {title: 'Demo', chapter: 'Demo chapter', subject: '', standard: ''},
  scenes: [{id: 's1', title: 'Demo scene', template: 'process_flow', params: {steps: ['Observe', 'Question', 'Test']}, onScreenText: [], beats: [], sentences: [], durationInFrames: 150, audio: null, concepts: []}],
};

export const Root: React.FC = () => (
  <>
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
    {/* v2 development harness: one component on a surface (scripts/preview-panel.mjs). Not used by chapter renders. */}
    <Composition
      id="PanelPreview"
      component={PanelPreview}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={240}
      defaultProps={{component: '', params: {}} as React.ComponentProps<typeof PanelPreview>}
      calculateMetadata={({props}) => ({
        durationInFrames: Math.max(1, Math.round(((props.durationMs ?? 8000) / 1000) * 30)),
        // Canvas is always Full HD (bigger only if the panel itself is), so the panel sits on a visible margin for overflow QA.
        width: Math.max(1920, (props.width ?? 0) + 120),
        height: Math.max(1080, (props.height ?? 0) + 120),
      })}
    />
  </>
);
