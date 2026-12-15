// Composition for the isolated "cinematic_science" style: each scene is a sequence of 3D shots over its real narration audio, with a few
// labels projected from the same camera and burned-in captions. Nothing here knows a chapter; everything comes from the manifest.
import React from 'react';
import * as THREE from 'three';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import type {ScienceSpec, Shot, SLabel} from './types.ts';
import {ShotView} from './Shot.tsx';
import {BoardView} from './Board.tsx';
import {cameraAt, clamp, timeOf, windowAlpha, type Spoken} from './timeline.ts';

export type ScienceScene = {id: string; title: string; durationInFrames: number; audio: string | null; spoken: Spoken[]; spec: ScienceSpec};
export type ScienceManifest = {
  fps: number; width: number; height: number; visualStyle: 'cinematic_science';
  captions: boolean; cues: {startFrame: number; endFrame: number; text: string}[]; scenes: ScienceScene[];
};

const FONT = 'Inter, "Segoe UI", Arial, sans-serif';
const XFADE = 0.7; // seconds of cross-dissolve for fade/dive transitions

const TONE: Record<string, {border: string; bg: string}> = {
  name: {border: '#6F86FF', bg: 'rgba(12,16,40,0.86)'},
  term: {border: '#F2A33A', bg: 'rgba(12,16,40,0.88)'},
  safety: {border: '#E5533F', bg: 'rgba(40,10,10,0.9)'},
};

const Warn: React.FC<{size: number}> = ({size}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#FF8A7A" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4" /><path d="M12 17h.01" />
  </svg>
);

const proj = new THREE.PerspectiveCamera();
const vec = new THREE.Vector3();

const Labels: React.FC<{shot: Shot; sents: Spoken[]; t: number; start: number; end: number; alpha: number; w: number; h: number}> = ({shot, sents, t, start, end, alpha, w, h}) => {
  const k = w / 1920;
  const cam = cameraAt(shot.camera, sents, t, start);
  proj.aspect = w / h; proj.fov = cam.fov; proj.near = 0.02; proj.far = 600;
  proj.position.set(...cam.pos); proj.lookAt(...cam.look); proj.updateProjectionMatrix(); proj.updateMatrixWorld();
  return (
    <>
      {(shot.labels ?? []).map((l: SLabel, i) => {
        const a = timeOf(l.at, sents), b = l.until ? timeOf(l.until, sents) : end;
        const op = windowAlpha(t, a, b) * alpha;
        if (op <= 0) return null;
        const tone = TONE[l.tone ?? 'name'];
        let x = w / 2, y = 120 * k, pointer = false;
        if (l.anchor) {
          vec.set(...l.anchor).project(proj);
          if (vec.z > 1) return null;
          x = (vec.x * 0.5 + 0.5) * w; y = (-vec.y * 0.5 + 0.5) * h; pointer = true;
        } else if (l.slot === 'top_left') { x = 90 * k; y = 110 * k; } else if (l.slot === 'top_right') { x = w - 90 * k; y = 110 * k; }
        const rise = (1 - clamp((t - a) / 0.35)) * 14 * k;
        const translate = l.anchor ? 'translate(-50%, calc(-100% - 34px))' : l.slot === 'top_left' ? 'translate(0, 0)' : l.slot === 'top_right' ? 'translate(-100%, 0)' : 'translate(-50%, 0)';
        return (
          <React.Fragment key={i}>
            {pointer ? (
              <>
                <div style={{position: 'absolute', left: x - 6 * k, top: y - 6 * k, width: 12 * k, height: 12 * k, borderRadius: 99, background: tone.border, opacity: op, boxShadow: `0 0 ${10 * k}px ${tone.border}`}} />
                <div style={{position: 'absolute', left: x - 1.5 * k, top: y - 34 * k * 1 - 0, width: 3 * k, height: 28 * k, background: tone.border, opacity: op * 0.8}} />
              </>
            ) : null}
            <div style={{position: 'absolute', left: x, top: y + rise, transform: translate.replace('34px', `${34 * k}px`), opacity: op, display: 'flex', alignItems: 'center', gap: 12 * k,
              fontFamily: FONT, fontWeight: 650, fontSize: (l.tone === 'term' ? 40 : 34) * k, color: '#FFFFFF', background: tone.bg, border: `${3 * k}px solid ${tone.border}`,
              padding: `${8 * k}px ${22 * k}px`, borderRadius: 16 * k, whiteSpace: 'nowrap', boxShadow: '0 8px 22px rgba(0,0,0,0.35)'}}>
              {l.tone === 'safety' ? <Warn size={34 * k} /> : null}
              {l.text}
            </div>
          </React.Fragment>
        );
      })}
    </>
  );
};

