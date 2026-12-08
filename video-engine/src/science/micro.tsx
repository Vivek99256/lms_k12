// Particle-scale views and light shafts. Not to scale (stated by the shot's own labels where it matters): sizes are exaggerated so the
// idea is visible, but every behaviour is the real one: only particles inside a beam light up and send light sideways; drops in an
// emulsion stay spread; in a spinning tube heavier particles drift outward (bigger ones faster) and pack at the tube bottom.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {fresnelMaterial} from './materials.tsx';
import {clamp, rand, smooth} from './timeline.ts';
import {vesselShape} from './vessels.tsx';
import {useGlass} from './materials.tsx';
import {ForceArrow} from './kid.tsx';

const tmp = new THREE.Object3D();
const col = new THREE.Color();

/** Instanced mesh written during render (deterministic per frame). */
function useInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh {
  return useMemo(() => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; return m; }, [geo, mat, n]);
}

/** Water molecules (O + 2 H) drifting: background of every micro view. */
export const WaterField: React.FC<{n: number; box: [number, number, number]; t: number; seed?: number; dim?: number}> = ({n, box, t, seed = 5, dim = 1}) => {
  const oGeo = useMemo(() => new THREE.SphereGeometry(0.05, 12, 10), []);
  const hGeo = useMemo(() => new THREE.SphereGeometry(0.03, 10, 8), []);
  const oMat = useMemo(() => new THREE.MeshStandardMaterial({color: '#6FA8FF', roughness: 0.35, emissive: '#1E3A80', emissiveIntensity: 0.4}), []);
  const hMat = useMemo(() => new THREE.MeshStandardMaterial({color: '#E8F0FF', roughness: 0.4}), []);
  const O = useInstanced(oGeo, oMat, n), H = useInstanced(hGeo, hMat, n * 2);
  oMat.opacity = dim; oMat.transparent = dim < 1; hMat.opacity = dim; hMat.transparent = dim < 1;
  for (let i = 0; i < n; i++) {
    const ph = rand(seed, i) * 100;
    const x = (rand(seed + 1, i) - 0.5) * box[0] + 0.12 * Math.sin(t * 1.3 + ph);
    const y = (rand(seed + 2, i) - 0.5) * box[1] + 0.12 * Math.cos(t * 1.1 + ph * 1.3);
    const z = (rand(seed + 3, i) - 0.5) * box[2] + 0.12 * Math.sin(t * 0.9 + ph * 0.7);
    const a = t * 0.8 + ph;
    tmp.position.set(x, y, z); tmp.rotation.set(a, a * 0.7, 0); tmp.scale.setScalar(1); tmp.updateMatrix();
    O.setMatrixAt(i, tmp.matrix);
    for (let k = 0; k < 2; k++) {
      const ang = a + (k ? 1.82 : 0);
      tmp.position.set(x + Math.cos(ang) * 0.065, y + Math.sin(ang) * 0.065, z + 0.01); tmp.updateMatrix();
      H.setMatrixAt(i * 2 + k, tmp.matrix);
    }
  }
  O.instanceMatrix.needsUpdate = true; H.instanceMatrix.needsUpdate = true;
  return <><primitive object={O} /><primitive object={H} /></>;
};

