// Renders one solved frame of a v2 scene: environment + lighting, objects, simulations, charts, the guide. Everything is derived from (spec, t).
import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Obj, SceneSpec2, V3} from './types.ts';
import {COLORS} from './types.ts';
import {Arrow, CameraRig, Limb, Part, Sky, BlobShadow, QualityCtx, mixHex} from './common.tsx';
import {mulberry32} from './anim.ts';
import {PropMesh, ShapeMesh, Ball, useSeg} from './props3d.tsx';
import {simAt} from './sims.ts';
import {radiusOf} from './validate2.ts';
import {collectLabels, solveCamera, solveGuide, solveObjects, type ObjState, type Solved} from './solve.ts';
import {GuideV2} from './GuideV2.tsx';

type EnvDef = {top: string; horizon: string; ground: string; grid?: string; stars?: boolean; hills?: boolean; hemiSky: string; hemiGround: string; hemiI: number; key: string; keyI: number; rim: string; rimI: number; fog: string};
export const ENV_DEF: Record<string, EnvDef> = {
  daylight: {top: '#4F9BE6', horizon: '#CFE8F7', ground: '#79C267', hills: true, hemiSky: '#CFE8FF', hemiGround: '#6E9A55', hemiI: 1.1, key: '#FFF1D2', keyI: 2.3, rim: '#FFE3A8', rimI: 0.8, fog: '#CFE8F7'},
  studio: {top: '#EFE6D3', horizon: '#F6F1E7', ground: '#E8DCC3', hemiSky: '#FFF8EA', hemiGround: '#CDBF9F', hemiI: 1.4, key: '#FFFFFF', keyI: 1.8, rim: '#BFD7FF', rimI: 0.7, fog: '#F6F1E7'},
  lab: {top: '#1A2058', horizon: '#2B3A8C', ground: '#242E6B', grid: '#5568D8', hemiSky: '#9FB0FF', hemiGround: '#242E6B', hemiI: 1.2, key: '#FFFFFF', keyI: 1.9, rim: '#6FB7FF', rimI: 1.0, fog: '#2B3A8C'},
  blueprint: {top: '#0A1442', horizon: '#14256B', ground: '#0F1F5C', grid: '#3E5BC9', hemiSky: '#8FA8FF', hemiGround: '#0F1F5C', hemiI: 1.3, key: '#EAF0FF', keyI: 1.7, rim: '#6FB7FF', rimI: 0.9, fog: '#14256B'},
  night: {top: '#03040F', horizon: '#161C4E', ground: '#0B0E2C', stars: true, hemiSky: '#6F7FD8', hemiGround: '#0B0E2C', hemiI: 0.9, key: '#CFD8FF', keyI: 1.8, rim: '#F2A33A', rimI: 1.1, fog: '#161C4E'},
};

const Stars: React.FC<{n: number}> = ({n}) => {
  const arr = useMemo(() => {
    const r = mulberry32(7), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const th = r() * Math.PI * 2, ph = Math.acos(r() * 0.95 + 0.04); a.set([Math.sin(ph) * Math.cos(th) * 600, Math.cos(ph) * 600, Math.sin(ph) * Math.sin(th) * 600], i * 3); }
    return a;
  }, [n]);
  return <points><bufferGeometry><bufferAttribute attach="attributes-position" args={[arr, 3]} /></bufferGeometry><pointsMaterial color="#FFFFFF" size={2.4} sizeAttenuation={false} fog={false} /></points>;
};

const GridFloor: React.FC<{color: string}> = ({color}) => {
  const arr = useMemo(() => {
    const p: number[] = [];
    for (let i = -40; i <= 40; i += 2) p.push(i, 0.01, -40, i, 0.01, 40, -40, 0.01, i, 40, 0.01, i);
    return new Float32Array(p);
  }, []);
  return <lineSegments><bufferGeometry><bufferAttribute attach="attributes-position" args={[arr, 3]} /></bufferGeometry><lineBasicMaterial color={color} transparent opacity={0.45} /></lineSegments>;
};

