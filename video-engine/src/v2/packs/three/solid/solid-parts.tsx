// Drawing parts for three.solid: polyhedron faces on hinges, the curved solids (with an unrolling side), count highlights, and the cross-section fill.
import React, {useLayoutEffect, useMemo} from 'react';
import * as THREE from 'three';
import type {Surface} from '../../../theme.tsx';
import {mixHex} from '../lib/color.ts';
import {useDisposable, geometryFromSoup} from '../lib/stage.tsx';
import type {Tf, V3} from '../lib/vec.ts';
import {coneNet, cylinderNet, netTransforms, polyNet, type CurvedNet} from './nets.ts';
import {polyEdges, polyhedron, dimsOf, type Dims, type PolyKind, type CurvedKind} from './solids.ts';

export const faceColor = (s: Surface, i: number) => s.accents[i % s.accents.length].solid;
export const baseColor = (s: Surface) => s.accents[2].soft;

/** Position and rotation of a rigid transform, for a <group>. */
export function tfProps(f: Tf): {position: V3; quaternion: THREE.Quaternion} {
  const r = f.r;
  const m = new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
  return {position: f.t, quaternion: new THREE.Quaternion().setFromRotationMatrix(m)};
}

export type Clip = THREE.Plane[] | undefined;
export const makeClip = (n: V3 | null, c: number, keepBelow = true): Clip => (n ? [new THREE.Plane(new THREE.Vector3(...n).multiplyScalar(keepBelow ? -1 : 1), keepBelow ? c : -c)] : undefined);

type MatProps = {color: string; opacity: number; clip: Clip};
const Mat: React.FC<MatProps> = ({color, opacity, clip}) => (
  <meshStandardMaterial color={color} roughness={0.9} metalness={0} side={THREE.DoubleSide} transparent={opacity < 0.999} opacity={opacity} clippingPlanes={clip} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
);

