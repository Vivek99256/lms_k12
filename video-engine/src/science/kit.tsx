// Bench apparatus and small processes for the science style (1 = 10 cm, each piece stands on y = 0 at its own origin). Every moving part
// is a pure function of time, so any frame renders the same in any tab.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {MAT, liquidMaterial, useGlass} from './materials.tsx';
import {clamp, easeInOut, rand, smooth} from './timeline.ts';
import type {VesselShape} from './vessels.tsx';

const tmp = new THREE.Object3D();

export function useInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh {
  return useMemo(() => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.frustumCulled = false; return m; }, [geo, mat, n]);
}

/** Text drawn on a canvas, for labels printed ON objects (a tin, a cylinder). Sentence case is the caller's job. */
export function useTextTexture(text: string, bg: string, fg: string, w = 1024, h = 256): THREE.CanvasTexture {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines = text.split('\n');
    const size = Math.min(h / (lines.length * 1.25), 120);
    g.font = `700 ${size}px Inter, "Segoe UI", Arial, sans-serif`;
    lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }, [text, bg, fg, w, h]);
}

// ---------------------------------------------------------------- spoon and grains

export type PourMode = 'dissolve' | 'settle' | 'saturate';

/**
 * A spoon tips grains into a vessel (vessel-local coordinates). Grains leave the spoon between a and b, fall, slow down in the liquid and
 * then either dissolve (shrink away) or sink and pile on the bottom. `saturate`: the first `satFrac` of the grains dissolve, the rest pile.
 */
export const Pour: React.FC<{
  shape: VesselShape; fill: number; t: number; a: number; b: number; color: string; mode: PourMode; n?: number; size?: number;
  satFrac?: number; grain?: 'crystal' | 'sand' | 'powder'; seed?: number;
}> = ({shape, fill, t, a, b, color, mode, n = 90, size = 0.022, satFrac = 0.55, grain = 'crystal', seed = 7}) => {
  const steel = useMemo(() => MAT.metal('#C9CFD8'), []);
  const geo = useMemo(() => (grain === 'sand' ? new THREE.IcosahedronGeometry(1, 0) : grain === 'powder' ? new THREE.SphereGeometry(1, 6, 4) : new THREE.BoxGeometry(1, 0.8, 0.9)), [grain]);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({color, roughness: grain === 'crystal' ? 0.15 : 0.8, clearcoat: grain === 'crystal' ? 1 : 0, emissive: color, emissiveIntensity: 0.08}), [color, grain]);
  const G = useInstanced(geo, mat, n);
  const surface = shape.base + (shape.height - shape.base) * fill;
  const rim = shape.height;
  const R = shape.inner(surface);
  const tipX = -R * 0.25, tipY = rim + 0.18;
  // spoon tilts in just before the first grain and back after the last
  const tilt = smooth((t - (a - 0.7)) / 0.6) * (1 - smooth((t - (b + 0.2)) / 0.6));
  const visible = t > a - 1.4 && t < b + 1.4;
  const enter = smooth((t - (a - 1.4)) / 0.6) * (1 - smooth((t - (b + 0.8)) / 0.6));
  const pileH = Math.min(0.12, size * 3.2);
  for (let i = 0; i < n; i++) {
    const ti = a + (b - a) * (i / n) + (rand(seed, i) - 0.5) * 0.08;
    const age = t - ti;
    const jx = (rand(seed + 1, i) - 0.5) * 0.06, jz = (rand(seed + 2, i) - 0.5) * 0.06;
    const s = size * (0.6 + 0.7 * rand(seed + 3, i));
    const dissolve = mode === 'dissolve' || (mode === 'saturate' && i / n < satFrac);
    let x = tipX + jx, y = tipY, z = jz, sc = s;
    if (age < 0) { sc = 0; } else {
      const g = 7; // units/s^2: slowed from real gravity so the fall is readable
      const tFall = Math.sqrt((2 * Math.max(0.01, tipY - surface)) / g);
      if (age < tFall) { y = tipY - 0.5 * g * age * age; } else {
        const inLiq = age - tFall;
        const rr = (R - 0.03) * Math.sqrt(rand(seed + 4, i)) * 0.75, an = rand(seed + 5, i) * Math.PI * 2;
        const fx = Math.cos(an) * rr, fz = Math.sin(an) * rr;
        if (dissolve) {
          const k = clamp(inLiq / 1.1);
          y = surface - 0.25 * inLiq; x = x + (fx - x) * k * 0.4; z = z + (fz - z) * k * 0.4;
          sc = s * (1 - smooth(k));
        } else {
          const heap = pileH * (1 - rr / Math.max(0.05, R)) * rand(seed + 6, i);
          const floor = shape.base + s * 0.5 + heap;
          const k = clamp(inLiq / 1.4);
          y = Math.max(floor, surface - (surface - floor) * easeInOut(k));
          x = x + (fx - x) * easeInOut(k); z = z + (fz - z) * easeInOut(k);
        }
      }
    }
    tmp.position.set(x, y, z);
    tmp.rotation.set(rand(seed + 7, i) * 6, rand(seed + 8, i) * 6, 0);
    tmp.scale.setScalar(Math.max(0.0001, sc));
    tmp.updateMatrix();
    G.setMatrixAt(i, tmp.matrix);
  }
  G.instanceMatrix.needsUpdate = true;
  const left = 1 - clamp((t - a) / Math.max(0.1, b - a));
  return (
    <group>
      <primitive object={G} />
      {visible ? (
        <group position={[tipX - 0.05, tipY + 0.03 + (1 - enter) * 0.4, 0]} rotation={[0, 0, -0.15 - tilt * 0.95]} scale={enter}>
          {/* bowl, handle and the grains still in it */}
          <mesh position={[0.03, 0, 0]} scale={[1.25, 0.45, 0.85]} material={steel} castShadow><sphereGeometry args={[0.07, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} /></mesh>
          <mesh position={[-0.28, 0.06, 0]} rotation={[0, 0, Math.PI / 2 - 0.18]} material={steel} castShadow><boxGeometry args={[0.022, 0.48, 0.008]} /></mesh>
          {left > 0.02 ? <mesh position={[0.03, -0.005, 0]} scale={[1.1 * left + 0.2, 0.35 * left + 0.05, 0.75 * left + 0.15]} material={mat}><sphereGeometry args={[0.06, 16, 8]} /></mesh> : null}
        </group>
      ) : null}
    </group>
  );
};

