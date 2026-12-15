// The explainer composition: executes a storyboard (spec) against the narration timeline, using only registered assets.
// Core engine: no chapter knowledge. Scenes are SVG (2D, parallax camera) or R3F (3D, orbit camera).
import React, {useLayoutEffect, useMemo} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {clamp, ease, lerp} from '../../lib/anim';
import type {ActorSpec, CamState, CameraMove, EaseName, ExplainerSpec, SceneSpec, Timeline} from './types';
import {actorKeys, anchorFrame, makeCtx, sceneWindows, type SceneWindow} from './timing';
import type {AssetRegistry} from './registry';

export type ExplainerProps = {spec: ExplainerSpec; timeline: Timeline; audio: string; captions: boolean};
const RegistryCtx = React.createContext<AssetRegistry | null>(null);
export const ExplainerRegistryProvider = RegistryCtx.Provider;

const easeFn = (e: EaseName | undefined) => ({linear: ease.linear, in: ease.inQuad, out: ease.outCubic, inout: ease.inOutCubic, back: ease.outBack}[e ?? 'inout']);
const CAM_KEYS: (keyof CamState)[] = ['x', 'y', 'zoom', 'rot', 'az', 'el', 'dist', 'tx', 'ty', 'tz'];

/** Camera at a scene-local frame: start state, then each move eases from the previous state to its target. */
function cameraAt(start: CamState, moves: CameraMove[], narr: SceneWindow['narr'], fps: number, sceneStart: number, frame: number): Required<Pick<CamState, 'x' | 'y' | 'zoom' | 'rot'>> & CamState {
  const state: CamState = {x: 960, y: 540, zoom: 1, rot: 0, az: 0, el: 0.2, dist: 10, tx: 0, ty: 0, tz: 0, ...start};
  const ms = moves.map((m) => ({m, s: anchorFrame(m.at, narr, fps) - sceneStart})).sort((a, b) => a.s - b.s);
  for (const {m, s} of ms) {
    const e = s + Math.max(1, Math.round(m.dur * fps));
    const t = frame >= e ? 1 : frame <= s ? 0 : easeFn(m.ease)(clamp((frame - s) / (e - s)));
    if (t === 0) break;
    for (const k of CAM_KEYS) if (m.to[k] !== undefined) state[k] = lerp(state[k] as number, m.to[k] as number, t);
    if (t < 1) break;
  }
  return state as ReturnType<typeof cameraAt>;
}

const Vignette: React.FC<{mood: SceneSpec['mood']}> = ({mood}) => (
  <>
    <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 52%, rgba(6,10,28,0.55) 100%)', pointerEvents: 'none'}} />
    <AbsoluteFill style={{background: mood === 'cool' ? 'radial-gradient(circle at 18% 12%, rgba(120,180,255,0.16), rgba(0,0,0,0) 55%)' : 'radial-gradient(circle at 18% 12%, rgba(255,214,150,0.20), rgba(0,0,0,0) 55%)', mixBlendMode: 'screen', pointerEvents: 'none'}} />
  </>
);

const actorOpacity = (a: ActorSpec, frame: number, narr: SceneWindow['narr'], fps: number, start: number) => {
  let o = 1;
  if (a.appear) o = clamp((frame - (anchorFrame(a.appear, narr, fps) - start)) / 12);
  if (a.disappear) o = Math.min(o, 1 - clamp((frame - (anchorFrame(a.disappear, narr, fps) - start)) / 12));
  return o;
};

const SvgScene: React.FC<{w: SceneWindow; spec: ExplainerSpec; timeline: Timeline; frame: number}> = ({w, spec, timeline, frame}) => {
  const reg = React.useContext(RegistryCtx)!;
  const {fps, width, height} = spec;
  const cam = cameraAt(w.spec.camera.start, w.spec.camera.moves ?? [], w.narr, fps, w.start, frame);
  // Subtle handheld drift so the frame is never perfectly still (cinematic, not a camera effect standing in for animation).
  const dx = Math.sin(frame / 71) * 5, dy = Math.cos(frame / 93) * 3.5, dz = 1 + Math.sin(frame / 120) * 0.004;
  const ordered = [...w.spec.actors].sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));
  const amp = timeline.amp[Math.min(w.start + frame, timeline.amp.length - 1)] ?? 0;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', inset: 0}}>
      {ordered.map((a) => {
        const def = reg.get(a.asset);
        if (!def) return null;
        const d = a.depth ?? (def.kind === 'environment' ? 0.4 : 1);
        const zd = 1 + (cam.zoom * dz - 1) * d;
        const cx = width / 2 + (cam.x + dx - width / 2) * d, cy = height / 2 + (cam.y + dy - height / 2) * d;
        const keys = actorKeys(w.spec.actions, a.id, w.narr, fps, w.start);
        const ctx = makeCtx(a, keys, frame, fps, amp);
        const op = actorOpacity(a, frame, w.narr, fps, w.start);
        if (op <= 0) return null;
        const Comp = def.component;
        const s = a.at.scale ?? 1;
        return (
          <g key={a.id} opacity={op} transform={`translate(${width / 2} ${height / 2}) rotate(${cam.rot * d}) scale(${zd}) translate(${-cx} ${-cy})`}>
            <g transform={`translate(${a.at.x} ${a.at.y}) rotate(${a.at.rot ?? 0}) scale(${(a.at.flip ? -1 : 1) * s} ${s})`}>
              <Comp ctx={ctx} />
            </g>
          </g>
        );
      })}
    </svg>
  );
};

