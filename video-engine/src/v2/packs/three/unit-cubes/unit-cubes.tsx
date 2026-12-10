import React, {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import type {PanelRenderProps} from '../../../types.ts';
import {useSurface} from '../../../theme.tsx';
import {cameraFor, project, type CameraSpec} from '../lib/camera.ts';
import {Chip, fontFor, pick} from '../lib/dom.tsx';
import {placeLabels, textBox} from '../lib/labels.ts';
import {FOV, ThreeStage, useDisposable} from '../lib/stage.tsx';
import {cellCentre, cubeSlot, cubesPoints, planUnitCubes, type CubesPlan, type UnitCubesParams} from './unit-cubes-plan.ts';

// Counter words. Hindi and Gujarati wording is pending native review.
const WORDS = {
  layer: {en: 'Layer', hi: 'परत', gu: 'સ્તર'},
  cubes: {en: 'Cubes', hi: 'घन', gu: 'ઘન'},
  volume: {en: 'Volume', hi: 'आयतन', gu: 'ઘનફળ'},
};
const DROP = 2.2;

type Field = {plan: CubesPlan; progress: number[]; colors: string[]};

const CubeField: React.FC<Field & {ink: string}> = ({plan, progress, colors, ink}) => {
  const body = useRef<THREE.InstancedMesh>(null), hull = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    for (let i = 0; i < plan.count; i++) {
      const c = cellCentre(plan, cubeSlot(plan, i)), pr = progress[i];
      const s = Math.min(1, Math.max(0.0001, pr * 5));
      dummy.position.set(c[0], c[1] + (1 - pr) * DROP, c[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.95 * s); dummy.updateMatrix(); body.current!.setMatrixAt(i, dummy.matrix);
      dummy.scale.setScalar(1.0 * s); dummy.updateMatrix(); hull.current!.setMatrixAt(i, dummy.matrix);
      body.current!.setColorAt(i, col.set(colors[i]));
    }
    body.current!.instanceMatrix.needsUpdate = true; hull.current!.instanceMatrix.needsUpdate = true;
    if (body.current!.instanceColor) body.current!.instanceColor.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={body} args={[undefined, undefined, plan.count]} castShadow receiveShadow frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} /><meshStandardMaterial roughness={0.85} metalness={0} />
      </instancedMesh>
      {/* the slightly larger inverted copy draws a hairline of ink around every cube */}
      <instancedMesh ref={hull} args={[undefined, undefined, plan.count]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} /><meshBasicMaterial color={ink} side={THREE.BackSide} />
      </instancedMesh>
    </>
  );
};

const Container: React.FC<{plan: CubesPlan; ink: string}> = ({plan, ink}) => {
  const geo = useDisposable(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(plan.l, plan.h, plan.w)), [plan.l, plan.h, plan.w]);
  return <lineSegments geometry={geo} position={[0, plan.h / 2, 0]}><lineBasicMaterial color={ink} transparent opacity={0.55} /></lineSegments>;
};