/** Glass stirring rod circling in a vessel during [a, b]. */
export const StirRod: React.FC<{shape: VesselShape; t: number; a: number; b: number}> = ({shape, t, a, b}) => {
  const glass = useMemo(() => new THREE.MeshPhysicalMaterial({color: '#EAF4FA', roughness: 0.05, transparent: true, opacity: 0.55, clearcoat: 1}), []);
  const on = smooth((t - (a - 0.5)) / 0.5) * (1 - smooth((t - b) / 0.5));
  if (on <= 0.001) return null;
  const L = shape.height * 1.35;
  const ang = (t - a) * Math.PI * 2 * 1.1;
  const r = shape.inner(shape.base + 0.1) * 0.45;
  return (
    <group position={[Math.cos(ang) * r, shape.base + 0.02 + (1 - on) * shape.height, Math.sin(ang) * r]} rotation={[0.3 * Math.sin(ang), 0, 0.3 * Math.cos(ang)]}>
      <mesh position={[0, L / 2, 0]} material={glass} castShadow renderOrder={2.5}><cylinderGeometry args={[0.012, 0.012, L, 12]} /></mesh>
    </group>
  );
};

// ---------------------------------------------------------------- crystals

/** Crystals growing on the bottom of a vessel: u 0..1. Few large ones or many small ones; each starts at its own moment. */
export const Crystals: React.FC<{shape: VesselShape; u: number; count: number; size: number; color: string; seed?: number; shapeKind?: 'prism' | 'cube'}> = ({shape, u, count, size, color, seed = 3, shapeKind = 'prism'}) => {
  const geo = useMemo(() => (shapeKind === 'cube' ? new THREE.BoxGeometry(1, 1, 1) : new THREE.OctahedronGeometry(1, 0)), [shapeKind]);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({color, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.93, emissive: color, emissiveIntensity: 0.18, flatShading: true}), [color]);
  const C = useInstanced(geo, mat, count);
  const R = shape.inner(shape.base + 0.05) - size * 0.8;
  for (let i = 0; i < count; i++) {
    const d = rand(seed, i) * 0.45;
    const g = smooth((u - d) / Math.max(0.2, 1 - d));
    const s = size * (0.55 + 0.45 * rand(seed + 1, i)) * g;
    const rr = Math.max(0, R) * Math.sqrt(rand(seed + 2, i)), an = rand(seed + 3, i) * Math.PI * 2;
    tmp.position.set(Math.cos(an) * rr, shape.base + s * 0.45, Math.sin(an) * rr);
    tmp.rotation.set(0.2 * rand(seed + 4, i), rand(seed + 5, i) * 6.28, 0.25 * rand(seed + 6, i));
    tmp.scale.set(s * (shapeKind === 'cube' ? 1 : 0.7), s * (shapeKind === 'cube' ? 1 : 1.15), s * (shapeKind === 'cube' ? 1 : 0.55));
    tmp.updateMatrix();
    C.setMatrixAt(i, tmp.matrix);
  }
  C.instanceMatrix.needsUpdate = true;
  return <primitive object={C} />;
};