function glowShader(color: string) {
  return new THREE.ShaderMaterial({
    uniforms: {uColor: {value: new THREE.Color(color)}, uI: {value: 1}},
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uI; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(uColor*f*uI, f*uI); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
}

/**
 * A beam crossing a crowd of suspended particles. `on` 0..1 (beam), `rays` 0..1 (show the light leaving lit particles sideways).
 * Particles far from the beam stay dark: the path is visible only because the particles IN it scatter light toward the viewer.
 */
export const MicroScatter: React.FC<{t: number; on: number; rays: number; color?: string; n?: number}> = ({t, on, rays, color = '#FF3B2F', n = 160}) => {
  const pGeo = useMemo(() => new THREE.DodecahedronGeometry(0.11, 0), []);
  const pMat = useMemo(() => new THREE.MeshStandardMaterial({color: '#E9E6DD', roughness: 0.8, flatShading: true}), []);
  const P = useInstanced(pGeo, pMat, n);
  const glowMat = useMemo(() => new THREE.MeshBasicMaterial({color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}), [color]);
  const G = useInstanced(useMemo(() => new THREE.SphereGeometry(0.2, 14, 10), []), glowMat, n);
  const rayMat = useMemo(() => new THREE.MeshBasicMaterial({color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}), [color]);
  const R = useInstanced(useMemo(() => { const g = new THREE.CylinderGeometry(0.006, 0.0, 1, 6, 1, true); g.translate(0, 0.5, 0); return g; }, []), rayMat, n * 6);
  const core = useMemo(() => glowShader(color), [color]), halo = useMemo(() => glowShader(color), [color]);
  const W = 0.32; // beam radius in this view
  const cw = col.clone();
  let ri = 0;
  for (let i = 0; i < n; i++) {
    const ph = rand(41, i) * 100;
    const x = (rand(42, i) - 0.5) * 16 + 0.05 * Math.sin(t * 0.7 + ph);
    const y = (rand(43, i) - 0.5) * 4.4 + 0.05 * Math.cos(t * 0.6 + ph);
    const z = (rand(44, i) - 0.5) * 4.4 - 0.5;
    const s = 0.6 + rand(45, i) * 0.9;
    const d = Math.hypot(y, z + 0.5);
    const lit = on * Math.exp(-(d * d) / (W * W * 1.6));
    tmp.position.set(x, y, z); tmp.rotation.set(ph, ph * 1.7 + t * 0.3, 0); tmp.scale.setScalar(s); tmp.updateMatrix();
    P.setMatrixAt(i, tmp.matrix);
    cw.set('#C9C6BE').lerp(new THREE.Color(color), clamp(lit * 1.2)).multiplyScalar(0.35 + lit * 2.4);
    P.setColorAt(i, cw);
    tmp.scale.setScalar(s * (0.4 + 1.4 * lit) * (0.85 + 0.15 * Math.sin(t * 9 + ph))); tmp.updateMatrix();
    G.setMatrixAt(i, tmp.matrix);
    G.setColorAt(i, col.set(color).multiplyScalar(lit * 0.9));
    // sideways rays from lit particles: scattered light leaving in all directions (some toward the camera)
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + ph;
      const len = rays * lit * (0.6 + 0.5 * rand(46, i * 6 + k)) * (0.75 + 0.25 * Math.sin(t * 5 + k + ph));
      tmp.position.set(x, y, z); tmp.rotation.set(Math.cos(a) * 1.2, 0, a); tmp.scale.set(1, Math.max(0.0001, len), 1); tmp.updateMatrix();
      R.setMatrixAt(ri, tmp.matrix); R.setColorAt(ri, col.set(color).multiplyScalar(0.8 * Math.min(1, len))); ri++;
    }
  }
  [P, G, R].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  core.uniforms.uI.value = on * 0.9; halo.uniforms.uI.value = on * 0.22;
  return (
    <group>
      <primitive object={P} /><primitive object={G} /><primitive object={R} />
      <group position={[0, 0, -0.5]} rotation={[0, 0, Math.PI / 2]}>
        <mesh material={core}><cylinderGeometry args={[0.05, 0.05, 30, 16, 1, true]} /></mesh>
        <mesh material={halo}><cylinderGeometry args={[W, W, 30, 24, 1, true]} /></mesh>
      </group>
    </group>
  );
};

/** Drops of one liquid (dispersed phase) spread through another (dispersion medium); they jitter but stay spread (no settling). */
export const MicroEmulsion: React.FC<{t: number; n?: number; dropColor?: string; highlight?: number; pin?: [number, number, number]}> = ({t, n = 46, dropColor = '#FFE7A3', highlight = 0, pin}) => {
  const geo = useMemo(() => new THREE.SphereGeometry(1, 36, 24), []);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({color: dropColor, roughness: 0.12, transmission: 0, transparent: true, opacity: 0.88, clearcoat: 1, emissive: dropColor, emissiveIntensity: 0.12}), [dropColor]);
  const rim = useMemo(() => fresnelMaterial('#FFF6D8', 2.2, 0.7), []);
  const D = useInstanced(geo, mat, n), Rm = useInstanced(geo, rim, n);
  for (let i = 0; i < n; i++) {
    const ph = rand(61, i) * 100;
    // drop 0 can be pinned so a label can point at a real drop
    const r = i === 0 && pin ? 0.42 : 0.18 + rand(62, i) * 0.32;
    const x = (i === 0 && pin ? pin[0] : (rand(63, i) - 0.5) * 11) + 0.08 * Math.sin(t * 0.5 + ph);
    const y = (i === 0 && pin ? pin[1] : (rand(64, i) - 0.5) * 5.4) + 0.08 * Math.cos(t * 0.45 + ph);
    const z = i === 0 && pin ? pin[2] : (rand(65, i) - 0.5) * 5 - 1;
    tmp.position.set(x, y, z); tmp.rotation.set(0, 0, 0);
    tmp.scale.setScalar(r * (1 + 0.06 * highlight * Math.sin(t * 4 + ph))); tmp.updateMatrix();
    D.setMatrixAt(i, tmp.matrix);
    tmp.scale.setScalar(r * 1.01); tmp.updateMatrix(); Rm.setMatrixAt(i, tmp.matrix);
  }
  D.instanceMatrix.needsUpdate = true; Rm.instanceMatrix.needsUpdate = true;
  mat.emissiveIntensity = 0.12 + 0.35 * highlight;
  return <><primitive object={D} /><primitive object={Rm} /></>;
};

