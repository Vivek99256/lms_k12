// Glassware built from lathe profiles (real wall thickness, rim and base), and the liquid inside it, whole or in layers.
// Units: 1 = 10 cm. A vessel stands on y = 0 at its own origin.
import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {liquidMaterial, useGlass} from './materials.tsx';
import type {Layer} from './types.ts';

export type VesselKind = 'beaker' | 'tumbler' | 'test_tube' | 'measuring_cylinder' | 'conical_flask';
export const VESSEL_KINDS = new Set<string>(['beaker', 'tumbler', 'test_tube', 'measuring_cylinder', 'conical_flask']);
export type VesselShape = {height: number; wall: number; base: number; inner: (y: number) => number; outer: THREE.Vector2[]};

const V = (x: number, y: number) => new THREE.Vector2(x, y);

export function vesselShape(kind: VesselKind): VesselShape {
  if (kind === 'test_tube') {
    // 16 mm x 100 mm tube with a round bottom
    const R = 0.08, H = 1.0, w = 0.008;
    const outer: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) { const a = (-Math.PI / 2) + (i / 10) * (Math.PI / 2); outer.push(V(Math.cos(a) * R, R + Math.sin(a) * R)); }
    outer.push(V(R, H), V(R + 0.006, H + 0.004), V(R - w, H + 0.004), V(R - w, R));
    for (let i = 10; i >= 0; i--) { const a = (-Math.PI / 2) + (i / 10) * (Math.PI / 2); outer.push(V(Math.max(0.0001, Math.cos(a) * (R - w)), R + Math.sin(a) * (R - w))); }
    const inner = (y: number) => (y >= R ? R - w : Math.sqrt(Math.max(0, (R - w) ** 2 - (R - y) ** 2)));
    return {height: H, wall: w, base: w, inner, outer};
  }
  if (kind === 'measuring_cylinder') {
    // 100 mL cylinder: narrow and tall on a wide foot (foot drawn separately)
    const R = 0.15, H = 1.3, w = 0.01, b = 0.05;
    const outer = [V(0.0001, 0.03), V(R, 0.03), V(R, H), V(R + 0.012, H + 0.006), V(R - w, H + 0.006), V(R - w, b), V(0.0001, b)];
    const inner = (y: number) => (y < b ? 0 : R - w);
    return {height: H, wall: w, base: b, inner, outer};
  }
  if (kind === 'conical_flask') {
    // 250 mL Erlenmeyer: wide base, straight cone, narrow neck
    const R = 0.36, Hc = 0.62, rn = 0.1, H = 0.92, w = 0.01, b = 0.025;
    const cone = (y: number) => R - (R - rn) * Math.min(1, Math.max(0, (y - 0.04) / (Hc - 0.04)));
    const outer = [V(0.0001, 0), V(R - 0.03, 0), V(R, 0.04), V(rn, Hc), V(rn, H), V(rn + 0.012, H + 0.006), V(rn - w, H + 0.006), V(rn - w, Hc), V(R - w, 0.045), V(R - w - 0.02, b), V(0.0001, b)];
    const inner = (y: number) => (y < b ? 0 : Math.max(rn - w, cone(y) - w));
    return {height: H, wall: w, base: b, inner, outer};
  }
  const taper = kind === 'tumbler' ? 0.045 : 0; // tumblers widen to the top
  const R = kind === 'tumbler' ? 0.27 : 0.3, H = kind === 'tumbler' ? 0.8 : 0.75, w = 0.012, b = 0.03;
  const outer = [V(0.0001, 0), V(R - 0.02, 0), V(R, 0.02), V(R + taper, H), V(R + taper + 0.012, H + 0.006), V(R + taper - w, H + 0.006), V(R + taper - w, H - 0.01), V(R - w, b + 0.01), V(R - w - 0.01, b), V(0.0001, b)];
  const inner = (y: number) => (y < b ? 0 : R - w + taper * ((y - b) / (H - b)));
  return {height: H, wall: w, base: b, inner, outer};
}

/** Closed liquid solid between heights y0..y1 following the inner wall. */
export function liquidGeometry(shape: VesselShape, y0: number, y1: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [V(0.0001, y0)];
  const n = 14;
  for (let i = 0; i <= n; i++) { const y = y0 + ((y1 - y0) * i) / n; pts.push(V(Math.max(0.0002, shape.inner(y) - 0.002), y)); }
  pts.push(V(0.0001, y1));
  const g = new THREE.LatheGeometry(pts, 56);
  g.computeVertexNormals();
  return g;
}