/** Watch glass holding a few crystals that turn slowly (to show their shapes). */
export const CrystalDish: React.FC<{t: number; color: string; shapeKind: 'prism' | 'cube'; count: number; size: number}> = ({t, color, shapeKind, count, size}) => {
  const glass = useGlass(false);
  const dish = useMemo(() => { const g = new THREE.SphereGeometry(0.5, 40, 12, 0, Math.PI * 2, Math.PI * 0.78, Math.PI * 0.22); g.translate(0, 0.5, 0); return g; }, []);
  const geo = useMemo(() => (shapeKind === 'cube' ? new THREE.BoxGeometry(1, 1, 1) : new THREE.OctahedronGeometry(1, 0)), [shapeKind]);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({color, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.9, emissive: color, emissiveIntensity: 0.12, flatShading: true}), [color]);
  const C = useInstanced(geo, mat, count);
  for (let i = 0; i < count; i++) {
    const rr = 0.28 * Math.sqrt(rand(41, i)), an = rand(42, i) * 6.28;
    const s = size * (0.7 + 0.5 * rand(43, i));
    tmp.position.set(Math.cos(an) * rr, 0.06 + s * 0.55, Math.sin(an) * rr);
    tmp.rotation.set(0.3 * rand(44, i), rand(45, i) * 6.28 + t * 0.25, 0.2);
    tmp.scale.set(s * (shapeKind === 'cube' ? 1 : 0.7), s * (shapeKind === 'cube' ? 1 : 1.3), s * (shapeKind === 'cube' ? 1 : 0.55));
    tmp.updateMatrix();
    C.setMatrixAt(i, tmp.matrix);
  }
  C.instanceMatrix.needsUpdate = true;
  return (
    <group>
      <mesh geometry={dish} material={glass.body} renderOrder={2} />
      <mesh geometry={dish} material={glass.rim} renderOrder={3} />
      <primitive object={C} />
    </group>
  );
};

// ---------------------------------------------------------------- heat

/** Gas flame: an inner blue cone and a pale outer cone that flicker; `on` 0..1. Base at the origin, height about h. */
// normal blending: additive flames wash out to white against the bright lab wall
export const Flame: React.FC<{on: number; t: number; h?: number}> = ({on, t, h = 0.42}) => {
  const inner = useMemo(() => new THREE.MeshBasicMaterial({color: '#2F5BEA', transparent: true, opacity: 0.9, blending: THREE.NormalBlending, depthWrite: false, toneMapped: false}), []);
  const outer = useMemo(() => new THREE.MeshBasicMaterial({color: '#6F95FF', transparent: true, opacity: 0.45, blending: THREE.NormalBlending, depthWrite: false, toneMapped: false}), []);
  const tip = useMemo(() => new THREE.MeshBasicMaterial({color: '#FFB347', transparent: true, opacity: 0.7, blending: THREE.NormalBlending, depthWrite: false, toneMapped: false}), []);
  if (on <= 0.01) return null;
  const f = 1 + 0.06 * Math.sin(t * 23) + 0.04 * Math.sin(t * 37 + 1);
  const H = h * on * f;
  return (
    <group>
      <mesh position={[0, H * 0.25, 0]} material={inner}><coneGeometry args={[0.045, H * 0.5, 16, 1, true]} /></mesh>
      <mesh position={[0, H * 0.5, 0]} material={outer}><coneGeometry args={[0.075, H, 16, 1, true]} /></mesh>
      <mesh position={[0, H * 0.9, 0]} material={tip}><sphereGeometry args={[0.03 * on, 10, 8]} /></mesh>
      <pointLight color="#8FB0FF" intensity={1.4 * on} distance={2.5} position={[0, H * 0.6, 0]} />
    </group>
  );
};

