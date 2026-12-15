// More particle-scale views (env "micro"): dissolving, a lattice forming, gases mixing, particles clumping. Each takes a progress u in 0..1
// from its process and scene time t for thermal jiggle. Positions are pure functions of (seed, index, u, t). Not to scale: the spec labels it.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {useInstanced} from './kit.tsx';
import {clamp, easeInOut, rand, smooth} from './timeline.ts';

const tmp = new THREE.Object3D();
const jig = (t: number, ph: number, a = 0.06) => [a * Math.sin(t * 1.7 + ph), a * Math.cos(t * 1.3 + ph * 1.4), a * Math.sin(t * 1.1 + ph * 0.7)] as const;

/** A crystal (cube of solute particles) breaks up from its surface inwards; particles drift out until they are spread evenly. */
export const MicroDissolve: React.FC<{u: number; t: number; color?: string; side?: number; box?: [number, number, number]; at?: [number, number, number]}> = ({u, t, color = '#F6EFDF', side = 5, box = [13, 6, 5], at = [-2.2, 0, 0]}) => {
  const geo = useMemo(() => new THREE.IcosahedronGeometry(0.16, 1), []);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({color, roughness: 0.25, clearcoat: 0.8, emissive: color, emissiveIntensity: 0.12}), [color]);
  const n = side ** 3;
  const P = useInstanced(geo, mat, n);
  const c = (side - 1) / 2, gap = 0.34;
  let maxD = 0;
  for (let i = 0; i < n; i++) { const x = (i % side) - c, y = (Math.floor(i / side) % side) - c, z = Math.floor(i / side / side) - c; maxD = Math.max(maxD, Math.max(Math.abs(x), Math.abs(y), Math.abs(z))); }
  for (let i = 0; i < n; i++) {
    const lx = (i % side) - c, ly = (Math.floor(i / side) % side) - c, lz = Math.floor(i / side / side) - c;
    const shell = Math.max(Math.abs(lx), Math.abs(ly), Math.abs(lz)) / (maxD || 1); // 1 = outer surface leaves first
    const leave = (1 - shell) * 0.55 + rand(3, i) * 0.12;
    const k = easeInOut(clamp((u - leave) / 0.4));
    const fx = (rand(4, i) - 0.5) * box[0], fy = (rand(5, i) - 0.5) * box[1], fz = (rand(6, i) - 0.5) * box[2];
    const [jx, jy, jz] = jig(t, rand(7, i) * 50, 0.04 + 0.06 * k);
    tmp.position.set(at[0] + lx * gap + (fx - at[0] - lx * gap) * k + jx, at[1] + ly * gap + (fy - at[1] - ly * gap) * k + jy, at[2] + lz * gap + (fz - at[2] - lz * gap) * k + jz);
    tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix(); P.setMatrixAt(i, tmp.matrix);
  }
  P.instanceMatrix.needsUpdate = true;
  return <primitive object={P} />;
};

