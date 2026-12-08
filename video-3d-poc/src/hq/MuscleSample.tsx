// 25-30 s high-quality sample: "voluntary movement" (Std 9 Science ch 3). Remotion composes; Three.js renders GLB assets
// built/cleaned in Blender; narration + captions come from the approved sentences' real timings.
import React, {useEffect, useMemo, useState} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import timeline from '../../data/explainer/hqmuscle.timeline.json';
import {buildWorld, loadAssets, type Assets, type Beats, type World} from './world';

type Sent = {n: number; startFrame: number; endFrame: number; words: {w?: string; text?: string; startFrame?: number; start?: number}[]};
const word = (scene: string, n: number, w: string): number => {
  const s = (timeline.scenes as unknown as {id: string; sentences: Sent[]}[]).find((x) => x.id === scene)!.sentences.find((x) => x.n === n)!;
  const hit = s.words.find((x) => (x.w ?? x.text ?? '').toLowerCase().replace(/[^a-z]/g, '') === w);
  if (!hit) throw new Error(`word ${w} not found in ${scene}.${n}`);
  return hit.startFrame ?? Math.round((hit.start ?? 0) * 30);
};
export const BEATS: Beats = {
  lift: word('s16', 1, 'lift'), skeletal: word('s16', 2, 'skeletal'), attached: word('s16', 2, 'attached'),
  fibres: word('s16', 3, 'long'), nuclei: word('s16', 3, 'nuclei'), striations: word('s16', 3, 'striations'),
  axon: word('s17', 6, 'axon'), terminals: word('s17', 6, 'terminals'), muscles: word('s17', 6, 'muscles'), end: timeline.totalFrames - 40,
};

const Rig: React.FC<{world: World; envIntensity: number}> = ({world, envIntensity}) => {
  const {camera, scene} = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  cam.position.copy(world.cam.pos); cam.fov = world.cam.fov; cam.near = 0.05; cam.far = 60; cam.lookAt(world.cam.look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  scene.environment = world.root.userData.env; scene.environmentIntensity = envIntensity;
  return null;
};

type Label = {text: string; from: number; to: number; point: keyof World['labelPoints']; dx: number; dy: number};
const LABELS: Label[] = [
  {text: 'Skeletal muscle', from: BEATS.skeletal + 16, to: BEATS.attached + 30, point: 'biceps', dx: 90, dy: -60},
  {text: 'Tendon', from: BEATS.attached + 2, to: BEATS.attached + 56, point: 'tendon', dx: 100, dy: 40},
  {text: 'Bone', from: BEATS.attached + 12, to: BEATS.attached + 56, point: 'bone', dx: -150, dy: -10},
  {text: 'Nuclei', from: BEATS.nuclei + 4, to: BEATS.nuclei + 50, point: 'fibre', dx: 150, dy: -90},
  {text: 'Striations', from: BEATS.striations - 2, to: BEATS.striations + 44, point: 'fibre', dx: -170, dy: 70},
  {text: 'Nerve', from: BEATS.axon + 6, to: BEATS.terminals + 12, point: 'nerve', dx: -130, dy: -40},
];

export type DebugCam = {pos: [number, number, number]; look: [number, number, number]; fov: number};
export const MuscleSample: React.FC<{captions?: boolean; debugCam?: DebugCam; debugGlass?: [number, number, number, number]}> = ({captions = true, debugCam, debugGlass}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const [assets, setAssets] = useState<Assets | null>(null);
  const [handle] = useState(() => delayRender('hq assets', {timeoutInMilliseconds: 240000}));
  useEffect(() => { loadAssets().then((a) => { setAssets(a); continueRender(handle); }).catch((e) => cancelRender(e)); }, [handle]);
  const world = useMemo(() => (assets ? buildWorld(assets, BEATS) : null), [assets]);
  if (world) {
    if (debugGlass) world.debug.glass = debugGlass;
    world.update(frame);
    if (debugCam) { world.cam.pos.set(...debugCam.pos); world.cam.look.set(...debugCam.look); world.cam.fov = debugCam.fov; }
  }
  const proj = useMemo(() => new THREE.PerspectiveCamera(30, width / height, 0.05, 60), [width, height]);
  const labelEls: React.ReactNode[] = [];
  if (world) {
    proj.position.copy(world.cam.pos); proj.fov = world.cam.fov; proj.lookAt(world.cam.look); proj.updateProjectionMatrix(); proj.updateMatrixWorld();
    for (const l of LABELS) {
      const a = Math.min(1, Math.max(0, (frame - l.from) / 8)) * Math.min(1, Math.max(0, (l.to - frame) / 8)); if (a <= 0) continue;
      const p = world.labelPoints[l.point].clone().project(proj); const x = (p.x * 0.5 + 0.5) * width, y = (-p.y * 0.5 + 0.5) * height;
      labelEls.push(
        <div key={l.text} style={{position: 'absolute', left: 0, top: 0, opacity: a, pointerEvents: 'none'}}>
          <svg width={width} height={height} style={{position: 'absolute', left: 0, top: 0}}><line x1={x} y1={y} x2={x + l.dx} y2={y + l.dy} stroke="rgba(255,255,255,0.85)" strokeWidth={2} /><circle cx={x} cy={y} r={5} fill="#fff" /></svg>
          <div style={{position: 'absolute', left: x + l.dx - (l.dx < 0 ? 280 : 0), top: y + l.dy - 18, width: 280, textAlign: l.dx < 0 ? 'right' : 'left'}}>
            <span style={{display: 'inline-block', padding: '6px 14px', borderRadius: 10, background: 'rgba(8,14,26,0.82)', color: '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 600, fontSize: 28}}>{l.text}</span>
          </div>
        </div>);
    }
  }
  const cue = (timeline.cues as {startFrame: number; endFrame: number; text: string}[]).find((c) => frame >= c.startFrame && frame < c.endFrame);
  return (
    <AbsoluteFill style={{background: '#0b0f14'}}>
      {world ? (
        <ThreeCanvas width={width} height={height} shadows gl={{antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0}} camera={{fov: 30, near: 0.05, far: 60, position: [0, 1.5, 3]}}>
          <Rig world={world} envIntensity={world.root.userData.envIntensity ?? 1} />
          <primitive object={world.root} />
        </ThreeCanvas>
      ) : null}
      <AbsoluteFill style={{pointerEvents: 'none'}}>{labelEls}</AbsoluteFill>
      {captions && cue ? (
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 54, display: 'flex', justifyContent: 'center'}}>
          <div style={{maxWidth: 1500, padding: '12px 28px', borderRadius: 14, background: 'rgba(8,12,32,0.78)', color: '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 600, fontSize: 40, lineHeight: 1.25, textAlign: 'center'}}>{cue.text}</div>
        </div>
      ) : null}
      <Audio src={staticFile('explainer/hqmuscle/narration.wav')} />
    </AbsoluteFill>
  );
};