/** Bunsen burner (tube top at y = 0.9) with its flame. */
export const Burner: React.FC<{on: number; t: number; flameH?: number}> = ({on, t, flameH}) => {
  const steel = useMemo(() => MAT.metal('#A9B1BC'), []);
  const base = useMemo(() => MAT.plastic('#2E3440', 0.5), []);
  return (
    <group>
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow material={base}><cylinderGeometry args={[0.22, 0.25, 0.06, 32]} /></mesh>
      <mesh position={[0, 0.48, 0]} castShadow material={steel}><cylinderGeometry args={[0.045, 0.05, 0.84, 24]} /></mesh>
      <mesh position={[0.09, 0.12, 0]} rotation={[0, 0, Math.PI / 2]} material={steel}><cylinderGeometry args={[0.018, 0.018, 0.18, 12]} /></mesh>
      <group position={[0, 0.9, 0]}><Flame on={on} t={t} h={flameH} /></group>
    </group>
  );
};

/** Tripod stand with a wire gauze at height h. */
export const Tripod: React.FC<{h?: number}> = ({h = 1.45}) => {
  const iron = useMemo(() => MAT.metal('#3A3F48'), []);
  const gauze = useMemo(() => new THREE.MeshStandardMaterial({color: '#8C939C', roughness: 0.6, metalness: 0.7}), []);
  const pad = useMemo(() => new THREE.MeshStandardMaterial({color: '#E8E4DA', roughness: 1}), []);
  return (
    <group>
      <mesh position={[0, h, 0]} rotation={[Math.PI / 2, 0, 0]} material={iron} castShadow><torusGeometry args={[0.42, 0.018, 8, 40]} /></mesh>
      {[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI * 2; return (
        <mesh key={i} position={[Math.cos(a) * 0.42, h / 2, Math.sin(a) * 0.42]} rotation={[Math.sin(a) * 0.08, 0, -Math.cos(a) * 0.08]} material={iron} castShadow><cylinderGeometry args={[0.015, 0.015, h, 8]} /></mesh>
      ); })}
      <mesh position={[0, h + 0.02, 0]} material={gauze} receiveShadow castShadow><boxGeometry args={[0.72, 0.01, 0.72]} /></mesh>
      <mesh position={[0, h + 0.027, 0]} rotation={[-Math.PI / 2, 0, 0]} material={pad}><circleGeometry args={[0.25, 32]} /></mesh>
    </group>
  );
};

/** Glass trough of ice water; a vessel placed at the same x/z stands in it. */
export const IceBath: React.FC<{dark: boolean}> = ({dark}) => {
  const glass = useGlass(dark);
  const water = useMemo(() => liquidMaterial('#BFE2F2', 0.25, dark), [dark]);
  const ice = useMemo(() => new THREE.MeshPhysicalMaterial({color: '#EAF6FF', roughness: 0.15, transparent: true, opacity: 0.8, clearcoat: 1, emissive: '#BFE4FF', emissiveIntensity: 0.08}), []);
  const cubes = useMemo(() => Array.from({length: 26}, (_, i) => {
    const a = rand(91, i) * 6.28, r = 0.4 + rand(92, i) * 0.32;
    return {p: [Math.cos(a) * r, 0.24 + rand(93, i) * 0.05, Math.sin(a) * r * 0.75] as [number, number, number], s: 0.09 + rand(94, i) * 0.05, ry: rand(95, i) * 6};
  }), []);
  return (
    <group>
      <mesh position={[0, 0.17, 0]} material={glass.body} renderOrder={2}><boxGeometry args={[1.7, 0.34, 1.3]} /></mesh>
      <mesh position={[0, 0.13, 0]} material={water} renderOrder={1}><boxGeometry args={[1.66, 0.24, 1.26]} /></mesh>
      {cubes.map((c, i) => <mesh key={i} position={c.p} rotation={[0.3, c.ry, 0.2]} material={ice} castShadow><boxGeometry args={[c.s, c.s, c.s]} /></mesh>)}
    </group>
  );
};