/** Fan triangulation of a convex polygon. */
function faceGeometry(verts: V3[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [];
  const a = new THREE.Vector3(...verts[0]), b = new THREE.Vector3(...verts[1]), c = new THREE.Vector3(...verts[2]);
  const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  for (let i = 1; i < verts.length - 1; i++) { pos.push(...verts[0], ...verts[i], ...verts[i + 1]); for (let k = 0; k < 3; k++) nor.push(n.x, n.y, n.z); }
  return geometryFromSoup(pos, nor);
}

export type PolyBodyProps = {kind: PolyKind; dims?: Dims; s: Surface; u: number; tint: number[]; opacity: number; clip: Clip; ghostClip: Clip};

export const PolyBody: React.FC<PolyBodyProps> = ({kind, dims, s, u, tint, opacity, clip, ghostClip}) => {
  const poly = useMemo(() => polyhedron(kind, dims), [kind, dims]);
  const net = useMemo(() => polyNet(poly), [poly]);
  const tfs = netTransforms(net, u);
  return (
    <>
      {net.map((nf, i) => {
        const col = mixHex(baseColor(s), faceColor(s, nf.face), tint[nf.face] ?? 0);
        return <FaceMesh key={nf.face} verts={nf.verts} tf={tfs[i]} color={col} s={s} opacity={opacity} clip={clip} ghostClip={ghostClip} />;
      })}
    </>
  );
};

const FaceMesh: React.FC<{verts: V3[]; tf: Tf; color: string; s: Surface; opacity: number; clip: Clip; ghostClip: Clip}> = ({verts, tf, color, s, opacity, clip, ghostClip}) => {
  const geo = useDisposable(() => faceGeometry(verts), [verts]);
  const outline = useDisposable(() => new THREE.BufferGeometry().setFromPoints(verts.map((v) => new THREE.Vector3(...v))), [verts]);
  const pq = tfProps(tf);
  return (
    <group position={pq.position} quaternion={pq.quaternion}>
      <mesh geometry={geo} castShadow receiveShadow><Mat color={color} opacity={opacity} clip={clip} /></mesh>
      <lineLoop geometry={outline}><lineBasicMaterial color={s.ink} transparent opacity={0.85 * opacity} clippingPlanes={clip} /></lineLoop>
      {ghostClip ? <lineLoop geometry={outline}><lineBasicMaterial color={s.ink} transparent opacity={0.22} clippingPlanes={ghostClip} /></lineLoop> : null}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ highlights (counting)

const UP = new THREE.Vector3(0, 1, 0);
export const EdgeBars: React.FC<{kind: PolyKind; dims?: Dims; lit: number; pop: number; color: string; radius: number}> = ({kind, dims, lit, pop, color, radius}) => {
  const poly = useMemo(() => polyhedron(kind, dims), [kind, dims]);
  const edges = useMemo(() => polyEdges(poly), [poly]);
  return (
    <>
      {edges.map(([a, b], i) => {
        const t = i < lit ? 1 : i === lit ? pop : 0;
        if (t <= 0.01) return null;
        const A = new THREE.Vector3(...poly.verts[a]), B = new THREE.Vector3(...poly.verts[b]);
        const dir = B.clone().sub(A), L = dir.length();
        const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
        const k = i === lit ? 1 + 0.5 * Math.sin(Math.PI * pop) : 1;
        return (
          <mesh key={i} position={A.clone().add(B).multiplyScalar(0.5)} quaternion={q} scale={[k * t, L * t, k * t]}>
            <cylinderGeometry args={[radius, radius, 1, 10]} />
            <meshBasicMaterial color={color} />
          </mesh>
        );
      })}
    </>
  );
};

export const VertexDots: React.FC<{kind: PolyKind; dims?: Dims; lit: number; pop: number; color: string; radius: number}> = ({kind, dims, lit, pop, color, radius}) => {
  const poly = useMemo(() => polyhedron(kind, dims), [kind, dims]);
  return (
    <>
      {poly.verts.map((v, i) => {
        const t = i < lit ? 1 : i === lit ? pop : 0;
        if (t <= 0.01) return null;
        const k = i === lit ? 1 + 0.6 * Math.sin(Math.PI * pop) : 1;
        return <mesh key={i} position={v} scale={radius * k * t}><sphereGeometry args={[1, 16, 12]} /><meshBasicMaterial color={color} /></mesh>;
      })}
    </>
  );
};

// ------------------------------------------------------------------------------------------------ curved solids

type CurvedProps = {kind: CurvedKind; dims?: Dims; s: Surface; u: number; tint: number[]; opacity: number; clip: Clip; ghostClip: Clip; litEdges: number; litVertices: number; edgeColor: string; vertexColor: string; dot: number};

const Sheet: React.FC<{net: CurvedNet; color: string; s: Surface; opacity: number; clip: Clip}> = ({net, color, s, opacity, clip}) => {
  const geo = useDisposable(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(net.sheet.length * 3), 3));
    const idx: number[] = [];
    for (let j = 0; j < net.rows; j++) for (let i = 0; i < net.cols; i++) { const a = j * (net.cols + 1) + i, b = a + 1, c = a + net.cols + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
    g.setIndex(idx);
    return g;
  }, [net.rows, net.cols, net.sheet.length]);
  const lines = useDisposable(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((net.cols * 2 * 2 + 4) * 3), 3));
    return g;
  }, [net.rows, net.cols]);
  useLayoutEffect(() => {
    const pa = geo.getAttribute('position') as THREE.BufferAttribute;
    net.sheet.forEach((p, i) => pa.setXYZ(i, p[0], p[1], p[2]));
    pa.needsUpdate = true;
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    const la = lines.getAttribute('position') as THREE.BufferAttribute;
    let k = 0;
    const row = (j: number) => { for (let i = 0; i < net.cols; i++) { const p = net.sheet[j * (net.cols + 1) + i], q = net.sheet[j * (net.cols + 1) + i + 1]; la.setXYZ(k++, p[0], p[1], p[2]); la.setXYZ(k++, q[0], q[1], q[2]); } };
    row(0); row(net.rows);
    for (const i of [0, net.cols]) for (const j of [0, net.rows]) { const p = net.sheet[j * (net.cols + 1) + i]; la.setXYZ(k++, p[0], p[1], p[2]); }
    la.needsUpdate = true; lines.computeBoundingSphere();
  });
  return (
    <>
      <mesh geometry={geo} castShadow receiveShadow frustumCulled={false}><Mat color={color} opacity={opacity} clip={clip} /></mesh>
      <lineSegments geometry={lines} frustumCulled={false}><lineBasicMaterial color={s.ink} transparent opacity={0.85 * opacity} clippingPlanes={clip} /></lineSegments>
    </>
  );
};

const Disc: React.FC<{r: number; y: number; cz: number; up: boolean; color: string; s: Surface; opacity: number; clip: Clip; tf: Tf}> = ({r, y, cz, up, color, s, opacity, clip, tf}) => {
  const geo = useDisposable(() => { const g = new THREE.CircleGeometry(r, 72); g.rotateX(up ? -Math.PI / 2 : Math.PI / 2); return g; }, [r, up]);
  const rim = useDisposable(() => { const pts: THREE.Vector3[] = []; for (let i = 0; i < 72; i++) pts.push(new THREE.Vector3(Math.cos((i * 2 * Math.PI) / 72) * r, 0, Math.sin((i * 2 * Math.PI) / 72) * r)); return new THREE.BufferGeometry().setFromPoints(pts); }, [r]);
  const pq = tfProps(tf);
  return (
    <group position={pq.position} quaternion={pq.quaternion}>
      <group position={[0, y, cz]}>
        <mesh geometry={geo} castShadow receiveShadow><Mat color={color} opacity={opacity} clip={clip} /></mesh>
        <lineLoop geometry={rim}><lineBasicMaterial color={s.ink} transparent opacity={0.85 * opacity} clippingPlanes={clip} /></lineLoop>
      </group>
    </group>
  );
};