const Environment: React.FC<{env: string; center: V3}> = ({env, center}) => {
  const e = ENV_DEF[env] ?? ENV_DEF.studio;
  const q = React.useContext(QualityCtx);
  return (
    <>
      <color attach="background" args={[e.horizon]} />
      {/* The ground is fully hazed into the horizon colour long before its edge (at 400), and the sky below the horizon is that same colour:
          no visible ground edge from any camera. */}
      <fog attach="fog" args={[e.fog, 45, 160]} />
      <Sky top={e.top} horizon={e.horizon} bottom={e.fog} />
      <hemisphereLight args={[e.hemiSky, e.hemiGround, e.hemiI]} />
      <directionalLight color={e.key} intensity={e.keyI} position={[center[0] + 9, 16, center[2] + 10]} />
      <directionalLight color={e.rim} intensity={e.rimI} position={[center[0] - 10, 8, center[2] - 12]} />
      {/* unlit: the ground shows the setting's own colour (lighting made it grey); contact shadows give the objects their footing */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}><circleGeometry args={[400, 64]} /><meshBasicMaterial color={e.ground} toneMapped={false} /></mesh>
      {e.grid ? <GridFloor color={e.grid} /> : null}
      {e.stars ? <Stars n={q.seg < 0.8 ? 260 : 520} /> : null}
      {e.hills ? [[-60, -90, 30, 14], [10, -110, 40, 18], [70, -95, 28, 12]].map((h, i) => (
        <mesh key={i} position={[h[0], 0, h[1]]} scale={[h[2], h[3], 14]}><sphereGeometry args={[1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshToonMaterial color={mixHex(e.ground, '#2E6A7A', 0.35 + i * 0.1)} /></mesh>
      )) : null}
    </>
  );
};

// ---------------- charts --------------------------------------------------------------------------------------------------------------------------
const ChartMesh: React.FC<{o: Obj; st: ObjState}> = ({o, st}) => {
  const s = (o.size ?? 1) * st.scale, W = 4.4 * s, H = 2.4 * s;
  const series = o.series ?? [];
  const cols = (o.seriesColors ?? ['amber', 'sky', 'pink', 'green']).map((c) => COLORS[c]);
  const p = st.drawP;
  const pt = (v: number[], i: number): V3 => [-W / 2 + (i / (v.length - 1)) * W, (v[i] / 100) * H, 0];
  return (
    <group position={st.pos}>
      <mesh position={[0, -0.02, -0.02]}><planeGeometry args={[W + 0.5, H + 0.5]} /><meshBasicMaterial color="#101433" transparent opacity={0.55 * st.opacity} depthWrite={false} /></mesh>
      <mesh position={[0, 0, 0]}><boxGeometry args={[W, 0.03, 0.03]} /><meshBasicMaterial color={COLORS.grey} transparent opacity={st.opacity} /></mesh>
      <mesh position={[-W / 2, H / 2, 0]}><boxGeometry args={[0.03, H, 0.03]} /><meshBasicMaterial color={COLORS.grey} transparent opacity={st.opacity} /></mesh>
      {o.chart === 'bars' ? series[0]?.map((v, i, a) => {
        const bw = (W / a.length) * 0.62, h = Math.max(0.02, (v / 100) * H * Math.min(1, Math.max(0, p * a.length - i * 0.6)));
        return <Part key={i} geo={<boxGeometry args={[bw, h, 0.25]} />} color={cols[i % cols.length]} pos={[-W / 2 + (i + 0.5) * (W / a.length), h / 2, 0]} outline={0.03} opacity={st.opacity} />;
      }) : null}
      {o.chart === 'curve' ? series.map((v, k) => {
        const n = Math.max(1, Math.floor(p * (v.length - 1)));
        return Array.from({length: n}).map((_, i) => {
          const a = pt(v, i), b = pt(v, i + 1);
          return <Limb key={`${k}.${i}`} a={a} b={b} r={0.045 * s} color={cols[k % cols.length]} outline={0} />;
        });
      }) : null}
      {o.chart === 'band' && series.length >= 2 ? <BandMesh lo={series[0]} hi={series[1]} W={W} H={H} p={p} color={cols[0]} opacity={st.opacity} /> : null}
    </group>
  );
};

const BandMesh: React.FC<{lo: number[]; hi: number[]; W: number; H: number; p: number; color: string; opacity: number}> = ({lo, hi, W, H, p, color, opacity}) => {
  const n = Math.max(2, Math.floor(p * (lo.length - 1)) + 1);
  const pos = new Float32Array(n * 6), idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + (i / (lo.length - 1)) * W;
    pos.set([x, (lo[i] / 100) * H, 0, x, (Math.max(hi[i], lo[i]) / 100) * H, 0], i * 6);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  return <mesh><bufferGeometry><bufferAttribute attach="attributes-position" args={[pos, 3]} /><bufferAttribute attach="index" args={[new Uint16Array(idx), 1]} /></bufferGeometry><meshBasicMaterial color={color} transparent opacity={0.45 * opacity} side={THREE.DoubleSide} depthWrite={false} /></mesh>;
};

// ---------------- simulations ---------------------------------------------------------------------------------------------------------------------
const Dots: React.FC<{pts: V3[]; color: string; size: number; opacity?: number}> = ({pts, color, size, opacity = 0.9}) => {
  if (pts.length < 1) return null;
  const arr = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => arr.set(p, i * 3));
  return <points><bufferGeometry><bufferAttribute attach="attributes-position" args={[arr, 3]} /></bufferGeometry><pointsMaterial color={color} size={size} sizeAttenuation transparent opacity={opacity} depthWrite={false} /></points>;
};

const SimView: React.FC<{o: Obj; st: ObjState; t: number; camDist: number}> = ({o, st, t, camDist}) => {
  const out = simAt({...o, pos: st.pos}, st.simT);
  const body = o.body ?? (o.sim === 'ensemble' ? undefined : 'cricket_ball');
  const kind = o.sim;
  return (
    <group>
      {out.rings.map((r, i) => <mesh key={`r${i}`} position={r.center} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r.radius, 0.025, 6, 64]} /><meshBasicMaterial color={r.color} transparent opacity={0.6 * st.opacity} /></mesh>)}
      {out.lines.map((l, i) => <Limb key={`l${i}`} a={l.a} b={l.b} r={0.02} color={l.color} outline={0} />)}
      {out.marks.map((m, i) => <mesh key={`m${i}`} position={m}><boxGeometry args={[0.5, 0.03, 0.03]} /><meshBasicMaterial color={COLORS.sky} /></mesh>)}
      {out.trails.map((tr, i) => <Dots key={`t${i}`} pts={tr.pts} color={tr.color} size={kind === 'ensemble' ? 0.07 : 0.1} opacity={0.85 * st.opacity} />)}
      {out.bodies.map((b, i) => (
        <group key={`b${i}`} position={[b.pos[0], b.pos[1] - (kind === 'projectile' || kind === 'fall' ? 0.3 : 0), b.pos[2]]} scale={(kind === 'ensemble' ? 0.25 : 0.9) * Math.min(3.2, Math.max(1, camDist * 0.055))}>
          {kind === 'ensemble' ? <Part geo={<sphereGeometry args={[0.5, 10, 8]} />} color={b.color} pos={[0, 0, 0]} outline={0.05} cast={false} />
            : body ? <PropMesh prop={body} variant={b.ghost ? 'plain' : undefined} color={b.ghost ? b.color : undefined} t={st.simT} /> : <Ball kind="plain" color={b.color} t={st.simT} variant="plain" />}
        </group>
      ))}
      {kind === 'projectile' ? out.bodies.slice(0, 1).map((b, i) => <BlobShadow key={i} x={b.pos[0]} z={b.pos[2]} height={b.pos[1]} radius={0.3} />) : null}
    </group>
  );
};

