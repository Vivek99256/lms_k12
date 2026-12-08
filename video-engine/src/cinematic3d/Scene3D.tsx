// One Cinematic 3D scene inside the chapter video: the compiled spec drawn live with Three.js, or (for the few scenes rendered by Blender)
// the pre-rendered pictures, plus readable 2D labels projected from the same camera and the spec's own transition. Captions and audio stay
// with the chapter video, exactly as for every other style.
import React from 'react';
import {AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import type {Scene3D as Scene3DData} from '../schema.ts';
import {QualityCtx} from './common.tsx';
import {ENV_DEF, Stage, projectLabels} from './Stage.tsx';

const INK = '#101433';
const FONT = 'Inter, "Segoe UI", Arial, sans-serif';

const Labels: React.FC<{data: Scene3DData; t: number; dur: number; w: number; h: number}> = ({data, t, dur, w, h}) => {
  const k = w / 1920; // label sizes are designed for 1080p
  const ls = projectLabels(data.spec, t, data.starts, dur, w, h).filter((l) => l.visible);
  return (
    <>
      {ls.map((l, i) => (
        <div key={i} style={{position: 'absolute', left: l.x, top: l.y, transform: 'translate(-50%, -100%)', opacity: l.opacity, fontFamily: FONT, fontWeight: 700, whiteSpace: 'nowrap',
          fontSize: (l.kind === 'axis' ? 26 : 34) * k, color: l.kind === 'axis' ? '#C9CEE8' : '#fff', background: l.kind === 'axis' ? 'transparent' : 'rgba(16,20,51,0.9)',
          border: l.kind === 'axis' ? 'none' : `${3 * k}px solid ${l.color}`, padding: l.kind === 'axis' ? 0 : `${4 * k}px ${18 * k}px`, borderRadius: 14 * k}}>{l.text}</div>
      ))}
    </>
  );
};

/** Blender background: picture n covers `step` video frames (12 fps motion inside the 30 fps video). */
const Plate: React.FC<{plate: NonNullable<Scene3DData['plate']>; frame: number}> = ({plate, frame}) => {
  const n = Math.min(plate.count - 1, Math.floor(frame / plate.step));
  return <Img src={staticFile(`${plate.dir}/p-${String(n).padStart(4, '0')}.jpg`)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />;
};

export const Scene3D: React.FC<{data: Scene3DData; durationInFrames: number}> = ({data, durationInFrames}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const t = frame / fps;
  const dur = durationInFrames / fps;
  const sent = data.starts.reduce((k, s, i) => (t >= s ? i : k), -1);
  const amp = data.amp[Math.min(frame, data.amp.length - 1)] ?? 0, zcr = data.zcr[Math.min(frame, data.zcr.length - 1)] ?? 0;
  // the scene's own transition (iris opens from the centre, wipe slides, fade dims), in and out
  const IN = 18, OUT = 9;
  const p = Math.min(interpolate(frame, [0, IN], [0, 1], {extrapolateRight: 'clamp'}), interpolate(frame, [durationInFrames - OUT, durationInFrames], [1, 0], {extrapolateLeft: 'clamp'}));
  const e = (x: number) => 1 - Math.pow(1 - x, 3);
  const kind = data.spec.transition;
  const clip = kind === 'iris' ? `circle(${(e(p) * 78).toFixed(2)}% at 50% 50%)` : kind === 'wipe' ? `inset(0 ${((1 - e(p)) * 100).toFixed(2)}% 0 0)` : undefined;
  const bg = (ENV_DEF[data.spec.env] ?? ENV_DEF.studio).horizon;
  return (
    <AbsoluteFill style={{background: INK}}>
      <AbsoluteFill style={{clipPath: clip, opacity: kind === 'fade' ? e(p) : 1, background: bg}}>
        {/* separate absolute layers: in the flex flow a full-size picture squeezes the canvas to 0 px and R3F never starts */}
        {data.renderer === 'blender' && data.plate ? <AbsoluteFill><Plate plate={data.plate} frame={frame} /></AbsoluteFill> : null}
        <AbsoluteFill>
          <QualityCtx.Provider value={{outline: true, seg: 1}}>
            {/* Blender scenes: the same animated guide is drawn over the picture on a transparent canvas, so it is identical in every renderer. */}
            <ThreeCanvas width={width} height={height} camera={{fov: 40, near: 0.1, far: 1500, position: [0, 3, 12]}} gl={{antialias: true, alpha: true}}>
              <Stage spec={data.spec} t={t} starts={data.starts} duration={dur} amp={amp} zcr={zcr} intent={data.intents[sent] ?? 'fact'}
                layer={data.renderer === 'blender' && data.plate ? 'guide' : 'all'} />
            </ThreeCanvas>
          </QualityCtx.Provider>
        </AbsoluteFill>
        <Labels data={data} t={t} dur={dur} w={width} h={height} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
