import React, {useEffect, useRef} from 'react';
import * as THREE from 'three';
import type {PanelRenderProps} from '../../../types.ts';
import {useSurface, type Surface} from '../../../theme.tsx';
import {cameraFor, type CameraSpec} from '../lib/camera.ts';
import {mixHex} from '../lib/color.ts';
import {StackedFraction, fontFor} from '../lib/dom.tsx';
import {FOV, ThreeStage, edgesOf, geometryFromSoup} from '../lib/stage.tsx';
import {STACKS} from '../../../fonts.ts';
import {buildPart, type Whole} from './geometry.ts';
import {equationItems, planFractions, sceneBox, scenePoints, solveFrame, type Piece, type Plan, type Progress, type Role} from './fraction-plan.ts';
import type {FractionSolidsParams} from './fraction-solids.meta.ts';

type Geo = {geo: THREE.BufferGeometry; edges: THREE.EdgesGeometry};

/** Geometries of the parts, built on first use and all disposed together when the plan changes or the panel unmounts. */
function useGeoCache(plan: Plan) {
  const ref = useRef<{plan: Plan; map: Map<string, Geo>} | null>(null);
  if (!ref.current || ref.current.plan !== plan) ref.current = {plan, map: new Map()};
  const cache = ref.current;
  useEffect(() => () => { cache.map.forEach((g) => { g.geo.dispose(); g.edges.dispose(); }); cache.map.clear(); }, [cache]);
  return (whole: Whole, n: number, i: number): Geo => {
    const key = `${whole}:${n}:${i}`;
    let g = cache.map.get(key);
    if (!g) {
      const m = buildPart(whole, n, i);
      const geo = geometryFromSoup(m.positions, m.normals);
      g = {geo, edges: edgesOf(geo)};
      cache.map.set(key, g);
    }
    return g;
  };
}

const roleColor = (s: Surface, r: Role): string => (r === 'shaded0' ? s.accents[0].solid : r === 'shaded1' ? s.accents[1].solid : r === 'ghost' ? mixHex(s.accents[2].soft, s.bg, 0.45) : s.accents[2].soft);

const PieceMesh: React.FC<{piece: Piece; geo: Geo; s: Surface}> = ({piece, geo, s}) => {
  if (piece.opacity <= 0.003) return null;
  const color = mixHex(roleColor(s, piece.roleA), roleColor(s, piece.roleB), piece.mix);
  const fade = piece.opacity < 0.999;
  return (
    <group position={piece.pos} rotation={[0, piece.rotY, 0]}>
      <mesh geometry={geo.geo} castShadow={!fade} receiveShadow>
        <meshStandardMaterial color={color} roughness={0.9} metalness={0} transparent={fade} opacity={piece.opacity} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </mesh>
      <lineSegments geometry={geo.edges}>
        <lineBasicMaterial color={s.ink} transparent opacity={0.8 * piece.opacity} />
      </lineSegments>
    </group>
  );
};

export const FractionSolids: React.FC<PanelRenderProps<FractionSolidsParams>> = ({params, time, width, height}) => {
  const s = useSurface();
  const plan = React.useMemo(() => planFractions(params), [params]);
  const geoOf = useGeoCache(plan);
  const d = plan.defaults;
  const ph: Progress = {
    enter: time.progress(undefined, d.enter.ms, {fallbackMs: d.enter.at, easing: 'out'}),
    split: time.progress(params.splitAt as never, d.split.ms, {fallbackMs: d.split.at, easing: 'inOut'}),
    shade: time.progress(params.shadeAt as never, d.shade.ms, {fallbackMs: d.shade.at, easing: 'inOut'}),
    reslice: plan.reslices ? time.progress(params.resliceAt as never, d.reslice.ms, {fallbackMs: d.reslice.at, easing: 'inOut'}) : 0,
    move: plan.moves ? time.progress(params.moveAt as never, d.move.ms, {fallbackMs: d.move.at, easing: 'inOut'}) : 0,
    join: plan.join ? time.progress(params.joinAt as never, d.join.ms, {fallbackMs: d.join.at, easing: 'inOut'}) : 0,
  };
  const pieces = solveFrame(plan, ph);
  const items = params.equation === false ? [] : equationItems(plan, ph);

  // layout of the written fractions (reserve room at the bottom for them)
  const fe = fontFor(height, 0.07);
  const eqW = items.reduce((a, it) => a + (it.kind === 'frac' ? fe * 1.1 + 18 : fe * 0.8 + 18), 0);
  const lines = Math.max(1, Math.ceil(eqW / Math.max(120, width - 40)));
  const rowH = items.length ? Math.round(lines * fe * 2.35) + 8 : 0;
  const box = sceneBox(plan);
  const cam = params.camera;
  const spec: CameraSpec = {preset: (cam?.preset as CameraSpec['preset']) ?? 'iso', to: cam?.to as CameraSpec['to'], sweepDeg: cam?.sweepDeg};
  const camProgress = time.progress(undefined, plan.total, {easing: 'linear'});
  const blend = cam?.to ? time.progress(cam.at as never, cam.ms ?? 1600, {easing: 'inOut', fallbackMs: plan.total * 0.6}) : 0;
  const pose = cameraFor(spec, camProgress, blend, scenePoints(plan), FOV, width, height, {left: 16, right: 16, top: 16, bottom: rowH + 16});
  const radius = Math.max(box.max[0] - box.min[0], box.max[1], 2) / 2;

  const overlay = items.length ? (
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 10, height: rowH, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '0 18px', fontFamily: STACKS.ui}}>
      {items.map((it, i) => it.kind === 'frac'
        ? <StackedFraction key={i} n={it.n} d={it.d} size={fe} opacity={it.show} color={it.strong ? s.accents[0].solid : s.ink} />
        : <span key={i} style={{fontSize: fe, fontWeight: 700, color: s.ink, opacity: it.show}}>{it.text}</span>)}
    </div>
  ) : null;

  return (
    <ThreeStage width={width} height={height} pose={pose} radius={radius} overlay={overlay}>
      {pieces.map((pc) => <PieceMesh key={pc.id} piece={pc} geo={geoOf(pc.whole, pc.n, pc.i)} s={s} />)}
    </ThreeStage>
  );
};