/** Free particles wander, then join a regular lattice one by one, bottom layer first (a crystal growing). */
export const MicroLattice: React.FC<{u: number; t: number; color?: string; nx?: number; ny?: number; nz?: number}> = ({u, t, color = '#3D8BE0', nx = 7, ny = 5, nz = 3}) => {
  const geo = useMemo(() => new THREE.SphereGeometry(0.2, 18, 14), []);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({color, roughness: 0.2, clearcoat: 1, emissive: color, emissiveIntensity: 0.2}), [color]);
  const bond = useMemo(() => new THREE.MeshBasicMaterial({color: '#9CC7FF', transparent: true, opacity: 0.35, toneMapped: false}), []);
  const n = nx * ny * nz;
  const P = useInstanced(geo, mat, n);
  const bondGeo = useMemo(() => new THREE.CylinderGeometry(0.025, 0.025, 1, 6), []);
  const Bd = useInstanced(bondGeo, bond, n * 3);
  const gap = 0.62, ox = -((nx - 1) * gap) / 2, oy = -1.6, oz = -((nz - 1) * gap) / 2;
  const joined: number[] = [];
  for (let i = 0; i < n; i++) {
    const ix = i % nx, iy = Math.floor(i / nx) % ny, iz = Math.floor(i / nx / ny);
    const order = (iy * nx * nz + iz * nx + ix) / n; // bottom rows first
    const k = easeInOut(clamp((u - order * 0.8) / 0.18));
    joined[i] = k;
    const fx = (rand(11, i) - 0.5) * 12, fy = (rand(12, i) - 0.5) * 6 + 0.8, fz = (rand(13, i) - 0.5) * 5;
    const [jx, jy, jz] = jig(t, rand(14, i) * 40, 0.25 * (1 - k) + 0.02);
    tmp.position.set(fx + (ox + ix * gap - fx) * k + jx, fy + (oy + iy * gap - fy) * k + jy, fz + (oz + iz * gap - fz) * k + jz);
    tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix(); P.setMatrixAt(i, tmp.matrix);
  }
  P.instanceMatrix.needsUpdate = true;
  // bonds between joined neighbours show the regular pattern
  let b = 0;
  for (let i = 0; i < n; i++) {
    const ix = i % nx, iy = Math.floor(i / nx) % ny, iz = Math.floor(i / nx / ny);
    const base = new THREE.Vector3(ox + ix * gap, oy + iy * gap, oz + iz * gap);
    const nbs: [number, THREE.Vector3][] = [];
    if (ix + 1 < nx) nbs.push([i + 1, new THREE.Vector3(gap, 0, 0)]);
    if (iy + 1 < ny) nbs.push([i + nx, new THREE.Vector3(0, gap, 0)]);
    if (iz + 1 < nz) nbs.push([i + nx * ny, new THREE.Vector3(0, 0, gap)]);
    for (let q = 0; q < 3; q++) {
      const nb = nbs[q];
      const on = nb ? Math.min(joined[i], joined[nb[0]]) : 0;
      if (nb && on > 0.98) {
        tmp.position.copy(base).addScaledVector(nb[1], 0.5);
        tmp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nb[1].clone().normalize());
        tmp.scale.set(1, gap, 1);
      } else { tmp.position.set(0, -99, 0); tmp.scale.setScalar(0.0001); tmp.quaternion.identity(); }
      tmp.updateMatrix(); Bd.setMatrixAt(b++, tmp.matrix);
    }
  }
  Bd.instanceMatrix.needsUpdate = true;
  tmp.quaternion.identity();
  return <><primitive object={Bd} /><primitive object={P} /></>;
};