export const Vessel: React.FC<{
  kind: VesselKind; dark: boolean; color?: string; turbidity?: number; fill?: number; layers?: Layer[];
  /** 0..1 mix between the uniform medium (0) and its separated layers (1) */
  separated?: number;
}> = ({kind, dark, color, turbidity = 0, fill = 0.7, layers, separated = 0}) => {
  const shape = useMemo(() => vesselShape(kind), [kind]);
  const glass = useGlass(dark);
  const outerGeo = useMemo(() => { const g = new THREE.LatheGeometry(shape.outer, 64); g.computeVertexNormals(); return g; }, [shape]);
  const top = shape.base + (shape.height - shape.base) * fill;
  const bottom = kind === 'test_tube' ? 0.012 : shape.base + 0.002;
  const whole = useGeometry(() => (color && fill > 0 ? liquidGeometry(shape, bottom, top) : null), [shape, bottom, top, color, fill]);
  const wholeMat = useMemo(() => (color ? liquidMaterial(color, turbidity, dark) : null), [color, turbidity, dark]);
  const layerParts = useMemo(() => {
    if (!layers?.length) return [];
    let y = bottom;
    return layers.map((l) => {
      const y1 = y + (top - bottom) * l.frac;
      const part = {geo: liquidGeometry(shape, y, y1), mat: liquidMaterial(l.color, l.turbidity ?? 0.9, dark)};
      y = y1;
      return part;
    });
  }, [layers, shape, bottom, top, dark]);
  // cross-fade uniform -> layers
  // the two liquids share one surface while they cross-fade: without depthWrite off and a hair of extra radius they z-fight into streaks
  const fading = separated > 0 && separated < 1;
  if (wholeMat) { wholeMat.opacity = Math.min(0.97, 0.16 + turbidity * (dark ? 0.8 : 0.95)) * (1 - separated); wholeMat.depthWrite = !fading && turbidity > 0.85; }
  layerParts.forEach((p) => { p.mat.opacity = Math.min(0.97, 0.2 + 0.77 * separated); p.mat.transparent = true; p.mat.depthWrite = !fading; });
  return (
    <group>
      {whole && wholeMat && separated < 1 ? <mesh geometry={whole} material={wholeMat} renderOrder={1.1} scale={fading ? [1.008, 1, 1.008] : 1} /> : null}
      {separated > 0 ? layerParts.map((p, i) => <mesh key={i} geometry={p.geo} material={p.mat} renderOrder={1} />) : null}
      <mesh geometry={outerGeo} material={glass.body} renderOrder={2} castShadow />
      <mesh geometry={outerGeo} material={glass.rim} renderOrder={3} />
      {kind === 'measuring_cylinder' ? <CylinderMarks dark={dark} /> : null}
    </group>
  );
};

/** Graduations of a 100 mL cylinder (every 10 mL long, every 5 mL short) and its hexagonal foot. */
const CylinderMarks: React.FC<{dark: boolean}> = ({dark}) => {
  const ink = useMemo(() => new THREE.MeshBasicMaterial({color: dark ? '#C9D6E8' : '#2A3448', toneMapped: false}), [dark]);
  const foot = useMemo(() => new THREE.MeshPhysicalMaterial({color: '#E8F2F8', roughness: 0.1, transparent: true, opacity: 0.55}), []);
  const s = vesselShape('measuring_cylinder');
  const marks: {y: number; long: boolean}[] = [];
  for (let i = 1; i <= 20; i++) marks.push({y: s.base + ((s.height - 0.1 - s.base) * i) / 20, long: i % 2 === 0});
  return (
    <group>
      <mesh position={[0, 0.015, 0]} material={foot}><cylinderGeometry args={[0.3, 0.32, 0.03, 6]} /></mesh>
      {marks.map((m, i) => (
        <mesh key={i} position={[0, m.y, 0.152]} material={ink}><boxGeometry args={[m.long ? 0.07 : 0.035, 0.004, 0.002]} /></mesh>
      ))}
    </group>
  );
};

/** A point inside the liquid of a vessel for particle i (deterministic): radius share and height share in 0..1. */
export function insideVessel(shape: VesselShape, fill: number, ur: number, uy: number, ua: number): [number, number, number] {
  const top = shape.base + (shape.height - shape.base) * fill;
  const y = shape.base + 0.01 + (top - shape.base - 0.02) * uy;
  const r = Math.max(0, shape.inner(y) - 0.012) * Math.sqrt(ur);
  const a = ua * Math.PI * 2;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}

/** useMemo for a geometry that changes over time (a moving liquid level): the previous one is disposed so long shots do not leak. */
export function useGeometry<T extends THREE.BufferGeometry | null>(make: () => T, deps: unknown[]): T {
  const g = useMemo(make, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { g?.dispose(); }, [g]);
  return g;
}