export const UnitCubes: React.FC<PanelRenderProps<UnitCubesParams>> = ({params, time, width, height, lang}) => {
  const s = useSurface();
  const plan = useMemo(() => planUnitCubes(params), [params]);
  const single = params.colorBy === 'single';

  const progress: number[] = [];
  const colors: string[] = [];
  let landed = 0, started = -1;
  for (let i = 0; i < plan.count; i++) {
    const sl = cubeSlot(plan, i);
    const cue = params.layerAt?.[sl.layer];
    const pr = time.stagger((cue ?? params.buildAt) as never, sl.inLayer + (cue ? 0 : (sl.layer * plan.layerMs) / plan.gapMs), plan.gapMs, plan.dropMs, {easing: 'out', fallbackMs: 700});
    progress.push(pr);
    colors.push(single ? s.accents[0].solid : s.accents[sl.layer % s.accents.length].solid);
    if (pr >= 0.999) landed++;
    if (pr > 0) started = sl.layer;
  }
  const layerNow = Math.max(0, started + 1);

  const fs = fontFor(height, 0.052);
  const words = {layer: params.labels?.layer ?? pick(WORDS.layer, lang), cubes: params.labels?.cubes ?? pick(WORDS.cubes, lang), volume: params.labels?.volume ?? pick(WORDS.volume, lang)};
  const done = landed === plan.count;
  const showFormula = params.showFormula !== false && plan.full;
  const formula = `${plan.l} × ${plan.w} × ${plan.h} = ${plan.volume}${params.unit ? ' ' + params.unit : ''}`;
  const chips = [
    {key: 'l', text: `${words.layer} ${layerNow} / ${plan.layers}`, on: layerNow > 0},
    {key: 'c', text: `${words.cubes} ${landed}`, on: landed > 0},
    ...(showFormula ? [{key: 'v', text: `${words.volume} = ${formula}`, on: done}] : []),
  ];
  const widths = chips.map((c) => textBox(c.text, fs, 0.7).w + 8);
  const total = widths.reduce((a, b) => a + b + 12, 0);
  const lines = Math.max(1, Math.ceil(total / Math.max(100, width - 32)));
  const rowH = lines * Math.round(fs * 1.9) + 6;

  const cam = params.camera;
  const spec: CameraSpec = {preset: (cam?.preset as CameraSpec['preset']) ?? 'iso', to: cam?.to as CameraSpec['to'], sweepDeg: cam?.sweepDeg};
  const camProgress = time.progress(undefined, plan.total, {easing: 'linear'});
  const blend = cam?.to ? time.progress(cam.at as never, cam.ms ?? 1600, {easing: 'inOut', fallbackMs: plan.total * 0.6}) : 0;
  const pose = cameraFor(spec, camProgress, blend, cubesPoints(plan, DROP * 0.6), FOV, width, height, {left: 70, right: 70, top: 30, bottom: 30 + rowH});

  // dimension labels sit just outside three edges of the block
  const dimOn = Math.min(1, Math.max(0, progress[0] * 2));
  const dim = (p: [number, number, number], dx: number, dy: number, text: string, key: string) => {
    const q = project(pose, width, height, p);
    const box = textBox(text, fs, 0.5);
    return {id: key, x: q.x + dx, y: q.y + dy, w: box.w, h: box.h, text};
  };
  const hw = plan.l / 2, hd = plan.w / 2;
  const dims = placeLabels([
    dim([0, 0, hd], 0, fs * 1.1, String(plan.l), 'l'),
    dim([hw, 0, 0], fs * 1.1, fs * 0.5, String(plan.w), 'w'),
    dim([-hw, plan.h / 2, hd], -fs * 0.9, 0, String(plan.h), 'h'),
  ], {w: width, h: height - rowH});

  const overlay = (
    <>
      {dims.map((d) => <Chip key={d.id} x={d.x} y={d.y} size={fs} text={d.id === 'l' ? String(plan.l) : d.id === 'w' ? String(plan.w) : String(plan.h)} opacity={dimOn} border={s.line} />)}
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 10, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10}}>
        {chips.map((c, i) => (
          <div key={c.key} style={{position: 'relative', height: Math.round(fs * 1.7), width: widths[i]}}>
            <Chip x={widths[i] / 2} y={Math.round(fs * 0.85)} w={widths[i]} h={Math.round(fs * 1.7)} size={fs} text={c.text} fg={c.on ? s.ink : s.inkSoft} border={c.on ? s.accents[c.key === 'v' ? 0 : c.key === 'c' ? 1 : 2].solid : s.line} bg={s.bg} weight={700} opacity={c.key === 'v' ? (c.on ? 1 : 0) : 1} />
          </div>
        ))}
      </div>
    </>
  );

  return (
    <ThreeStage width={width} height={height} pose={pose} radius={Math.max(plan.l, plan.w, plan.h) * 0.9} overlay={overlay}>
      <CubeField plan={plan} progress={progress} colors={colors} ink={s.ink} />
      {params.showContainer ?? !plan.full ? <Container plan={plan} ink={s.ink} /> : null}
    </ThreeStage>
  );
};
