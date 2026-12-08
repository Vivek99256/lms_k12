import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {V3} from '../spec/types';
import {mulberry32} from '../lib/anim';
import {INK, PAL, Part, addV, mixHex} from './common';

/** Cricket ball with a raised seam. `detail` 1 = real ball (seam, stitches, scuffs); 0 = the plain sphere of the model. */
export const Ball: React.FC<{pos: V3; radius: number; spin: number; detail: number; visScale?: number; color?: string; glow?: number}> = ({pos, radius, spin, detail, visScale = 1, color, glow = 0}) => {
  const r = radius * visScale;
  const body = color ?? mixHex('#E8EAF6', PAL.ballRed, detail);
  return (
    <group position={pos} scale={visScale}>
      <group rotation={[0.35, 0.2, spin]}>
        <Part geo={<sphereGeometry args={[radius, 32, 24]} />} color={body} outline={0.045}>
          {detail > 0.02 ? (
            <group scale={detail}>
              <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[radius * 1.005, radius * 0.045, 8, 48]} /><meshBasicMaterial color="#F6F1E7" /></mesh>
              {[-0.16, 0.16].map((o) => (
                <mesh key={o} position={[0, 0, radius * o]} rotation={[0, 0, 0]}>
                  <torusGeometry args={[radius * Math.sqrt(1 - o * o) * 1.004, radius * 0.022, 6, 48]} />
                  <meshBasicMaterial color="#F6F1E7" />
                </mesh>
              ))}
              <mesh position={[radius * 0.62, radius * 0.55, radius * 0.2]}><sphereGeometry args={[radius * 0.1, 8, 6]} /><meshBasicMaterial color="#7C1D18" /></mesh>
              <mesh position={[-radius * 0.5, -radius * 0.6, radius * 0.3]}><sphereGeometry args={[radius * 0.14, 8, 6]} /><meshBasicMaterial color="#7C1D18" /></mesh>
            </group>
          ) : null}
        </Part>
      </group>
      {glow > 0.02 ? (
        <mesh scale={1 + glow * 0.9}>
          <sphereGeometry args={[r / visScale, 20, 14]} />
          <meshBasicMaterial color={PAL.amber} transparent opacity={0.35 * glow} depthWrite={false} />
        </mesh>
      ) : null}
    </group>
  );
};

