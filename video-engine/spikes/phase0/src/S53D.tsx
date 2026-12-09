import React, {useLayoutEffect, useMemo, useRef} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
// reused (not edited) from the engine's cinematic3d: the pure-function-of-props camera rig
import {CameraRig} from '../../../src/cinematic3d/common';
import {BoardSurface} from './Board';
import {Expr, MATH_DARK, op} from './Math';
import {easeBack, easeInOut, easeOut, prog} from './tokens';

type V3 = [number, number, number];

// ---------------------------------------------------------------- pizza
export const N = 8; const CHOSEN = [0, 1, 2];
export const TH = (Math.PI * 2) / N;

function sectorShape(r0: number, r1: number, a0: number, a1: number) {
  const s = new THREE.Shape();
  if (r0 <= 0) { s.moveTo(0, 0); s.absarc(0, 0, r1, a0, a1, false); s.lineTo(0, 0); } else { s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, 0, r0, a1, a0, true); s.closePath(); }
  return s;
}
const ext = (shape: THREE.Shape, depth: number, bevel: number) => new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 28});

const SliceGeo = (() => {
  const cache = new Map<number, {dough: THREE.BufferGeometry; cheese: THREE.BufferGeometry; crust: THREE.BufferGeometry}>();
  return (i: number) => {
    let g = cache.get(i);
    if (!g) {
      const a0 = i * TH + 0.012, a1 = (i + 1) * TH - 0.012;
      g = {dough: ext(sectorShape(0, 1.0, a0, a1), 0.09, 0.012), cheese: ext(sectorShape(0, 0.84, a0 + 0.02, a1 - 0.02), 0.04, 0.02), crust: ext(sectorShape(0.84, 1.0, a0, a1), 0.12, 0.03)};
      cache.set(i, g);
    }
    return g;
  };
})();

const PEP = [[0.42, 0.34], [0.68, 0.64]]; // radius fraction, angle fraction inside the slice
const pepGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.03, 28);

export const Slice: React.FC<{i: number; lift: number; out: number; dim: number; tilt: number; tint?: string; tintAmt?: number; side?: number}> = ({i, lift, out, dim, tilt, tint = '#ffffff', tintAmt = 0, side = 0}) => {
  const g = SliceGeo(i);
  const mid = (i + 0.5) * TH;
  const dx = Math.cos(mid) * out, dz = -Math.sin(mid) * out; // shape plane (x,y) -> world (x,-z) after the X rotation
  const base = (hex: string) => new THREE.Color(hex).lerp(new THREE.Color('#2A2F2C'), 1 - dim);
  const shade = (hex: string) => base(hex); // cheese and pepperoni keep their own colour; only the dough and crust take the tint
  const shadeT = (hex: string) => base(hex).lerp(new THREE.Color(tint), tintAmt);
  return (
    <group position={[dx + side, lift, dz]} rotation={[0, 0, 0]}>
      <group rotation={[-Math.PI / 2 + tilt * Math.cos(mid), 0, 0]}>
        <mesh geometry={g.dough} castShadow receiveShadow><meshStandardMaterial color={shadeT('#EBC27E')} roughness={0.78} /></mesh>
        <mesh geometry={g.cheese} position={[0, 0, 0.09]} castShadow receiveShadow><meshPhysicalMaterial color={shade('#F9C94A')} roughness={0.42} clearcoat={0.35} clearcoatRoughness={0.4} /></mesh>
        <mesh geometry={g.crust} castShadow receiveShadow><meshStandardMaterial color={shadeT('#DC9A44')} roughness={0.82} /></mesh>
        {PEP.map(([rf, af], k) => {
          const a = (i + af + (k ? 0.1 : -0.05)) * TH, r = 0.84 * rf;
          return <mesh key={k} geometry={pepGeo} rotation={[Math.PI / 2, 0, 0]} position={[Math.cos(a) * r, Math.sin(a) * r, 0.145]} castShadow><meshStandardMaterial color={shade('#B03A2E')} roughness={0.55} /></mesh>;
        })}
      </group>
    </group>
  );
};