/** Two gases (paired atoms) start in separate halves and spread until evenly mixed. */
export const MicroGas: React.FC<{u: number; t: number; colorA?: string; colorB?: string; n?: number}> = ({u, t, colorA = '#F4F6FA', colorB = '#E0574F', n = 70}) => {
  const geo = useMemo(() => new THREE.SphereGeometry(0.16, 16, 12), []);
  const mA = useMemo(() => new THREE.MeshPhysicalMaterial({color: colorA, roughness: 0.3, clearcoat: 0.6, emissive: colorA, emissiveIntensity: 0.1}), [colorA]);
  const mB = useMemo(() => new THREE.MeshPhysicalMaterial({color: colorB, roughness: 0.3, clearcoat: 0.6, emissive: colorB, emissiveIntensity: 0.15}), [colorB]);
  const A = useInstanced(geo, mA, n * 2), B = useInstanced(geo, mB, n * 2);
  const W = 13, Hh = 6, D = 5;
  const k = easeInOut(clamp(u));
  for (const [M, side, seed] of [[A, -1, 21], [B, 1, 31]] as const) {
    for (let i = 0; i < n; i++) {
      // confined: in its own half; free: anywhere. Both drift; mixing slides between them.
      const ph = rand(seed, i) * 60;
      const cx = side * (0.6 + rand(seed + 1, i) * (W / 2 - 0.8)), fx = (rand(seed + 2, i) - 0.5) * W;
      const y = (rand(seed + 3, i) - 0.5) * Hh + 0.5 * Math.sin(t * 0.9 + ph), z = (rand(seed + 4, i) - 0.5) * D + 0.4 * Math.cos(t * 0.8 + ph);
      const x = cx + (fx - cx) * k + 0.5 * Math.sin(t * 1.1 + ph * 1.3);
      const a = t * 1.5 + ph;
      for (let q = 0; q < 2; q++) {
        const s = q ? 1 : -1;
        tmp.position.set(x + s * 0.13 * Math.cos(a), y + s * 0.13 * Math.sin(a), z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix();
        M.setMatrixAt(i * 2 + q, tmp.matrix);
      }
    }
    M.instanceMatrix.needsUpdate = true;
  }
  return <><primitive object={A} /><primitive object={B} /></>;
};

/** Fine particles (too light to sink) stick together into a few heavy clumps once the coagulant arrives; the clumps then sink. */
export const MicroCoagulate: React.FC<{u: number; t: number; color?: string; n?: number; clumps?: number; alum?: number}> = ({u, t, color = '#9C7448', n = 320, clumps = 14, alum = 1}) => {
  const geo = useMemo(() => new THREE.IcosahedronGeometry(0.09, 0), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({color, roughness: 0.9, flatShading: true}), [color]);
  const aGeo = useMemo(() => new THREE.OctahedronGeometry(0.11, 0), []);
  const aMat = useMemo(() => new THREE.MeshPhysicalMaterial({color: '#FFFFFF', roughness: 0.1, clearcoat: 1, emissive: '#DDE8FF', emissiveIntensity: 0.25}), []);
  const P = useInstanced(geo, mat, n), Al = useInstanced(aGeo, aMat, 40);
  const stick = (i: number) => smooth((u - 0.1 - rand(51, i) * 0.4) / 0.25);
  const sink = smooth((u - 0.55) / 0.45);
  const counts = new Array(clumps).fill(0);
  for (let i = 0; i < n; i++) {
    const cid = i % clumps;
    const slot = counts[cid]++;
    const ph = rand(52, i) * 80;
    const fx = (rand(53, i) - 0.5) * 13, fy = (rand(54, i) - 0.5) * 6, fz = (rand(55, i) - 0.5) * 5;
    const cx = (rand(56, cid) - 0.5) * 11, cz = (rand(58, cid) - 0.5) * 4;
    // clumps come to rest on a visible floor (y about -3) instead of sinking out of the frame
    const cy0 = (rand(57, cid) - 0.5) * 4, cy = cy0 + (-3.15 + 0.45 * rand(59, cid) - cy0) * sink;
    // pack the clump: points on a growing sphere (golden-angle spiral)
    const r = 0.11 * Math.cbrt(slot + 1) * 1.6, th = slot * 2.39996, zz = 1 - 2 * ((slot * 0.618) % 1);
    const px = cx + r * Math.sqrt(1 - zz * zz) * Math.cos(th), py = cy + r * zz, pz = cz + r * Math.sqrt(1 - zz * zz) * Math.sin(th);
    const k = stick(i);
    const j = 0.12 * (1 - k);
    tmp.position.set(fx + (px - fx) * k + j * Math.sin(t * 2.1 + ph), fy + (py - fy) * k + j * Math.cos(t * 1.7 + ph), fz + (pz - fz) * k + j * Math.sin(t * 1.3 + ph));
    tmp.rotation.set(ph, ph * 0.5, 0); tmp.scale.setScalar(0.8 + 0.5 * rand(60, i)); tmp.updateMatrix(); P.setMatrixAt(i, tmp.matrix);
  }
  P.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < 40; i++) {
    const y = 4 - 8 * clamp(u * 1.6 - rand(61, i) * 0.3);
    tmp.position.set((rand(62, i) - 0.5) * 12, y, (rand(63, i) - 0.5) * 4); tmp.rotation.set(t + i, t * 0.7, 0);
    tmp.scale.setScalar(alum * smooth(u / 0.08) * (1 - smooth((u - 0.5) / 0.2))); tmp.updateMatrix(); Al.setMatrixAt(i, tmp.matrix);
  }
  Al.instanceMatrix.needsUpdate = true;
  return <><primitive object={P} /><primitive object={Al} /></>;
};