/** One scene: the active shot, and during a fade/dive the next shot dissolving in over it (two canvases only for those frames). */
const SceneView: React.FC<{scene: ScienceScene}> = ({scene}) => {
  const frame = useCurrentFrame();
  const {fps, width, height, durationInFrames} = useVideoConfig();
  const t = frame / fps;
  const dur = scene.durationInFrames / fps;
  const shots = scene.spec.shots.map((s, i) => ({s, start: i === 0 ? 0 : timeOf(s.start, scene.spoken)}));
  const ends = shots.map((x, i) => (i + 1 < shots.length ? shots[i + 1].start : dur));
  const layers: {i: number; alpha: number}[] = [];
  shots.forEach((x, i) => {
    const next = shots[i + 1];
    const fadeOut = next && next.s.transition !== 'cut' ? XFADE : 0;
    const visibleTo = ends[i] + fadeOut;
    if (t < x.start || t >= visibleTo) return;
    const fadeIn = i > 0 && x.s.transition !== 'cut' ? clamp((t - x.start) / XFADE) : 1;
    layers.push({i, alpha: fadeIn});
  });
  void durationInFrames;
  return (
    <AbsoluteFill style={{background: '#05070D'}}>
      {layers.map(({i, alpha}) => {
        const {s, start} = shots[i];
        return (
          <AbsoluteFill key={s.id} style={{opacity: alpha}}>
            <ThreeCanvas width={width} height={height} shadows gl={{antialias: true, alpha: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0}} camera={{fov: 35, near: 0.02, far: 600, position: [0, 2, 8]}}>
              <ShotView shot={s} c={{t, sents: scene.spoken}} start={start} />
            </ThreeCanvas>
            {s.board ? <BoardView board={s.board} sents={scene.spoken} t={t} start={start} end={ends[i]} w={width} h={height} /> : null}
            <Labels shot={s} sents={scene.spoken} t={t} start={start} end={ends[i]} alpha={1} w={width} h={height} />
          </AbsoluteFill>
        );
      })}
    </AbsoluteFill>
  );
};

const Captions: React.FC<{cues: ScienceManifest['cues']}> = ({cues}) => {
  const frame = useCurrentFrame();
  const {width} = useVideoConfig();
  const k = width / 1920;
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  const a = Math.min(clamp((frame - cue.startFrame) / 4), 1 - clamp((frame - (cue.endFrame - 4)) / 4));
  return (
    <div style={{position: 'absolute', left: 140 * k, right: 140 * k, bottom: 60 * k, display: 'flex', justifyContent: 'center', opacity: a}}>
      <div style={{maxWidth: 1580 * k, padding: `${12 * k}px ${34 * k}px`, borderRadius: 18 * k, background: 'rgba(16, 20, 51, 0.88)', border: `${2 * k}px solid rgba(255,255,255,0.18)`,
        color: '#FFFFFF', fontFamily: FONT, fontWeight: 600, fontSize: 36 * k, lineHeight: 1.28, textAlign: 'center'}}>{cue.text}</div>
    </div>
  );
};

export const ScienceVideo: React.FC<{manifest: ScienceManifest}> = ({manifest}) => {
  let from = 0;
  return (
    <AbsoluteFill style={{background: '#05070D'}}>
      {manifest.scenes.map((sc) => {
        const f = from;
        from += sc.durationInFrames;
        return (
          <Sequence key={sc.id} from={f} durationInFrames={sc.durationInFrames} name={sc.id}>
            <SceneView scene={sc} />
            {sc.audio ? <Audio src={staticFile(sc.audio)} /> : null}
          </Sequence>
        );
      })}
      {manifest.captions ? <Captions cues={manifest.cues} /> : null}
    </AbsoluteFill>
  );
};
