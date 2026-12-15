// One scene as a Remotion composition: 3D stage (R3F) + 2D label overlay + word-timed captions + a cinematic dip transition.
// Muted on purpose: the cached narration is muxed afterwards, so each scene's picture can be cached on its own.
import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {QualityCtx} from '../three/common';
import {Stage, projectLabels, ENV_DEF} from './Stage';
import {timeOf} from './validate2';
import {QUALITY, type Quality, type SceneData2} from './manifest2';

const INK = '#101433';
const FONT = 'Inter, "Segoe UI", Arial, sans-serif';

const Labels: React.FC<{data: SceneData2; t: number; w: number; h: number}> = ({data, t, w, h}) => {
  const starts = data.sentences.map((s) => s.start);
  const ls = projectLabels(data.spec, t, starts, data.durationInFrames / 30, w, h).filter((l) => l.visible);
  return (
    <>
      {ls.map((l, i) => (
        <div key={i} style={{position: 'absolute', left: l.x, top: l.y, transform: 'translate(-50%, -100%)', opacity: l.opacity, fontFamily: FONT, fontWeight: 700, whiteSpace: 'nowrap',
          fontSize: l.kind === 'axis' ? 26 : 34, color: l.kind === 'axis' ? '#C9CEE8' : '#fff', background: l.kind === 'axis' ? 'transparent' : 'rgba(16,20,51,0.9)', border: l.kind === 'axis' ? 'none' : `3px solid ${l.color}`,
          padding: l.kind === 'axis' ? 0 : '4px 18px', borderRadius: 14}}>{l.text}</div>
      ))}
    </>
  );
};

const Captions: React.FC<{cues: SceneData2['cues']; frame: number}> = ({cues, frame}) => {
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  const a = Math.max(0, Math.min(1, (frame - cue.startFrame) / 4, (cue.endFrame - frame) / 4));
  return (
    <div style={{position: 'absolute', left: 140, right: 140, bottom: 44, display: 'flex', justifyContent: 'center', opacity: a}}>
      <div style={{maxWidth: 1500, padding: '10px 30px', borderRadius: 16, background: 'rgba(16,20,51,0.88)', color: '#fff', fontFamily: FONT, fontWeight: 600, fontSize: 38, lineHeight: 1.25, textAlign: 'center'}}>{cue.text}</div>
    </div>
  );
};

export const SceneV2: React.FC<{data: SceneData2; quality?: Quality; captions?: boolean}> = ({data, quality = 'high', captions = true}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const t = frame / fps;
  const starts = data.sentences.map((s) => s.start);
  const dur = data.durationInFrames / fps;
  const sent = data.sentences.find((s) => t >= s.start && t < s.end);
  const q = QUALITY[quality];
  const amp = data.amp[Math.min(frame, data.amp.length - 1)] ?? 0, zcr = data.zcr[Math.min(frame, data.zcr.length - 1)] ?? 0;
  // dip transition in/out (iris opens from the centre; wipe slides; fade dims) — baked into the segment so each segment is self-contained
  const IN = 18, OUT = 9;
  const pin = interpolate(frame, [0, IN], [0, 1], {extrapolateRight: 'clamp'}), pout = interpolate(frame, [data.durationInFrames - OUT, data.durationInFrames], [1, 0], {extrapolateLeft: 'clamp'});
  const p = Math.min(pin, pout);
  const e = (x: number) => 1 - Math.pow(1 - x, 3);
  const kind = data.spec.transition;
  const clip = kind === 'iris' ? `circle(${(e(p) * 78).toFixed(2)}% at 50% 50%)` : kind === 'wipe' ? `inset(0 ${((1 - e(p)) * 100).toFixed(2)}% 0 0)` : undefined;
  const fadeOp = kind === 'fade' ? e(p) : 1;
  const bg = (ENV_DEF[data.spec.env] ?? ENV_DEF.studio).horizon;
  return (
    <AbsoluteFill style={{background: INK}}>
      <AbsoluteFill style={{clipPath: clip, opacity: fadeOp, background: bg}}>
        <QualityCtx.Provider value={{outline: q.outline, seg: q.seg}}>
          <ThreeCanvas width={width} height={height} camera={{fov: 40, near: 0.1, far: 1500, position: [0, 3, 12]}} gl={{antialias: quality !== 'low'}}>
            <Stage spec={data.spec} t={t} starts={starts} duration={dur} amp={amp} zcr={zcr} intent={sent?.intent ?? 'statement'} />
          </ThreeCanvas>
        </QualityCtx.Provider>
        <Labels data={data} t={t} w={width} h={height} />
      </AbsoluteFill>
      {captions ? <Captions cues={data.cues} frame={frame} /> : null}
    </AbsoluteFill>
  );
};
export {timeOf};