/** Air flowing past a ball: slim streaks bending round it. Deterministic (phase comes from the frame). */
export const AirStreams: React.FC<{center: V3; radius: number; t: number; opacity: number; dir?: 1 | -1; count?: number; spread?: number}> = ({center, radius, t, opacity, dir = 1, count = 26, spread = 2.6}) => {
  const lanes = useMemo(() => {
    const rnd = mulberry32(7);
    return Array.from({length: count}, () => ({ang: rnd() * Math.PI * 2, rho: radius * (0.9 + rnd() * spread), phase: rnd(), speed: 0.55 + rnd() * 0.5}));
  }, [count, radius, spread]);
  if (opacity <= 0.01) return null;
  const L = radius * 14;
  return (
    <group>
      {lanes.map((l, i) => {
        const x = ((((l.phase + t * 0.22 * l.speed) % 1) + 1) % 1) * L - L / 2;
        const bulge = Math.sqrt(l.rho * l.rho + radius * radius * 0.9 * Math.exp(-(x * x) / (2 * radius * radius)));
        const fade = Math.max(0, 1 - Math.abs(x) / (L / 2)) * opacity;
        const p: V3 = [center[0] + dir * x, center[1] + Math.sin(l.ang) * bulge, center[2] + Math.cos(l.ang) * bulge];
        return (
          <mesh key={i} position={p} scale={[radius * 0.55, radius * 0.045, radius * 0.045]}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshBasicMaterial color="#9FD8FF" transparent opacity={fade * 0.85} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};

/** A curved arrow around the z axis: the ball's spin. */
export const SpinArc: React.FC<{center: V3; radius: number; t: number; opacity: number}> = ({center, radius, t, opacity}) => {
  if (opacity <= 0.01) return null;
  const a = t * 3;
  return (
    <group position={center} rotation={[0, 0, a]}>
      <mesh><torusGeometry args={[radius * 1.55, radius * 0.07, 8, 40, Math.PI * 1.35]} /><meshBasicMaterial color={PAL.amber} transparent opacity={opacity} depthWrite={false} /></mesh>
      <mesh position={[radius * 1.55 * Math.cos(Math.PI * 1.35), radius * 1.55 * Math.sin(Math.PI * 1.35), 0]} rotation={[0, 0, Math.PI * 1.35 + Math.PI]}>
        <coneGeometry args={[radius * 0.22, radius * 0.5, 12]} />
        <meshBasicMaterial color={PAL.amber} transparent opacity={opacity} depthWrite={false} />
      </mesh>
    </group>
  );
};

let grassTex: THREE.CanvasTexture | null = null;
function grass() {
  if (!grassTex) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 512;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#43A24F' : '#3A9347'; g.fillRect(0, i * 64, 64, 64); }
    grassTex = new THREE.CanvasTexture(c);
    grassTex.colorSpace = THREE.SRGBColorSpace;
    grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(1, 26);
    grassTex.anisotropy = 8;
  }
  return grassTex;
}

/** The ground: striped outfield, pitch strip, creases, stumps, boundary rope. `m` 0 = match day, 1 = blueprint model. */
export const Field: React.FC<{rope: number; m: number}> = ({rope, m}) => {
  const blue = '#16204F';
  const gridGeo = useMemo(() => {
    const pts: number[] = [];
    for (let i = -150; i <= 150; i += 5) { pts.push(i, 0, -150, i, 0, 150, -150, 0, i, 150, 0, i); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[220, 64]} />
        {m < 0.98 ? <meshStandardMaterial map={grass()} color={mixHex('#FFFFFF', '#2A3C8F', m)} roughness={1} /> : <meshBasicMaterial color={blue} />}
      </mesh>
      {m > 0.02 ? (
        <lineSegments geometry={gridGeo} position={[0, 0.04, 0]}>
          <lineBasicMaterial color="#5C78FF" transparent opacity={0.55 * m} />
        </lineSegments>
      ) : null}
      {/* pitch strip */}
      <mesh position={[8, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[24, 3.2]} />
        <meshStandardMaterial color={mixHex('#C9A66B', '#233075', m)} roughness={1} />
      </mesh>
      {/* creases and stumps at both ends */}
      {[-1.2, 17.2].map((x) => (
        <group key={x}>
          <mesh position={[x + 1.2 * (x < 0 ? 1 : -1), 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.06, 3.0]} /><meshBasicMaterial color="#FFFFFF" transparent opacity={1 - m * 0.5} /></mesh>
          {[-0.11, 0, 0.11].map((z) => (
            <mesh key={z} position={[x, 0.36, z]} castShadow><cylinderGeometry args={[0.022, 0.022, 0.72, 8]} /><meshToonMaterial color="#F6E6B8" /></mesh>
          ))}
        </group>
      ))}
      {/* boundary rope */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.1, 0]}>
        <torusGeometry args={[rope, 0.16, 8, 160]} />
        <meshBasicMaterial color="#FFFFFF" />
      </mesh>
    </group>
  );
};

/** Stands with a crowd (seated rows of bodies and heads), shrunk to nothing when the picture turns into a model. */
export const Stands: React.FC<{rope: number; m: number}> = ({rope, m}) => {
  const inst = useMemo(() => {
    const rnd = mulberry32(21);
    const bodies: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [];
    const bodyCols: THREE.Color[] = [], headCols: THREE.Color[] = [];
    const palette = ['#F2A33A', '#3B4CCA', '#D6453D', '#1F9D8F', '#F6F1E7', '#7C5CC4', '#F28CB1', '#2E9E5B'];
    const skins = ['#F2B98C', '#C98B5E', '#8D5A3B', '#E8A57C'];
    const q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    const rows = 7;
    for (let k = 0; k < rows; k++) {
      const r = rope + 7.5 + k * 2.1;
      const y = ((r - (rope + 6)) / 17) * 13;
      const n = Math.floor((2 * Math.PI * r) / 1.05);
      for (let i = 0; i < n; i++) {
        if (rnd() < 0.18) continue;
        const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.004;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        e.set(0, -a + Math.PI / 2, 0); q.setFromEuler(e);
        const h = 0.9 + rnd() * 0.25;
        bodies.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.55, z), q, new THREE.Vector3(0.75, h, 0.45)));
        heads.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.55 + h / 2 + 0.2, z), q, one));
        bodyCols.push(new THREE.Color(palette[Math.floor(rnd() * palette.length)]));
        headCols.push(new THREE.Color(skins[Math.floor(rnd() * skins.length)]));
      }
    }
    return {bodies, heads, bodyCols, headCols, n: bodies.length};
  }, [rope]);
  const fill = (mats: THREE.Matrix4[], cols: THREE.Color[]) => (mesh: THREE.InstancedMesh | null) => {
    if (!mesh) return;
    mats.forEach((m4, i) => { mesh.setMatrixAt(i, m4); mesh.setColorAt(i, cols[i]); });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  const refB = React.useMemo(() => fill(inst.bodies, inst.bodyCols), [inst]);
  const refH = React.useMemo(() => fill(inst.heads, inst.headCols), [inst]);
  if (m > 0.985) return null;
  const s = Math.max(0.001, 1 - m);
  return (
    <group scale={[1, s, 1]}>
      <mesh position={[0, 6.5, 0]}>
        <cylinderGeometry args={[rope + 23, rope + 6, 13, 64, 1, true]} />
        <meshStandardMaterial color="#59607E" side={THREE.DoubleSide} roughness={1} />
      </mesh>
      <instancedMesh ref={refB} args={[undefined, undefined, inst.n]}><boxGeometry args={[1, 1, 1]} /><meshBasicMaterial /></instancedMesh>
      <instancedMesh ref={refH} args={[undefined, undefined, inst.n]}><sphereGeometry args={[0.24, 8, 6]} /><meshBasicMaterial /></instancedMesh>
    </group>
  );
};

