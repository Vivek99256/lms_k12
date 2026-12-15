// POC composition: each scene is a Three.js scene (React Three Fiber via @remotion/three) over the SAME cached narration audio the production video used.
import React, {useMemo} from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import type {PocManifest, SceneData} from './lib/manifest';
import {validateSpec} from './spec/validate';
import {ProjectileModel} from './scenes/ProjectileModel';
import {ModelSimplification} from './scenes/ModelSimplification';
import {useLabelFont} from './three/common';

const FADE = 10;

const Captions: React.FC<{cues: PocManifest['cues']}> = ({cues}) => {
  const frame = useCurrentFrame();
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  const a = Math.min(1, (frame - cue.startFrame) / 4, (cue.endFrame - frame) / 4);
  return (
    <div style={{position: 'absolute', left: 140, right: 140, bottom: 48, display: 'flex', justifyContent: 'center', opacity: Math.max(0, a)}}>
      <div style={{maxWidth: 1500, padding: '10px 30px', borderRadius: 16, background: 'rgba(16, 20, 51, 0.88)', color: '#fff', fontFamily: 'Inter, "Segoe UI", Arial, sans-serif', fontWeight: 600, fontSize: 38, lineHeight: 1.25, textAlign: 'center'}}>
        {cue.text}
      </div>
    </div>
  );
};

const SceneView: React.FC<{scene: SceneData; fps: number; width: number; height: number}> = ({scene, fps, width, height}) => {
  const frame = useCurrentFrame();
  const fontReady = useLabelFont();
  useMemo(() => {
    const problems = validateSpec(scene.spec, {sentences: scene.sentences.length, durationSeconds: scene.durationInFrames / fps});
    if (problems.length) throw new Error(`Invalid scene spec ${scene.id}: ${problems.join('; ')}`);
  }, [scene, fps]);
  const Mod = scene.spec.module === 'projectile_model' ? ProjectileModel : ModelSimplification;
  const fade = interpolate(frame, [0, FADE, scene.durationInFrames - FADE, scene.durationInFrames], [1, 0, 0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{background: '#101433'}}>
      <ThreeCanvas width={width} height={height} shadows camera={{fov: 42, near: 0.1, far: 1500, position: [0, 2, 10]}}>
        <Mod scene={scene} frame={frame} fps={fps} fontReady={fontReady} />
      </ThreeCanvas>
      <AbsoluteFill style={{background: '#101433', opacity: fade, pointerEvents: 'none'}} />
    </AbsoluteFill>
  );
};

export const PocVideo: React.FC<{manifest: PocManifest}> = ({manifest}) => {
  let start = 0;
  return (
    <AbsoluteFill style={{background: '#101433'}}>
      {manifest.scenes.map((scene) => {
        const from = start;
        start += scene.durationInFrames;
        return (
          <Sequence key={scene.id} from={from} durationInFrames={scene.durationInFrames} name={scene.id}>
            <SceneView scene={scene} fps={manifest.fps} width={manifest.width} height={manifest.height} />
            <Audio src={staticFile(scene.audio)} />
          </Sequence>
        );
      })}
      <Captions cues={manifest.cues} />
    </AbsoluteFill>
  );
};