export const CorkMat: React.FC = () => {
  const cork = useMemo(() => new THREE.MeshStandardMaterial({color: '#B98A55', roughness: 1}), []);
  return <mesh position={[0, 0.015, 0]} receiveShadow castShadow material={cork}><cylinderGeometry args={[0.45, 0.45, 0.03, 40]} /></mesh>;
};

// ---------------------------------------------------------------- containers and objects

/** Cylindrical container (a talc tin, a reagent bottle) with a printed label facing the camera (+z). */
export const Bottle: React.FC<{text: string; color: string; labelColor?: string}> = ({text, color, labelColor = '#FFFFFF'}) => {
  const body = useMemo(() => MAT.plastic(color, 0.35), [color]);
  const cap = useMemo(() => MAT.metal('#C9CED6'), []);
  const tex = useTextTexture(text, labelColor, '#1D2333');
  const label = useMemo(() => new THREE.MeshStandardMaterial({map: tex, roughness: 0.6}), [tex]);
  return (
    <group>
      <mesh position={[0, 0.36, 0]} castShadow receiveShadow material={body}><cylinderGeometry args={[0.22, 0.22, 0.72, 40]} /></mesh>
      <mesh position={[0, 0.78, 0]} castShadow material={cap}><cylinderGeometry args={[0.16, 0.2, 0.12, 32]} /></mesh>
      {/* label wraps only the front arc so the whole text faces the camera */}
      <mesh position={[0, 0.38, 0]} material={label}><cylinderGeometry args={[0.224, 0.224, 0.34, 48, 1, true, -1.15, 2.3]} /></mesh>
    </group>
  );
};

/** Knapsack pump sprayer (about 50 cm tall at size 1 in a 1 = 10 cm set; scale it in outdoor sets). */
export const SprayBottle: React.FC<{color?: string}> = ({color = '#F2C230'}) => {
  const tank = useMemo(() => MAT.plastic(color, 0.4), [color]);
  const dark = useMemo(() => MAT.plastic('#2A2E38', 0.5), []);
  const steel = useMemo(() => MAT.metal('#B9C0CA'), []);
  return (
    <group>
      <mesh position={[0, 2.4, 0]} castShadow material={tank}><boxGeometry args={[2.6, 4.4, 1.4]} /></mesh>
      <mesh position={[0, 4.75, 0]} castShadow material={dark}><cylinderGeometry args={[0.45, 0.45, 0.3, 24]} /></mesh>
      <mesh position={[1.6, 2.2, 0.4]} rotation={[0, 0, -0.9]} castShadow material={steel}><cylinderGeometry args={[0.05, 0.05, 4.2, 10]} /></mesh>
      <mesh position={[3.25, 3.4, 0.4]} rotation={[0, 0, -0.9]} material={dark}><coneGeometry args={[0.14, 0.3, 12]} /></mesh>
    </group>
  );
};

/** Brass trophy cup: a shiny alloy surface. */
export const Trophy: React.FC = () => {
  const brass = useMemo(() => new THREE.MeshStandardMaterial({color: '#D2A64A', roughness: 0.18, metalness: 1}), []);
  const base = useMemo(() => MAT.plastic('#2E2A28', 0.4), []);
  const cup = useMemo(() => {
    const p = [new THREE.Vector2(0.0001, 0.42), new THREE.Vector2(0.06, 0.42), new THREE.Vector2(0.05, 0.55), new THREE.Vector2(0.07, 0.62), new THREE.Vector2(0.2, 0.74), new THREE.Vector2(0.3, 0.95), new THREE.Vector2(0.34, 1.2), new THREE.Vector2(0.36, 1.25), new THREE.Vector2(0.33, 1.25), new THREE.Vector2(0.3, 1.0), new THREE.Vector2(0.0001, 0.8)];
    const g = new THREE.LatheGeometry(p, 64); g.computeVertexNormals(); return g;
  }, []);
  return (
    <group>
      <mesh position={[0, 0.12, 0]} castShadow receiveShadow material={base}><boxGeometry args={[0.5, 0.24, 0.5]} /></mesh>
      <mesh position={[0, 0.3, 0]} castShadow material={brass}><cylinderGeometry args={[0.1, 0.18, 0.12, 32]} /></mesh>
      <mesh geometry={cup} castShadow material={brass} />
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.36, 1.02, 0]} rotation={[0, 0, s * 0.2]} castShadow material={brass}><torusGeometry args={[0.12, 0.022, 10, 24, Math.PI]} /></mesh>)}
    </group>
  );
};