export const CurvedBody: React.FC<CurvedProps> = ({kind, dims, s, u, tint, opacity, clip, ghostClip, litEdges, litVertices, edgeColor, vertexColor, dot}) => {
  void ghostClip;
  const {a: r, b: h} = dimsOf(kind, dims);
  const base = baseColor(s);
  const col = (i: number) => mixHex(base, faceColor(s, i), tint[i] ?? 0);
  if (kind === 'sphere') {
    return (
      <group position={[0, r, 0]}>
        <mesh castShadow receiveShadow><sphereGeometry args={[r, 56, 36]} /><Mat color={col(0)} opacity={opacity} clip={clip} /></mesh>
        <mesh scale={1.012}><sphereGeometry args={[r, 40, 24]} /><meshBasicMaterial color={s.ink} side={THREE.BackSide} transparent opacity={opacity} clippingPlanes={clip} /></mesh>
      </group>
    );
  }
  const net = kind === 'cylinder' ? cylinderNet(dims ?? {}, u) : coneNet(dims ?? {}, u);
  const ring = (y: number, on: boolean) => on ? <mesh position={[0, y, r]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r, 0.045 * Math.max(1, r), 8, 72]} /><meshBasicMaterial color={edgeColor} /></mesh> : null;
  return (
    <group position={[0, 0, -r]}>
      <Disc r={r} y={0} cz={r} up={false} color={col(0)} s={s} opacity={opacity} clip={clip} tf={net.caps[0]} />
      <Sheet net={net} color={col(1)} s={s} opacity={opacity} clip={clip} />
      {kind === 'cylinder' ? <Disc r={r} y={h} cz={r} up color={col(2)} s={s} opacity={opacity} clip={clip} tf={net.caps[1]} /> : null}
      {u <= 0 ? <>{ring(0, litEdges > 0)}{kind === 'cylinder' ? ring(h, litEdges > 1) : null}</> : null}
      {u <= 0 && kind === 'cone' && litVertices > 0 ? <mesh position={[0, h, r]} scale={dot}><sphereGeometry args={[1, 16, 12]} /><meshBasicMaterial color={vertexColor} /></mesh> : null}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ cross-section fill

/** The cut shape: a filled polygon (convex, fan from its centroid) or a disc, drawn at the cut so the clipped solid looks capped. */
export const SectionFill: React.FC<{polygon: V3[]; radius: number; at: V3; color: string; ink: string; opacity: number}> = ({polygon, radius, at, color, ink, opacity}) => {
  const key = polygon.map((p) => p.map((v) => v.toFixed(4)).join(',')).join(';') + `|${radius.toFixed(4)}`;
  const geo = useDisposable(() => {
    const g = new THREE.BufferGeometry();
    if (polygon.length >= 3) {
      const c = polygon.reduce((a, p) => [a[0] + p[0] / polygon.length, a[1] + p[1] / polygon.length, a[2] + p[2] / polygon.length], [0, 0, 0]);
      const pos: number[] = [];
      for (let i = 0; i < polygon.length; i++) { const p = polygon[i], q = polygon[(i + 1) % polygon.length]; pos.push(...c, ...p, ...q); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
    } else if (radius > 1e-4) {
      const cg = new THREE.CircleGeometry(radius, 72); cg.rotateX(-Math.PI / 2); return cg;
    }
    return g;
  }, [key]);
  const outline = useDisposable(() => {
    const pts = polygon.length >= 3 ? polygon : Array.from({length: 72}, (_, i) => [Math.cos((i * 2 * Math.PI) / 72) * radius, 0, Math.sin((i * 2 * Math.PI) / 72) * radius] as V3);
    return new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p)));
  }, [key]);
  if (opacity <= 0.01 || (polygon.length < 3 && radius <= 1e-4)) return null;
  return (
    <group position={polygon.length >= 3 ? [0, 0, 0] : at}>
      <mesh geometry={geo}><meshBasicMaterial color={color} side={THREE.DoubleSide} transparent={opacity < 0.999} opacity={opacity} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} /></mesh>
      <lineLoop geometry={outline}><lineBasicMaterial color={ink} /></lineLoop>
    </group>
  );
};

/** A faint square showing where the cutting plane is. */
export const PlaneQuad: React.FC<{normal: V3; offset: number; size: number; color: string; opacity: number}> = ({normal, offset, size, color, opacity}) => {
  if (opacity <= 0.01) return null;
  const n = new THREE.Vector3(...normal);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  return (
    <mesh quaternion={q} position={n.clone().multiplyScalar(offset)}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial color={color} side={THREE.DoubleSide} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
};
