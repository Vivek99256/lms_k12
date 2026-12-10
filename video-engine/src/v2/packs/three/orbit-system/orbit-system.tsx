import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {PanelRenderProps} from '../../../types.ts';
import {useSurface, type Surface} from '../../../theme.tsx';
import {cameraFor, project, type CameraSpec} from '../lib/camera.ts';
import {mixHex} from '../lib/color.ts';
import {Chip, fontFor} from '../lib/dom.tsx';
import {placeLabels, textBox} from '../lib/labels.ts';
import {FOV, ThreeStage} from '../lib/stage.tsx';
import {rad, type V3} from '../lib/vec.ts';
import {idOf, orbitPoints, reach, verifyOrbit, worldPosition, type Body, type OrbitParams} from './orbit-math.ts';

type BodyView = {b: Body; i: number; pos: V3; parentPos: V3 | null; color: string; scale: number; spin: number; emph: number};

const Orb: React.FC<{v: BodyView; s: Surface}> = ({v, s}) => {
  const {b, pos, color, scale, spin} = v;
  const r = b.radius * scale * (1 + 0.18 * v.emph);
  if (scale <= 0.001) return null;
  const tilted = (b.tilt ?? 0) !== 0;
  return (
    <group position={pos}>
      <group rotation={[0, 0, rad(b.tilt ?? 0)]}>
        <group rotation={[0, spin, 0]}>
          <mesh castShadow receiveShadow><sphereGeometry args={[r, 40, 28]} /><meshStandardMaterial color={color} roughness={0.85} metalness={0} /></mesh>
          <mesh position={[r * 0.98, 0, 0]} scale={r * 0.16}><sphereGeometry args={[1, 12, 8]} /><meshBasicMaterial color={s.ink} /></mesh>
        </group>
        {tilted ? <mesh scale={[r * 0.03, r * 3.0, r * 0.03]}><cylinderGeometry args={[1, 1, 1, 8]} /><meshBasicMaterial color={s.ink} /></mesh> : null}
        {b.ring ? (
          <mesh rotation={[-Math.PI / 2, 0, 0]} scale={scale}>
            <ringGeometry args={[b.ring.inner, b.ring.outer, 72]} />
            <meshStandardMaterial color={mixHex(color, s.bg, 0.35)} side={THREE.DoubleSide} roughness={0.9} />
          </mesh>
        ) : null}
      </group>
      <mesh scale={r * 1.045}><sphereGeometry args={[1, 28, 18]} /><meshBasicMaterial color={s.ink} side={THREE.BackSide} /></mesh>
    </group>
  );
};

const OrbitLine: React.FC<{b: Body; parentPos: V3; tube: number; color: string; opacity: number}> = ({b, parentPos, tube, color, opacity}) => (
  <group position={parentPos} rotation={[rad(b.incline ?? 0), 0, 0]}>
    <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[b.orbit ?? 0, tube, 6, 160]} /><meshBasicMaterial color={color} transparent opacity={opacity} /></mesh>
  </group>
);