/** Steel gas cylinder with a valve and a printed band (props.text). Height 1.2 at size 1. */
export const GasCylinder: React.FC<{color: string; text: string}> = ({color, text}) => {
  const body = useMemo(() => new THREE.MeshStandardMaterial({color, roughness: 0.35, metalness: 0.3}), [color]);
  const brass = useMemo(() => new THREE.MeshStandardMaterial({color: '#C9A24A', roughness: 0.25, metalness: 1}), []);
  const tex = useTextTexture(text, '#FFFFFF', '#1D2333');
  const label = useMemo(() => new THREE.MeshStandardMaterial({map: tex, roughness: 0.6}), [tex]);
  const shell = useMemo(() => { const p: THREE.Vector2[] = [new THREE.Vector2(0.0001, 0), new THREE.Vector2(0.27, 0), new THREE.Vector2(0.3, 0.06), new THREE.Vector2(0.3, 0.9)]; for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; p.push(new THREE.Vector2(Math.max(0.0001, 0.3 * Math.cos(a)), 0.9 + 0.2 * Math.sin(a))); } const g = new THREE.LatheGeometry(p, 48); g.computeVertexNormals(); return g; }, []);
  return (
    <group>
      <mesh geometry={shell} castShadow receiveShadow material={body} />
      <mesh position={[0, 0.5, 0]} rotation={[0, Math.PI, 0]} material={label}><cylinderGeometry args={[0.303, 0.303, 0.22, 48, 1, true]} /></mesh>
      <mesh position={[0, 1.16, 0]} castShadow material={brass}><cylinderGeometry args={[0.05, 0.06, 0.12, 16]} /></mesh>
      <mesh position={[0, 1.25, 0]} castShadow material={brass}><torusGeometry args={[0.07, 0.015, 8, 20]} /></mesh>
    </group>
  );
};

/** Glass dropper (tip at y = 0, bulb on top). Drops fall from the tip to `dropTo` (negative y) while `flow` > 0. */
export const Dropper: React.FC<{t: number; flow: number; color: string; dropTo: number; period?: number}> = ({t, flow, color, dropTo, period = 0.7}) => {
  const glass = useGlass(false);
  const rubber = useMemo(() => MAT.plastic('#C2412F', 0.55), []);
  const liq = useMemo(() => liquidMaterial(color, 0.6, false), [color]);
  const rim = glass.rim;
  const fall = Math.sqrt((2 * Math.abs(dropTo)) / 7);
  const ph = ((t % period) + period) % period;
  const y = ph < fall ? -0.5 * 7 * ph * ph : null;
  return (
    <group>
      <mesh position={[0, 0.25, 0]} material={glass.body} renderOrder={2}><cylinderGeometry args={[0.035, 0.012, 0.5, 20, 1, true]} /></mesh>
      <mesh position={[0, 0.25, 0]} material={rim} renderOrder={3}><cylinderGeometry args={[0.035, 0.012, 0.5, 20, 1, true]} /></mesh>
      <mesh position={[0, 0.2, 0]} material={liq}><cylinderGeometry args={[0.026, 0.009, 0.36, 16]} /></mesh>
      <mesh position={[0, 0.6, 0]} castShadow material={rubber}><capsuleGeometry args={[0.05, 0.14, 6, 16]} /></mesh>
      {flow > 0 && y !== null ? <mesh position={[0, y, 0]} scale={[1, 1.3, 1]} material={liq}><sphereGeometry args={[0.016, 12, 10]} /></mesh> : null}
    </group>
  );
};