const CameraRig3D: React.FC<{cam: CamState}> = ({cam}) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    const {az = 0, el = 0.2, dist = 10, tx = 0, ty = 0, tz = 0} = cam;
    camera.position.set(tx + dist * Math.cos(el) * Math.sin(az), ty + dist * Math.sin(el), tz + dist * Math.cos(el) * Math.cos(az));
    camera.up.set(0, 1, 0);
    camera.lookAt(tx, ty, tz);
    camera.fov = 38;
    camera.near = 0.1;
    camera.far = 400;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });
  return null;
};

const R3fScene: React.FC<{w: SceneWindow; spec: ExplainerSpec; timeline: Timeline; frame: number}> = ({w, spec, timeline, frame}) => {
  const reg = React.useContext(RegistryCtx)!;
  const overlay = w.spec.actors.filter((a) => reg.get(a.asset)?.renderer === 'svg');
  const {fps, width, height} = spec;
  const cam = cameraAt(w.spec.camera.start, w.spec.camera.moves ?? [], w.narr, fps, w.start, frame);
  const amp = timeline.amp[Math.min(w.start + frame, timeline.amp.length - 1)] ?? 0;
  const ordered = [...w.spec.actors].filter((a) => reg.get(a.asset)?.renderer !== 'svg').sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));
  return (
    <>
    <ThreeCanvas width={width} height={height} camera={{fov: 38, near: 0.1, far: 400, position: [0, 2, 10]}} gl={{antialias: true}}>
      <CameraRig3D cam={{...cam, az: (cam.az ?? 0) + Math.sin(frame / 160) * 0.015}} />
      {ordered.map((a) => {
        const def = reg.get(a.asset);
        if (!def) return null;
        const keys = actorKeys(w.spec.actions, a.id, w.narr, fps, w.start);
        const ctx = makeCtx(a, keys, frame, fps, amp);
        const op = actorOpacity(a, frame, w.narr, fps, w.start);
        if (op <= 0) return null;
        const Comp = def.component;
        return (
          <group key={a.id} position={[a.at.x, a.at.y, (a.at as {z?: number}).z ?? 0]} rotation={[0, ((a.at.rot ?? 0) * Math.PI) / 180, 0]} scale={a.at.scale ?? 1}>
            <Comp ctx={ctx} />
          </group>
        );
      })}
    </ThreeCanvas>
    {overlay.length ? <SvgScene w={{...w, spec: {...w.spec, actors: overlay, camera: {start: {x: spec.width / 2, y: spec.height / 2, zoom: 1}}}}} spec={spec} timeline={timeline} frame={frame} /> : null}
    </>
  );
};

const SceneView: React.FC<{w: SceneWindow; spec: ExplainerSpec; timeline: Timeline}> = ({w, spec, timeline}) => {
  const raw = useCurrentFrame(); // frame within this Sequence, which starts transFrames before the scene
  const frame = raw - w.transFrames;
  const {width, height} = spec;
  const t = w.transFrames > 0 ? ease.outCubic(clamp(raw / w.transFrames)) : 1;
  const tr = w.spec.transitionIn;
  const org = tr?.origin ?? [width / 2, height / 2];
  const diag = Math.hypot(width, height);
  const clip = tr?.type === 'iris' ? `circle(${(t * diag).toFixed(1)}px at ${org[0]}px ${org[1]}px)` : tr?.type === 'wipe' ? `inset(0 ${((1 - t) * 100).toFixed(2)}% 0 0)` : undefined;
  const opacity = tr?.type === 'fade' ? t : 1;
  const pushX = tr?.type === 'push' ? (1 - t) * width * 0.35 : 0;
  return (
    <AbsoluteFill style={{background: w.spec.background ?? '#101433', clipPath: clip, opacity, transform: pushX ? `translateX(${pushX}px)` : undefined}}>
      {w.spec.renderer === 'svg' ? <SvgScene w={w} spec={spec} timeline={timeline} frame={frame} /> : <R3fScene w={w} spec={spec} timeline={timeline} frame={frame} />}
      <Vignette mood={w.spec.mood} />
    </AbsoluteFill>
  );
};

const Captions: React.FC<{cues: Timeline['cues']; fontFamily?: string}> = ({cues}) => {
  const frame = useCurrentFrame();
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  const fadeIn = clamp((frame - cue.startFrame) / 5);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 54, display: 'flex', justifyContent: 'center', opacity: fadeIn}}>
      <div style={{maxWidth: 1500, padding: '12px 28px', borderRadius: 14, background: 'rgba(8,12,32,0.78)', color: '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 600, fontSize: 40, lineHeight: 1.25, textAlign: 'center'}}>{cue.text}</div>
    </div>
  );
};

export const Explainer: React.FC<ExplainerProps & {registry: AssetRegistry}> = ({spec, timeline, audio, captions, registry}) => {
  useVideoConfig();
  const wins = useMemo(() => sceneWindows(spec, timeline), [spec, timeline]);
  return (
    <RegistryCtx.Provider value={registry}>
      <AbsoluteFill style={{background: '#05070f'}}>
        {wins.map((w) => (
          <Sequence key={w.spec.id} from={w.start - w.transFrames} durationInFrames={w.end - w.start + w.transFrames} layout="none">
            <SceneView w={w} spec={spec} timeline={timeline} />
          </Sequence>
        ))}
        {captions ? <Captions cues={timeline.cues} /> : null}
        <Audio src={staticFile(audio)} />
      </AbsoluteFill>
    </RegistryCtx.Provider>
  );
};
