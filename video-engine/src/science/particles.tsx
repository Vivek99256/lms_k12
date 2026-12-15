// Particles of a medium inside a vessel. Positions are a pure function of (seed, index, time): suspended particles drift and settle
// (bigger ones faster, Stokes-like size^2), colloid particles only jitter and never settle, and any particle inside a light beam glows
// in the beam colour in proportion to the medium's scatter (that glow IS the visible path of the beam).
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {rand} from './timeline.ts';
import {insideVessel, type VesselShape} from './vessels.tsx';

export type BeamLocal = {y: number; z: number; color: string; on: number; width: number; scatter: number};

const tmp = new THREE.Object3D();
const cBase = new THREE.Color(), cBeam = new THREE.Color(), cOut = new THREE.Color();

export const Particles: React.FC<{
  shape: VesselShape; fill: number; kind: 'suspended' | 'colloid'; color: string; size: number; count: number; settle: number;
  t: number; seed: number; dark: boolean; beam?: BeamLocal | null; density?: number;
}> = ({shape, fill, kind, color, size, count, settle, t, seed, dark, beam, density = 1}) => {
  const n = Math.max(1, Math.round(count * density));
  const geo = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  // additive and depth-free: at bench scale single particles are far too small to see; they read only as faint glints, and as bright
  // sparks where the beam crosses them
  // in a lit room additive glints add up to white and hide the medium's colour, so there they are solid specks in their own colour
  const mat = useMemo(() => (dark
    ? new THREE.MeshBasicMaterial({toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending})
    : new THREE.MeshBasicMaterial({toneMapped: false, transparent: true, opacity: 0.85, depthWrite: false})), [dark]);
  const base = useMemo(() => {
    const out: {p: [number, number, number]; s: number; ph: number}[] = [];
    for (let i = 0; i < n; i++) {
      const p = insideVessel(shape, fill, rand(seed, i * 3), rand(seed, i * 3 + 1), rand(seed, i * 3 + 2));
      out.push({p, s: 0.55 + rand(seed + 7, i) * 0.9, ph: rand(seed + 11, i) * 100});
    }
    return out;
  }, [shape, fill, n, seed]);
  // written during render (deterministic), so the matrices are ready before Remotion asks the canvas to draw this frame
  const m = useMemo(() => { const im = new THREE.InstancedMesh(geo, mat, n); im.frustumCulled = false; im.renderOrder = 1.5; return im; }, [geo, mat, n]);
  {
    cBase.set(color).multiplyScalar(dark ? 0.05 : 0.62);
    cBeam.set(beam?.color ?? '#FF3B2F');
    const floor = shape.base + 0.012;
    for (let i = 0; i < n; i++) {
      const b = base[i];
      // jitter: small, slow, different per particle (thermal motion of the liquid moves them about)
      const jx = 0.006 * Math.sin(t * 0.9 + b.ph) + 0.003 * Math.sin(t * 2.3 + b.ph * 1.7);
      const jz = 0.006 * Math.cos(t * 0.8 + b.ph * 1.3) + 0.003 * Math.cos(t * 2.1 + b.ph);
      const jy = 0.004 * Math.sin(t * 0.7 + b.ph * 0.6);
      let y = b.p[1] + jy;
      if (kind === 'suspended' && settle > 0) y = Math.max(floor + b.s * size * 0.6, y - settle * b.s * b.s * t);
      const x = b.p[0] + jx, z = b.p[2] + jz;
      let g = 0;
      if (beam && beam.on > 0 && beam.scatter > 0) {
        const d2 = (y - beam.y) ** 2 + (z - beam.z) ** 2;
        g = beam.on * Math.exp(-d2 / (beam.width * beam.width)) * Math.min(1, 0.45 + beam.scatter);
        // sparkle: a particle catches the light most when facing the camera; vary per particle and time, deterministic
        g *= 0.65 + 0.35 * Math.sin(t * 6 + b.ph * 3) ** 2;
      }
      cOut.copy(cBase).lerp(cBeam, Math.min(1, g * 1.15)).multiplyScalar(1 + g * 9);
      tmp.position.set(x, y, z);
      tmp.scale.setScalar(size * b.s * (1 + g * 1.4));
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      m.setColorAt(i, cOut);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  return <primitive object={m} />;
};