/** Low-poly car; `detail` 1 = full car, 0 = nothing left but the point that stands for it. */
export const Car: React.FC<{pos: V3; detail: number; point: number}> = ({pos, detail, point}) => {
  const d = Math.max(0.001, detail);
  return (
    <group position={pos}>
      <group scale={d} position={[0, 0.75 * (1 - d), 0]}>
        <Part geo={<boxGeometry args={[4.2, 0.8, 1.9]} />} color="#3B4CCA" pos={[0, 0.7, 0]} />
        <Part geo={<boxGeometry args={[2.2, 0.7, 1.7]} />} color="#3B4CCA" pos={[-0.2, 1.4, 0]} />
        <Part geo={<boxGeometry args={[1.9, 0.5, 1.74]} />} color="#BFE8F2" pos={[-0.2, 1.42, 0]} outline={0.02} />
        <Part geo={<boxGeometry args={[0.2, 0.25, 1.4]} />} color="#F2A33A" pos={[2.12, 0.8, 0]} />
        {[[-1.3, 0.8], [1.3, 0.8], [-1.3, -0.8], [1.3, -0.8]].map(([x, z]) => (
          <Part key={`${x}${z}`} geo={<cylinderGeometry args={[0.42, 0.42, 0.35, 16]} />} color="#2B2F55" pos={[x, 0.42, z > 0 ? 0.95 : -0.95]} rot={[Math.PI / 2, 0, 0]} />
        ))}
      </group>
      {point > 0.01 ? (
        <group position={[0, 0.9, 0]}>
          <mesh scale={point * 0.34}><sphereGeometry args={[1, 24, 16]} /><meshBasicMaterial color={PAL.amber} /></mesh>
          <mesh scale={point * 0.62}><sphereGeometry args={[1, 24, 16]} /><meshBasicMaterial color={PAL.amber} transparent opacity={0.28} depthWrite={false} /></mesh>
        </group>
      ) : null}
    </group>
  );
};

/** Height ruler with a tick every metre. */
export const Ruler: React.FC<{pos: V3; height: number; opacity?: number}> = ({pos, height, opacity = 1}) => (
  <group position={pos}>
    <mesh position={[0, height / 2, 0]}><boxGeometry args={[0.06, height, 0.06]} /><meshBasicMaterial color="#C7D2FE" transparent opacity={opacity} /></mesh>
    {Array.from({length: Math.floor(height) + 1}, (_, i) => (
      <mesh key={i} position={[0.25, i, 0]}><boxGeometry args={[i % 5 === 0 ? 0.55 : 0.4, 0.05, 0.05]} /><meshBasicMaterial color="#C7D2FE" transparent opacity={opacity} /></mesh>
    ))}
  </group>
);

/** A wall switch: `on` 1 = up/green, 0 = down/grey. */
export const Toggle: React.FC<{pos: V3; on: number}> = ({pos, on}) => (
  <group position={pos}>
    <Part geo={<boxGeometry args={[0.9, 0.5, 0.2]} />} color={mixHex('#5B6089', PAL.green, on)} outline={0.05} />
    <Part geo={<sphereGeometry args={[0.2, 16, 12]} />} color="#FFFFFF" pos={[(on - 0.5) * 0.4, 0, 0.14]} outline={0.05} />
  </group>
);

/** Green tick built from two boxes. */
export const Tick: React.FC<{pos: V3; scale: number}> = ({pos, scale}) => {
  if (scale <= 0.01) return null;
  return (
    <group position={pos} scale={scale}>
      <Part geo={<boxGeometry args={[0.28, 0.9, 0.2]} />} color={PAL.green} pos={[-0.3, -0.05, 0]} rot={[0, 0, 0.75]} outline={0.06} />
      <Part geo={<boxGeometry args={[0.28, 1.6, 0.2]} />} color={PAL.green} pos={[0.35, 0.3, 0]} rot={[0, 0, -0.65]} outline={0.06} />
    </group>
  );
};

export const Dot: React.FC<{pos: V3; r: number; color: string; opacity?: number}> = ({pos, r, color, opacity = 1}) => (
  <mesh position={pos}>
    <sphereGeometry args={[r, 12, 8]} />
    <meshBasicMaterial color={color} transparent={opacity < 0.99} opacity={opacity} depthWrite={opacity > 0.99} />
  </mesh>
);

export const ringAround = (pos: V3): V3 => addV(pos, [0, 0, 0]);
export { INK };
