// Shared 3D building blocks. Everything is a pure function of its props (which come from the frame number): no useFrame, no Math.random, no clocks.
import React, {useLayoutEffect, useMemo, useState} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {continueRender, delayRender} from 'remotion';
import type {V3} from './types.ts';

/** Render-quality switches read by every part (set by the adaptive-quality tier). */
export const QualityCtx = React.createContext({outline: true, seg: 1});
export const INK = '#1B1F3B';
export const PAL = {
  skin: '#F2B98C', shirt: '#3B4CCA', pants: '#2B2F55', shoe: '#F6F1E7', hair: '#2A1B14', teal: '#1F9D8F', amber: '#F2A33A', red: '#D6453D',
  green: '#2E9E5B', white: '#FFFFFF', wood: '#E0B070', ballRed: '#C8322B', night: '#101433', navy: '#16204F', paper: '#F6F1E7',
};

export const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
export const addV = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const subV = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mulV = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const lerpV = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lenV = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const distV = (a: V3, b: V3) => lenV(subV(a, b));
export {mixHex} from './anim.ts';

let gradient: THREE.DataTexture | null = null;
/** 3-band ramp that gives the flat "cartoon" shading. */
export function toonGradient() {
  if (!gradient) {
    // bands lifted so shaded sides stay readable (was 80/160/235: muddy, greyed the colours)
    gradient = new THREE.DataTexture(new Uint8Array([125, 185, 238, 255]), 4, 1, THREE.RedFormat);
    gradient.minFilter = THREE.NearestFilter;
    gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}

type PartProps = {
  geo: React.ReactNode; color: string; pos?: V3; rot?: V3; scale?: V3 | number; outline?: number; opacity?: number; cast?: boolean; children?: React.ReactNode;
};
/** A cartoon mesh: toon-shaded body plus an inverted-hull ink outline. */
export const Part: React.FC<PartProps> = ({geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, outline = 0.035, opacity = 1, cast = true, children}) => {
  const q = React.useContext(QualityCtx);
  if (opacity <= 0.001) return null;
  return (
    <group position={pos} rotation={rot} scale={scale}>
      <mesh castShadow={cast}>
        {geo}
        <meshToonMaterial color={color} gradientMap={toonGradient()} transparent={opacity < 0.999} opacity={opacity} />
      </mesh>
      {outline > 0 && q.outline && opacity > 0.95 ? (
        <mesh scale={1 + outline}>
          {geo}
          <meshBasicMaterial color={INK} side={THREE.BackSide} />
        </mesh>
      ) : null}
      {children}
    </group>
  );
};

const UP = new THREE.Vector3(0, 1, 0);
/** A rounded stick between two points (used for arms and arrows). */
export const Limb: React.FC<{a: V3; b: V3; r: number; color: string; outline?: number}> = ({a, b, r, color, outline = 0.05}) => {
  const A = v3(a), B = v3(b);
  const dir = B.clone().sub(A);
  const len = Math.max(0.0001, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  const mid = A.clone().add(B).multiplyScalar(0.5);
  return (
    <group position={mid.toArray() as V3} quaternion={q}>
      <Part geo={<cylinderGeometry args={[r, r, len, 12]} />} color={color} outline={outline} />
      <Part geo={<sphereGeometry args={[r, 12, 10]} />} color={color} pos={[0, len / 2, 0]} outline={outline} />
      <Part geo={<sphereGeometry args={[r, 12, 10]} />} color={color} pos={[0, -len / 2, 0]} outline={outline} />
    </group>
  );
};

/** Flat, unlit arrow: used for forces and velocities so they read clearly in any lighting. */
export const Arrow: React.FC<{from: V3; to: V3; color: string; thick?: number; opacity?: number}> = ({from, to, color, thick = 0.08, opacity = 1}) => {
  if (opacity <= 0.01) return null;
  const A = v3(from), B = v3(to);
  const dir = B.clone().sub(A);
  const len = dir.length();
  if (len < 0.01) return null;
  const head = Math.min(len * 0.4, thick * 5);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  const mat = <meshBasicMaterial color={color} transparent={opacity < 0.999} opacity={opacity} depthWrite={opacity > 0.99} />;
  return (
    <group position={from} quaternion={q}>
      <mesh position={[0, (len - head) / 2, 0]}>
        <cylinderGeometry args={[thick, thick, len - head, 10]} />
        {mat}
      </mesh>
      <mesh position={[0, len - head / 2, 0]}>
        <coneGeometry args={[thick * 2.4, head, 14]} />
        {mat}
      </mesh>
    </group>
  );
};

/** Quaternion that turns a +z-facing plane at `obj` toward the camera at `cam`. */
export function facing(cam: V3, obj: V3): THREE.Quaternion {
  const m = new THREE.Matrix4().lookAt(v3(cam), v3(obj), UP);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/** Resolves once the self-hosted Inter font is usable, so label textures are drawn with it (delayRender keeps the frame from being captured early). */
export function useLabelFont(): boolean {
  const [handle] = useState(() => delayRender('label font', {timeoutInMilliseconds: 60000}));
  const [ready, setReady] = useState(false);
  React.useEffect(() => {
    let alive = true;
    document.fonts.load('700 48px Inter').catch(() => undefined).finally(() => {
      if (alive) { setReady(true); continueRender(handle); }
    });
    return () => { alive = false; };
  }, [handle]);
  return ready;
}

const labelCache = new Map<string, THREE.CanvasTexture>();
function labelTexture(text: string, color: string) {
  const key = `${text}|${color}`;
  const hit = labelCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 640; c.height = 160;
  const g = c.getContext('2d')!;
  g.font = '700 64px Inter, "Segoe UI", Arial, sans-serif';
  const w = Math.min(620, g.measureText(text).width + 70);
  g.fillStyle = 'rgba(16,20,51,0.9)';
  g.beginPath(); g.roundRect((640 - w) / 2, 20, w, 120, 36); g.fill();
  g.lineWidth = 6; g.strokeStyle = color; g.stroke();
  g.fillStyle = '#FFFFFF'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 320, 82, 560);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  labelCache.set(key, t);
  return t;
}

/** Short on-scene label that always faces the camera and keeps a constant on-screen size. */
export const Label: React.FC<{text: string; pos: V3; cam: V3; color?: string; size?: number; opacity?: number; fontReady: boolean}> = ({text, pos, cam, color = PAL.amber, size = 0.05, opacity = 1, fontReady}) => {
  const tex = useMemo(() => (fontReady ? labelTexture(text, color) : null), [fontReady, text, color]);
  if (!tex || opacity <= 0.01) return null;
  const h = Math.max(0.2, distV(cam, pos) * size);
  return (
    <mesh position={pos} quaternion={facing(cam, pos)} scale={[h * 4, h, 1]} renderOrder={20}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
};

/** Sets the camera for this frame. Pure: the same props always give the same picture. */
export const CameraRig: React.FC<{pos: V3; look: V3; fov: number}> = ({pos, look, fov}) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(look[0], look[1], look[2]);
    camera.fov = fov;
    camera.near = 0.1;
    camera.far = 1500;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });
  return null;
};