export const Plate: React.FC<{scale: number}> = ({scale}) => (
  <group scale={scale} position={[0, -0.04, 0]}>
    <mesh receiveShadow castShadow position={[0, 0.0, 0]}><cylinderGeometry args={[1.42, 1.3, 0.07, 72]} /><meshStandardMaterial color="#FFFFFF" roughness={0.25} /></mesh>
    <mesh receiveShadow position={[0, 0.036, 0]}><cylinderGeometry args={[1.12, 1.12, 0.01, 72]} /><meshStandardMaterial color="#E7E4DA" roughness={0.35} /></mesh>
  </group>
);

export const Lights: React.FC = () => (
  <>
    <hemisphereLight args={['#DDEBFF', '#26372F', 0.85]} />
    <directionalLight position={[3.5, 6, 4]} intensity={2.4} color="#FFF1DC" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-3} shadow-camera-right={3} shadow-camera-top={3} shadow-camera-bottom={-3} shadow-camera-near={1} shadow-camera-far={16} shadow-radius={7} shadow-blurSamples={16} shadow-bias={-0.0006} />
    <directionalLight position={[-4, 3, -3]} intensity={0.9} color="#9CC7FF" />
  </>
);

/** Soft receiving floor: transparent except for the shadow, so the 3D region sits on whatever is behind the canvas. */
export const ShadowFloor: React.FC = () => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, 0]} receiveShadow><planeGeometry args={[14, 14]} /><shadowMaterial opacity={0.38} /></mesh>
);

export const PizzaScene: React.FC<{frame: number}> = ({frame}) => {
  const drop = easeOut(prog(frame, 0, 26));
  const cut = easeInOut(prog(frame, 34, 24));
  const pull = easeInOut(prog(frame, 74, 30));
  const settle = easeInOut(prog(frame, 74, 30));
  const push = easeInOut(prog(frame, 110, 50));
  const az = 0.3 - 0.3 * push, R = 5.5 - 1.0 * push, el = 0.78 - 0.12 * push;
  const camPos: V3 = [Math.sin(az) * R * Math.cos(el), R * Math.sin(el), Math.cos(az) * R * Math.cos(el)];
  return (
    <>
      <CameraRig pos={camPos} look={[0, 0.1 + 0.1 * pull, 0.1 + 0.35 * pull]} fov={34} />
      <Lights />
      <ShadowFloor />
      <Plate scale={0.5 + 0.5 * drop} />
      <group rotation={[0, Math.PI + TH / 2 + Math.sin(frame / 45) * 0.06, 0]} position={[0, 0.05 + (1 - drop) * 1.4, 0]} scale={0.6 + 0.4 * drop}>
        {Array.from({length: N}, (_, i) => {
          const chosen = CHOSEN.includes(i);
          return <Slice key={i} i={i} out={0.045 * cut + (chosen ? 0.55 * pull : 0)} lift={chosen ? 0.34 * pull * (1 + 0.15 * Math.sin(Math.PI * pull)) : 0} dim={chosen ? 1 : 1 - 0.22 * settle} tilt={0} />;
        })}
      </group>
    </>
  );
};

// ---------------------------------------------------------------- base-ten blocks
const cubeGeo = new RoundedBoxGeometry(0.24, 0.24, 0.24, 3, 0.035);
const Cube: React.FC<{p: V3; color: string; delay?: number; frame: number; from?: number}> = ({p, color, frame, from = 0}) => {
  const t = easeBack(prog(frame, from, 16));
  if (t <= 0) return null;
  return <mesh geometry={cubeGeo} position={[p[0], p[1] + (1 - Math.min(1, t)) * 2.2, p[2]]} scale={Math.min(1, t * 1.2)} castShadow receiveShadow><meshStandardMaterial color={color} roughness={0.38} /></mesh>;
};

const Flat: React.FC<{pos: V3; t: number}> = ({pos, t}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    let k = 0;
    for (let x = 0; x < 10; x++) for (let z = 0; z < 10; z++) { m.setPosition((x - 4.5) * 0.248, 0, (z - 4.5) * 0.248); ref.current!.setMatrixAt(k++, m); }
    ref.current!.instanceMatrix.needsUpdate = true;
  }, []);
  const s = Math.max(0.001, easeBack(t));
  return <group position={[pos[0], pos[1] + (1 - Math.min(1, t)) * 1.5, pos[2]]} scale={s}><instancedMesh ref={ref} args={[cubeGeo, undefined, 100]} castShadow receiveShadow><meshStandardMaterial color="#8CCBFF" roughness={0.4} /></instancedMesh></group>;
};