export const OrbitSystem: React.FC<PanelRenderProps<OrbitParams>> = ({params, time, width, height}) => {
  const s = useSurface();
  const bodies = params.bodies;
  useMemo(() => { const errs = verifyOrbit(params).filter((i) => i.level === 'error'); if (errs.length) throw new Error(`Invalid orbit_system parameters: ${errs.map((e) => `${e.path} ${e.message}`).join('; ')}`); }, [params]);
  const cycles = params.cycles ?? 2, runMs = params.runMs ?? 12000;
  const tau = time.progress(params.startAt as never, runMs, {easing: 'linear', fallbackMs: 400});

  // which highlight is current: the latest one that has started
  let active = -1, hlP = 0;
  (params.highlight ?? []).forEach((h) => { const p = time.progress(h.at as never, h.ms ?? 700, {easing: 'inOut', fallbackMs: 1e9}); if (p > 0) { active = bodies.findIndex((b, j) => idOf(b, j) === h.body); hlP = p } });

  const views: BodyView[] = bodies.map((b, i) => {
    const pos = worldPosition(bodies, i, tau, cycles);
    const pi = b.parent === undefined ? -1 : bodies.findIndex((x, j) => idOf(x, j) === b.parent);
    const parentPos = (b.orbit ?? 0) > 0 ? (pi >= 0 ? worldPosition(bodies, pi, tau, cycles) : [0, 0, 0] as V3) : null;
    const emph = i === active ? hlP : 0;
    const dim = active >= 0 && i !== active ? 0.55 * hlP : 0;
    const base = s.accents[(b.color ?? i) % s.accents.length].solid;
    return {b, i, pos, parentPos, color: mixHex(base, s.bg, dim), scale: time.stagger(undefined, i, 140, 600, {easing: 'back', fallbackMs: 0}), spin: 2 * Math.PI * (b.spin ?? 0) * cycles * tau, emph};
  });

  const pts = useMemo(() => orbitPoints(bodies), [bodies]);
  const cam = params.camera;
  const spec: CameraSpec = {preset: (cam?.preset as CameraSpec['preset']) ?? 'iso', to: cam?.to as CameraSpec['to'], sweepDeg: cam?.sweepDeg ?? (cam?.preset ? undefined : 35)};
  const camProgress = time.progress(undefined, runMs + 1500, {easing: 'linear'});
  const blend = cam?.to ? time.progress(cam.at as never, cam.ms ?? 1600, {easing: 'inOut', fallbackMs: runMs * 0.6}) : 0;
  const pose = cameraFor(spec, camProgress, blend, pts, FOV, width, height, {left: 40, right: 40, top: 40, bottom: 40});
  const maxReach = Math.max(1, ...bodies.map((_, i) => reach(bodies, i)));
  const tube = Math.max(0.008, maxReach * 0.0035);

  // labels: placed beside their bodies, kept apart and inside the panel
  const fs = Math.max(32, fontFor(height, 0.042));
  const pxPerUnit = (depth: number) => (height / 2) / (depth * Math.tan(rad(FOV) / 2));
  const labelled = views.filter((v) => v.b.name && v.b.label !== false && v.scale > 0.5);
  const anchors = new Map<string, {x: number; y: number; r: number}>();
  const placed = placeLabels(labelled.map((v) => {
    const q = project(pose, width, height, v.pos), box = textBox(v.b.name!, fs, 0.5);
    const rpx = v.b.radius * pxPerUnit(q.depth);
    anchors.set(String(v.i), {x: q.x, y: q.y, r: rpx});
    return {id: String(v.i), x: q.x + box.w / 2 + rpx * 0.8 + 6, y: q.y - rpx * 0.9 - box.h / 2, w: box.w, h: box.h, priority: v.i === active ? 10 : v.b.radius};
  }), {w: width, h: height});
  const overlay = (
    <>
      {/* leader lines from a body to its label when the label had to move away from it */}
      <svg width={width} height={height} style={{position: 'absolute', left: 0, top: 0, pointerEvents: 'none'}}>
        {placed.map((l) => {
          const a = anchors.get(l.id)!, v = views[Number(l.id)];
          const ty = Math.min(l.y + l.h / 2, Math.max(l.y - l.h / 2, a.y)), tx = Math.min(l.x + l.w / 2, Math.max(l.x - l.w / 2, a.x));
          const d = Math.hypot(tx - a.x, ty - a.y);
          if (d < a.r + 24) return null;
          const k = a.r / d;
          return <line key={l.id} x1={a.x + (tx - a.x) * k} y1={a.y + (ty - a.y) * k} x2={tx} y2={ty} stroke={s.accents[(v.b.color ?? v.i) % s.accents.length].solid} strokeWidth={3} strokeLinecap="round" opacity={0.8 * v.scale} />;
        })}
      </svg>
      {placed.map((l) => {
        const v = views[Number(l.id)], on = v.i === active, quiet = active >= 0 && !on;
        return <Chip key={l.id} x={l.x} y={l.y} size={fs} text={v.b.name!} opacity={quiet ? 1 - 0.5 * hlP : 1} border={on ? s.accents[(v.b.color ?? v.i) % s.accents.length].solid : s.line} weight={on ? 700 : 600} />;
      })}
    </>
  );

  const showOrbits = params.showOrbits !== false;
  return (
    <ThreeStage width={width} height={height} pose={pose} radius={maxReach + 2} shadows={false} overlay={overlay}>
      {views.map((v) => (showOrbits && v.b.showOrbit !== false && v.parentPos ? (
        <OrbitLine key={`o${v.i}`} b={v.b} parentPos={v.parentPos} tube={tube * (v.emph > 0 ? 1 + 1.5 * v.emph : 1)} color={v.emph > 0 ? s.accents[(v.b.color ?? v.i) % s.accents.length].solid : s.line} opacity={0.85 * v.scale} />
      ) : null))}
      {views.map((v) => <Orb key={v.i} v={v} s={s} />)}
    </ThreeStage>
  );
};