// ---------------- one object --------------------------------------------------------------------------------------------------------------------
const FLOATING = new Set(['cloud', 'sun', 'plane', 'planet', 'atom']);
const ObjView: React.FC<{o: Obj; st: ObjState; t: number; camDist: number}> = ({o, st, t, camDist}) => {
  if (st.opacity <= 0.01) return null;
  if (o.type === 'arrow') return <Arrow from={o.from!} to={o.to!} color={COLORS[(o.color ?? 'amber') as keyof typeof COLORS]} thick={0.07} opacity={st.opacity} />;
  if (o.type === 'chart') return <ChartMesh o={o} st={st} />;
  if (o.type === 'sim') return <SimView o={o} st={st} t={t} camDist={camDist} />;
  const size = (o.size ?? 1) * st.scale;
  const pos: V3 = [st.pos[0] + st.shake, st.pos[1] + st.hop, st.pos[2]];
  return (
    <group position={pos} scale={size} rotation={[0, st.spin, 0]}>
      {o.type === 'prop'
        ? <PropMesh prop={o.prop!} variant={o.variant} color={o.color ? st.color : undefined} t={t} />
        : <ShapeMesh shape={o.shape!} color={st.color} opacity={st.opacity} />}
      {st.glow > 0.02 ? <mesh position={[0, 0.6, 0]} scale={radiusOf(o) / (o.size ?? 1) * 1.15 * (1 + st.glow * 0.2)}><sphereGeometry args={[1, 18, 12]} /><meshBasicMaterial color={COLORS.gold} transparent opacity={0.28 * st.glow} depthWrite={false} /></mesh> : null}
      {/* contact shadow sized to the object's real footprint; things that float or fill the sky have none */}
      {st.pos[1] < 0.4 && !(o.type === 'prop' && FLOATING.has(o.prop ?? '')) ? <BlobShadow x={0} z={0} height={st.hop} radius={Math.min(2.6, radiusOf(o) / (o.size ?? 1))} /> : null}
    </group>
  );
};