/**
 * A spinning tube seen in the rotating frame: lying along +x, its open top near the axis (x = -3) and its bottom outward (x = +3).
 * progress 0..1 drives the drift: each particle moves outward at a speed that grows with its size squared (heavier settle first) and
 * stops where the pile at the bottom has room for it.
 */
export const MicroSettle: React.FC<{t: number; progress: number; n?: number; axis?: number; arrow?: number}> = ({t, progress, n = 220, axis = 1, arrow = 0}) => {
  const glass = useGlass(true);
  const tube = useMemo(() => {
    const s = vesselShape('test_tube');
    const g = new THREE.LatheGeometry(s.outer, 64); g.computeVertexNormals(); return g;
  }, []);
  const liquid = useMemo(() => new THREE.MeshPhysicalMaterial({color: '#BFD7EA', transparent: true, opacity: 0.18, roughness: 0.1, depthWrite: false}), []);
  const pGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const pMat = useMemo(() => new THREE.MeshStandardMaterial({color: '#7A5530', roughness: 0.85, flatShading: true}), []);
  const P = useInstanced(pGeo, pMat, n);
  const axisMat = useMemo(() => new THREE.MeshBasicMaterial({color: '#9FB0FF', transparent: true, toneMapped: false}), []);
  axisMat.opacity = 0.7 * axis;
  // pile order: bigger particles arrive first and lie deepest
  const parts = useMemo(() => {
    const a = Array.from({length: n}, (_, i) => ({i, s: 0.5 + rand(71, i) * 1.0, x0: -2.7 + rand(72, i) * 5.2, r: Math.sqrt(rand(73, i)) * 0.5, ang: rand(74, i) * Math.PI * 2, ph: rand(75, i) * 100}));
    const order = [...a].sort((p, q) => q.s - p.s);
    order.forEach((p, k) => { (p as typeof p & {slot: number}).slot = k; });
    return a as (typeof a[number] & {slot: number})[];
  }, [n]);
  for (const p of parts) {
    const speed = p.s * p.s;
    const travel = smooth(clamp(progress * speed * 1.4));
    // final place in the pile: rows packed back from the bottom (x = 2.85), deepest first
    const perRow = 26;
    const row = Math.floor(p.slot / perRow), k = p.slot % perRow;
    const px = 2.85 - row * 0.13, pa = (k / perRow) * Math.PI * 2 + row, pr = 0.12 + 0.36 * ((k * 7) % perRow) / perRow;
    const x = p.x0 + (px - p.x0) * travel + (1 - travel) * 0.04 * Math.sin(t * 1.1 + p.ph);
    const r = p.r + (pr - p.r) * travel;
    const a = p.ang + (pa - p.ang) * travel;
    tmp.position.set(x, Math.cos(a) * r * Math.min(1, (3 - Math.abs(x)) * 4 + 0.2), Math.sin(a) * r * Math.min(1, (3 - Math.abs(x)) * 4 + 0.2));
    tmp.rotation.set(p.ph, p.ph * 2, 0); tmp.scale.setScalar(0.045 * p.s); tmp.updateMatrix();
    P.setMatrixAt(p.i, tmp.matrix);
  }
  P.instanceMatrix.needsUpdate = true;
  return (
    <group>
      {/* the tube, scaled up and laid along +x with its bottom outward */}
      <group rotation={[0, 0, Math.PI / 2]} position={[3, 0, 0]} scale={[7, 6.1, 7]}>
        <mesh geometry={tube} material={glass.body} renderOrder={2} />
        <mesh geometry={tube} material={glass.rim} renderOrder={3} />
      </group>
      <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={liquid}><cylinderGeometry args={[0.5, 0.5, 5.8, 32]} /></mesh>
      <primitive object={P} />
      {/* rotation axis (left, near the tube top) and the outward direction */}
      <mesh position={[-4.2, 0, 0]} material={axisMat}><cylinderGeometry args={[0.03, 0.03, 4.6, 12]} /></mesh>
      <mesh position={[-4.2, 1.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={axisMat}><torusGeometry args={[0.35, 0.025, 8, 32, Math.PI * 1.5]} /></mesh>
      <group position={[-1.5, 1.15, 0]}><ForceArrow len={3.6} opacity={arrow} /></group>
    </group>
  );
};

/** Light shafts through canopy gaps, with motes that glow only inside a shaft (the Tyndall effect in air). */
export const Sunbeams: React.FC<{t: number; shafts: {x: number; z: number; tilt: number; r: number}[]; motes?: number; strength?: number}> = ({t, shafts, motes = 900, strength = 1}) => {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {uI: {value: 1}},
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform float uI; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.5); float a = edge * (0.3 + 0.7 * vY) * 0.5 * uI; gl_FragColor = vec4(vec3(1.0, 0.95, 0.78) * a, a); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
  }), []);
  mat.uniforms.uI.value = strength * (0.92 + 0.08 * Math.sin(t * 0.6));
  const mGeo = useMemo(() => new THREE.SphereGeometry(0.018, 8, 6), []);
  const mMat = useMemo(() => new THREE.MeshBasicMaterial({color: '#FFF4D0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false}), []);
  const M = useInstanced(mGeo, mMat, motes);
  const axes = shafts.map((s) => ({o: new THREE.Vector3(s.x, 0, s.z), d: new THREE.Vector3(Math.sin(s.tilt), Math.cos(s.tilt), 0), r: s.r}));
  for (let i = 0; i < motes; i++) {
    const ph = rand(81, i) * 100;
    const p = new THREE.Vector3((rand(82, i) - 0.5) * 16 + 0.3 * Math.sin(t * 0.2 + ph), 0.3 + rand(83, i) * 8 + 0.2 * Math.sin(t * 0.15 + ph), (rand(84, i) - 0.5) * 12 - 3 + 0.3 * Math.cos(t * 0.18 + ph));
    let g = 0;
    for (const a of axes) { const v = p.clone().sub(a.o); const along = v.dot(a.d); const perp = v.sub(a.d.clone().multiplyScalar(along)).length(); g = Math.max(g, Math.exp(-(perp * perp) / (a.r * a.r * 0.5))); }
    tmp.position.copy(p); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(0.4 + 1.2 * g * (0.7 + 0.3 * Math.sin(t * 3 + ph))); tmp.updateMatrix();
    M.setMatrixAt(i, tmp.matrix); M.setColorAt(i, col.set('#FFF2CC').multiplyScalar(0.03 + g * 2.2 * strength));
  }
  M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true;
  return (
    <group>
      {shafts.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]} rotation={[0, 0, -s.tilt]}>
          <mesh position={[0, 7, 0]} material={mat}><cylinderGeometry args={[s.r * 1.15, s.r * 0.85, 14, 24, 1, true]} /></mesh>
        </group>
      ))}
      <primitive object={M} />
    </group>
  );
};