/** Gradient sky dome (vertex colours), so camera moves give real parallax. */
export const Sky: React.FC<{top: string; horizon: string; bottom?: string}> = ({top, horizon, bottom = horizon}) => {
  const geo = useMemo(() => {
    const g = new THREE.SphereGeometry(700, 24, 16);
    const p = g.attributes.position;
    const cols = new Float32Array(p.count * 3);
    const T = new THREE.Color(top), H = new THREE.Color(horizon), B = new THREE.Color(bottom);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 700;
      const c = y >= 0 ? H.clone().lerp(T, Math.pow(y, 0.42)) : H.clone().lerp(B, Math.min(1, -y * 3));
      cols.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  }, [top, horizon, bottom]);
  return (
    <mesh geometry={geo}>
      {/* exact setting colours (filmic tone mapping greyed them), so the sky's horizon equals the fogged ground's colour: no seam */}
      <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} toneMapped={false} />
    </mesh>
  );
};

let blob: THREE.DataTexture | null = null;
/** Radial fade (dark centre -> clear edge), shared by every contact shadow: a soft shadow for the cost of one textured quad. */
function blobTexture() {
  if (!blob) {
    const n = 64, a = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const d = Math.min(1, Math.hypot(x - (n - 1) / 2, y - (n - 1) / 2) / ((n - 1) / 2));
      const v = Math.pow(1 - d * d, 2.2); // smooth falloff, exactly 0 at the rim
      a.set([0, 0, 8, Math.round(255 * v)], (y * n + x) * 4);
    }
    blob = new THREE.DataTexture(a, n, n, THREE.RGBAFormat);
    blob.magFilter = THREE.LinearFilter;
    blob.minFilter = THREE.LinearFilter;
    blob.needsUpdate = true;
  }
  return blob;
}

/** A soft contact shadow under an object, so its footing and its height above the ground read clearly (smaller and lighter as it rises). */
export const BlobShadow: React.FC<{x: number; z: number; height: number; radius: number}> = ({x, z, height, radius}) => {
  const k = 1 / (1 + Math.max(0, height) * 0.12);
  const s = 2 * radius * (0.75 + k * 0.5);
  return (
    <mesh position={[x, 0.02, z]} rotation={[-Math.PI / 2, 0, 0]} scale={[s, s, 1]} renderOrder={1}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={blobTexture()} transparent opacity={0.5 * k} depthWrite={false} />
    </mesh>
  );
};
