// The chapter video: every scene is a catalogue template fed by the approved plan, over the scene's real audio. A scene whose template is not
// in the registry is NOT drawn as a placeholder: the render is refused before it starts (scripts/render.mjs and Laravel's gate), so reaching
// the error below means a bug, and it fails loudly instead of producing a wrong video.
import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame} from 'remotion';
import type {Manifest} from './schema';
import {SceneProvider} from './components/scene';
import {Shell} from './components/shell';
import {TEMPLATES} from './templates/registry';
import {OFFLINE_TEMPLATES} from './templates/offline-registry';
import {Stage} from './lesson/kit';
import {Aside} from './lesson/layouts';
import {C, CAPTION_Y, FONT_SANS} from './lib/theme';
import {prog} from './lib/anim';
import {Scene3D} from './cinematic3d/Scene3D.tsx';
import {V2ManifestProvider} from './v2/runtime/manifest-context.tsx';

const Captions: React.FC<{cues: Manifest['cues']; skip: [number, number][]}> = ({cues, skip}) => {
  const frame = useCurrentFrame();
  if (skip.some(([a, b]) => frame >= a && frame < b)) return null; // scene_v2 scenes draw their own subtitles
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  const a = Math.min(prog(frame, cue.startFrame, 4), 1 - prog(frame, cue.endFrame - 4, 4));
  const fs = 36;
  return (
    <div style={{position: 'absolute', left: 140, right: 140, top: CAPTION_Y - 6, display: 'flex', justifyContent: 'center', opacity: a}}>
      <div style={{maxWidth: 1580, padding: '12px 34px', borderRadius: 18, background: 'rgba(16, 20, 51, 0.92)', border: '2px solid rgba(255,255,255,0.18)', boxShadow: '0 10px 26px rgba(0,0,0,0.3)', color: C.white, fontFamily: FONT_SANS, fontWeight: 600, fontSize: fs, lineHeight: 1.28, textAlign: 'center'}}>
        {cue.text}
      </div>
    </div>
  );
};

export const ChapterVideo: React.FC<{manifest: Manifest}> = ({manifest}) => {
  // Cinematic 3D scenes carry a compiled `scene3d` (scripts/render.mjs); a scene of that style without one falls back to the cinematic template look.
  const cinematic = manifest.visualStyle === 'cinematic_video_explanation' || manifest.visualStyle === 'cinematic_3d_experimental';
  let start = 0;
  const v2Ranges: [number, number][] = [];
  {
    let at = 0;
    for (const s of manifest.scenes) { if (s.template === 'scene_v2') v2Ranges.push([at, at + s.durationInFrames]); at += s.durationInFrames; }
  }
  return (
    <AbsoluteFill style={{background: cinematic ? C.night : C.paper}}>
      {manifest.scenes.map((scene, i) => {
        const Template = TEMPLATES[scene.template] ?? OFFLINE_TEMPLATES[scene.template];
        if (!Template) throw new Error(`No renderer for template "${scene.template}" (scene ${scene.id}).`);
        const from = start;
        start += scene.durationInFrames;
        return (
          <Sequence key={scene.id} from={from} durationInFrames={scene.durationInFrames} name={`${scene.id} ${scene.template}`}>
            {scene.template === 'scene_v2' ? (
              // v2 owns the whole frame (no legacy header, ribbon or caption overlay)
              <SceneProvider scene={scene} fps={manifest.fps} meta={manifest.meta}>
                <V2ManifestProvider value={{visualSpeed: manifest.visualSpeed ?? 1, captionStyle: manifest.captionStyle, captions: manifest.captions}}>
                  <Template />
                </V2ManifestProvider>
              </SceneProvider>
            ) : scene.template.startsWith('les_') ? (
              // A lesson layout draws on its own stage: no chapter ribbon, scene counter or callout.
              <SceneProvider scene={scene} fps={manifest.fps} meta={manifest.meta}>
                <Stage theme={manifest.theme ?? 'light'} heading={scene.title} captioned={Boolean(scene.params._captioned)} progress={(from + scene.durationInFrames) / manifest.scenes.reduce((n, s) => n + s.durationInFrames, 0)}>
                  {Array.isArray(scene.params.aside) ? (
                    // Pictures a teacher added to this scene: the layout draws smaller and leaves them the right side.
                    <>
                      <AbsoluteFill style={{transform: 'scale(0.78)', transformOrigin: '0 58%'}}><Template /></AbsoluteFill>
                      <Aside pictures={scene.params.aside} />
                    </>
                  ) : <Template />}
                </Stage>
              </SceneProvider>
            ) : scene.scene3d ? <Scene3D data={scene.scene3d} durationInFrames={scene.durationInFrames} /> : (
              <SceneProvider scene={scene} fps={manifest.fps} meta={manifest.meta}>
                <Shell title={scene.title} chapter={manifest.meta.chapter} index={i + 1} total={manifest.scenes.length} durationInFrames={scene.durationInFrames} cinematic={cinematic}>
                  <Template />
                </Shell>
              </SceneProvider>
            )}
            {scene.audio ? <Audio src={staticFile(scene.audio)} /> : null}
          </Sequence>
        );
      })}
      {manifest.captions ? <Captions cues={manifest.cues} skip={v2Ranges} /> : null}
    </AbsoluteFill>
  );
};