export type StageProps = {spec: SceneSpec2; t: number; starts: number[]; duration: number; amp: number; zcr: number; intent: string; layer?: 'all' | 'guide'};
export const Stage: React.FC<StageProps> = ({spec, t, starts, duration, amp, zcr, intent, layer = 'all'}) => {
  const solved: Solved = solveObjects(spec, t, starts);
  const cam = solveCamera(spec, t, starts, duration);
  const guide = solveGuide(spec, t, starts, duration, solved);
  if (layer === 'guide') {
    // Over a Blender picture: only the guide, lit like the environment it stands in, on a transparent canvas (same camera, so it lines up).
    const e = ENV_DEF[spec.env] ?? ENV_DEF.studio;
    return (
      <>
        <CameraRig pos={cam.pos} look={cam.look} fov={cam.fov} />
        <hemisphereLight args={[e.hemiSky, e.hemiGround, e.hemiI]} />
        <directionalLight color={e.key} intensity={e.keyI} position={[cam.center[0] + 9, 16, cam.center[2] + 10]} />
        {spec.guide.length ? <GuideV2 g={guide} t={t} amp={amp} zcr={zcr} intent={intent} camPos={cam.pos} lookAtPos={guide.lookAtPos} targetPos={guide.targetPos} /> : null}
      </>
    );
  }
  return (
    <>
      <CameraRig pos={cam.pos} look={cam.look} fov={cam.fov} />
      <Environment env={spec.env} center={cam.center} />
      {spec.objects.map((o) => <ObjView key={o.id} o={o} st={solved.objs.get(o.id)!} t={t} camDist={cam.dist} />)}
      {spec.guide.length ? <GuideV2 g={guide} t={t} amp={amp} zcr={zcr} intent={intent} camPos={cam.pos} lookAtPos={guide.lookAtPos} targetPos={guide.targetPos} /> : null}
    </>
  );
};

/** Projects on-scene labels to screen coordinates with a plain THREE camera that matches CameraRig exactly (hybrid 2D text over 3D). */
export function projectLabels(spec: SceneSpec2, t: number, starts: number[], duration: number, w: number, h: number) {
  const solved = solveObjects(spec, t, starts);
  const cam = solveCamera(spec, t, starts, duration);
  const pc = new THREE.PerspectiveCamera(cam.fov, w / h, 0.1, 1500);
  pc.position.set(...cam.pos); pc.up.set(0, 1, 0); pc.lookAt(...cam.look); pc.updateProjectionMatrix(); pc.updateMatrixWorld();
  const out = collectLabels(spec, solved).map((l) => {
    const v = new THREE.Vector3(...l.world).project(pc);
    return {...l, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z < 1 && Math.abs(v.x) < 1.6 && Math.abs(v.y) < 1.2};
  });
  // keep labels apart: nudge a label up until its box no longer touches an earlier one
  const placed: {x: number; y: number; w: number}[] = [];
  for (const l of out) { const bw = l.text.length * 17 + 50; l.x = Math.min(w - bw / 2 - 16, Math.max(bw / 2 + 16, l.x)); l.y = Math.min(h - 150, Math.max(60, l.y)); }
  for (const l of out.filter((q) => q.visible).sort((a, b) => b.y - a.y)) {
    const bw = l.text.length * 17 + 50;
    for (let k = 0; k < 6 && placed.some((p) => Math.abs(p.x - l.x) < (p.w + bw) / 2 && Math.abs(p.y - l.y) < 50); k++) l.y -= 52;
    placed.push({x: l.x, y: l.y, w: bw});
  }
  return out;
}
export {useSeg};