export const BlocksScene: React.FC<{frame: number}> = ({frame}) => {
  const merge = easeInOut(prog(frame, 70, 34));
  const slide = easeInOut(prog(frame, 112, 30));
  const push = easeInOut(prog(frame, 20, 140));
  const camPos: V3 = [Math.sin(-0.35 + 0.5 * push) * 6.4, 4.4 - 0.5 * push, Math.cos(-0.35 + 0.5 * push) * 6.4];
  const gap = 0.07 * (1 - merge);
  const step = 0.24 + gap;
  const cubes: React.ReactNode[] = [];
  for (let i = 0; i < 12; i++) {
    const inRod = i < 10;
    const x = inRod ? (i - 4.5) * step - 1.1 * slide + 0.0 : 1.35 + (i - 10) * 0.31;
    const color = inRod ? new THREE.Color('#6FE3B5').lerp(new THREE.Color('#FFD45E'), merge).getStyle() : '#6FE3B5';
    cubes.push(<Cube key={i} p={[x, 0.12, inRod ? 0 : 0]} color={color} frame={frame} from={6 + i * 4} />);
  }
  return (
    <>
      <CameraRig pos={camPos} look={[0, 0.0, -0.9]} fov={34} />
      <Lights />
      <ShadowFloor />
      <group rotation={[0, 0, 0]}>{cubes}</group>
      <Flat pos={[0, -0.02, -2.2]} t={prog(frame, 120, 20)} />
    </>
  );
};

// ---------------------------------------------------------------- compositions: a 900x700 region, not full screen
const Region: React.FC<{x: number; y: number; w: number; h: number; children: React.ReactNode}> = ({x, y, w, h, children}) => (
  <div style={{position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: 24, overflow: 'hidden', }}>{children}</div>
);

export const S5Pizza: React.FC = () => {
  const frame = useCurrentFrame();
  const eq = easeOut(prog(frame, 80, 16));
  return (
    <BoardSurface surface="green">
      <Region x={110} y={190} w={900} h={700}>
        <ThreeCanvas width={900} height={700} shadows="variance" gl={{antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05}} camera={{fov: 34, position: [3, 3.3, 5]}}>
          <PizzaScene frame={frame} />
        </ThreeCanvas>
      </Region>
      <div style={{position: 'absolute', left: 1120, top: 330, width: 700, opacity: eq, transform: `translateY(${(1 - eq) * 12}px)`}}>
        <Expr toks={[{t: 'frac', n: [{t: 'int', v: '3'}], d: [{t: 'int', v: '8'}]}, op('='), {t: 'int', v: '0.375'}]} size={120} th={MATH_DARK} />
        <div style={{marginTop: 28, fontFamily: 'Inter, sans-serif', fontSize: 34, color: '#B7CEC6', lineHeight: 1.35}}>The pizza is cut into 8 equal slices. We take 3 of them.</div>
      </div>
    </BoardSurface>
  );
};

export const S5Blocks: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <BoardSurface surface="green">
      <Region x={110} y={190} w={900} h={700}>
        <ThreeCanvas width={900} height={700} shadows="variance" gl={{antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05}} camera={{fov: 34, position: [3, 3.3, 5]}}>
          <BlocksScene frame={frame} />
        </ThreeCanvas>
      </Region>
      <div style={{position: 'absolute', left: 1120, top: 330, width: 700, fontFamily: 'Inter, sans-serif', fontSize: 34, color: '#B7CEC6', lineHeight: 1.35, opacity: easeOut(prog(frame, 80, 16))}}>
        <div style={{fontSize: 96, color: '#F4F1E8', fontWeight: 600, fontVariantNumeric: 'tabular-nums', marginBottom: 20}}>1 ten + 2 ones</div>
        Ten unit cubes make one rod. 12 = 10 + 2.
      </div>
    </BoardSurface>
  );
};
export const _s53dUnused = {AbsoluteFill, useMemo};
