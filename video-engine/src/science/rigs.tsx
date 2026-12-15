// Composite set-ups (several pieces of apparatus that work together) for the science style. Each is driven by one progress value u in
// 0..1 from its process, plus scene time t for small motions (bubbles, drops, flicker). Lab rigs: 1 = 10 cm; the column: 1 = 1 m.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {MAT, fresnelMaterial, liquidMaterial, useGlass} from './materials.tsx';
import {ClampStand} from './apparatus.tsx';
import {Burner, Tripod, useInstanced, useTextTexture} from './kit.tsx';
import {Vessel, liquidGeometry, useGeometry, vesselShape, type VesselShape} from './vessels.tsx';
import {clamp, lerp, rand, smooth} from './timeline.ts';

const tmp = new THREE.Object3D();
const V2 = (x: number, y: number) => new THREE.Vector2(x, y);
const V3 = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

/** Glass tube along a path (open ends), with the shared glass look. */
const GlassTube: React.FC<{path: THREE.Vector3[]; r: number; dark?: boolean}> = ({path, r, dark = false}) => {
  const glass = useGlass(dark);
  // keyed on the coordinates: callers pass a fresh array each frame, and the tube must not be rebuilt every frame
  const key = path.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`).join(';');
  const geo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, false, 'catmullrom', 0.05), 64, r, 16, false), [key, r]); // eslint-disable-line react-hooks/exhaustive-deps
  return <><mesh geometry={geo} material={glass.body} renderOrder={2} /><mesh geometry={geo} material={glass.rim} renderOrder={3} /></>;
};

/** Point at fraction f along a polyline. */
function along(pts: THREE.Vector3[], f: number): THREE.Vector3 {
  const seg: number[] = [];
  let L = 0;
  for (let i = 1; i < pts.length; i++) { const d = pts[i].distanceTo(pts[i - 1]); seg.push(d); L += d; }
  let want = clamp(f) * L;
  for (let i = 1; i < pts.length; i++) {
    if (want <= seg[i - 1]) return pts[i - 1].clone().lerp(pts[i], want / seg[i - 1]);
    want -= seg[i - 1];
  }
  return pts[pts.length - 1].clone();
}

// ---------------------------------------------------------------- distillation

/** Phases of a distillation run from one progress value. */
export function distilPhases(u: number) {
  return {flame: smooth(u / 0.08), boil: smooth((u - 0.1) / 0.12), vapour: smooth((u - 0.18) / 0.1), drops: smooth((u - 0.28) / 0.08), collected: clamp((u - 0.3) / 0.7)};
}

/**
 * Round-bottom flask over a burner, thermometer in the neck, side arm into a sloping water-cooled condenser, receiver flask at the end.
 * Origin at the burner foot. Flask centre (0, 2.1); condenser from (0.62, 2.86) to (2.95, 1.62); receiver at x = 3.2.
 */
// lit lab: vapour uses normal blending (additive vanishes on the white wall); liquids carry a teaching tint so they read on screen
export const Distillation: React.FC<{u: number; t: number; dark: boolean; mixColor: string; outColor: string; receiverFill?: number}> = ({u, t, dark, mixColor, outColor, receiverFill = 0.5}) => {
  const ph = distilPhases(u);
  const glass = useGlass(dark);
  const R = 0.5, cy = 2.1;
  const flaskGeo = useMemo(() => {
    const p: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 + (i / 24) * (Math.PI - 0.22); p.push(V2(Math.max(0.0001, Math.cos(a) * R), cy + Math.sin(a) * R)); }
    p.push(V2(0.11, cy + R * Math.cos(0.11) + 0.02), V2(0.11, 3.25), V2(0.125, 3.27));
    const g = new THREE.LatheGeometry(p, 56); g.computeVertexNormals(); return g;
  }, []);
  const flaskShape: VesselShape = useMemo(() => ({height: cy + R, wall: 0.01, base: cy - R + 0.012, inner: (y: number) => Math.sqrt(Math.max(0, (R - 0.012) ** 2 - (y - cy) ** 2)), outer: []}), []);
  const level = cy - 0.05 - 0.12 * ph.collected; // the mixture level drops as the low-boiling liquid leaves
  const mixGeo = useGeometry(() => liquidGeometry(flaskShape, flaskShape.base, level), [flaskShape, level]);
  const mixMat = useMemo(() => liquidMaterial(mixColor, 0.5, dark), [mixColor, dark]);
  const water = useMemo(() => liquidMaterial('#9CD3F0', 0.3, dark), [dark]);
  const merc = useMemo(() => MAT.metal('#D9DEE6'), []);
  const red = useMemo(() => new THREE.MeshBasicMaterial({color: '#D23B3B'}), []);
  const bubble = useMemo(() => new THREE.MeshPhysicalMaterial({color: '#FFFFFF', transparent: true, opacity: 0.55, roughness: 0, clearcoat: 1}), []);
  const vap = useMemo(() => new THREE.MeshBasicMaterial({color: dark ? '#F4F8FF' : '#9DBEDF', transparent: true, opacity: dark ? 0.55 : 0.8, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, toneMapped: false}), [dark]);
  const dropMat = useMemo(() => liquidMaterial(outColor, 0.55, dark), [outColor, dark]);
  const sph = useMemo(() => new THREE.SphereGeometry(1, 10, 8), []);
  const B = useInstanced(sph, bubble, 40), P = useInstanced(sph, vap, 70), D = useInstanced(sph, dropMat, 6);
  // bubbles rising through the boiling mixture
  for (let i = 0; i < 40; i++) {
    const per = 0.9 + rand(5, i) * 0.6, k = (((t + rand(6, i) * per) % per) / per);
    const rr = 0.3 * Math.sqrt(rand(7, i)), an = rand(8, i) * 6.28;
    const y = flaskShape.base + 0.03 + (level - flaskShape.base - 0.04) * k;
    tmp.position.set(Math.cos(an) * rr, y, Math.sin(an) * rr); tmp.rotation.set(0, 0, 0);
    tmp.scale.setScalar(ph.boil * (0.012 + 0.02 * k) * (0.6 + rand(9, i))); tmp.updateMatrix(); B.setMatrixAt(i, tmp.matrix);
  }
  B.instanceMatrix.needsUpdate = true;
  // vapour: up the neck, along the side arm, into the condenser where it turns into liquid
  const path = [V3(0, level + 0.05), V3(0, 2.95), V3(0.6, 2.86), V3(1.8, 2.24)];
  for (let i = 0; i < 70; i++) {
    const per = 2.2, k = (((t * 0.8 + rand(11, i) * per) % per) / per);
    const p = along(path, k);
    tmp.position.set(p.x + (rand(12, i) - 0.5) * 0.06, p.y + (rand(13, i) - 0.5) * 0.06, (rand(14, i) - 0.5) * 0.06);
    tmp.scale.setScalar(ph.vapour * 0.034 * (1 - 0.6 * smooth((k - 0.75) / 0.25))); tmp.updateMatrix(); P.setMatrixAt(i, tmp.matrix);
  }
  P.instanceMatrix.needsUpdate = true;
  // condensed liquid: drops slide down the cold tube and fall into the receiver
  const slide = [V3(1.8, 2.2), V3(2.95, 1.6), V3(3.2, 1.25), V3(3.2, 0.25 + receiverFill * 0.5 * ph.collected)];
  for (let i = 0; i < 6; i++) {
    const per = 1.4, k = (((t + i * (per / 6)) % per) / per);
    const p = along(slide, k);
    tmp.position.copy(p).add(V3(0, -0.012, 0)); tmp.scale.setScalar(ph.drops * 0.02); tmp.updateMatrix(); D.setMatrixAt(i, tmp.matrix);
  }
  D.instanceMatrix.needsUpdate = true;
  // condenser axis
  const c0 = V3(0.62, 2.86), c1 = V3(2.95, 1.62);
  const dir = c1.clone().sub(c0), len = dir.length(), mid = c0.clone().add(c1).multiplyScalar(0.5);
  const ang = Math.atan2(dir.y, dir.x);
  return (
    <group>
      <Burner on={ph.flame} t={t} flameH={0.5} />
      <Tripod h={1.58} />
      <ClampStand h={2.95} reach={0.2} />
      <mesh geometry={flaskGeo} material={glass.body} renderOrder={2} castShadow />
      <mesh geometry={flaskGeo} material={glass.rim} renderOrder={3} />
      <mesh geometry={mixGeo} material={mixMat} renderOrder={1} />
      <primitive object={B} />
      {/* thermometer through a stopper; its bulb sits at the side-arm opening */}
      <mesh position={[0, 3.3, 0]} material={MAT_STOPPER}><cylinderGeometry args={[0.13, 0.11, 0.1, 24]} /></mesh>
      <mesh position={[0, 3.4, 0]} material={merc}><cylinderGeometry args={[0.012, 0.012, 1.1, 10]} /></mesh>
      <mesh position={[0, 2.88, 0]} material={red}><sphereGeometry args={[0.024, 12, 10]} /></mesh>
      <GlassTube path={[V3(0.08, 2.95), V3(0.4, 2.9), V3(0.66, 2.85)]} r={0.03} dark={dark} />
      {/* condenser: inner tube, water jacket (outer tube full of cold water), inlet low and outlet high */}
      <GlassTube path={[c0, c1]} r={0.03} dark={dark} />
      <group position={mid} rotation={[0, 0, ang]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={glass.body} renderOrder={2}><cylinderGeometry args={[0.13, 0.13, len * 0.82, 32, 1, true]} /></mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} material={water} renderOrder={1}><cylinderGeometry args={[0.12, 0.12, len * 0.8, 32]} /></mesh>
        <mesh position={[len * 0.33, -0.17, 0]} material={glass.body}><cylinderGeometry args={[0.025, 0.025, 0.1, 12]} /></mesh>
        <mesh position={[-len * 0.33, 0.17, 0]} material={glass.body}><cylinderGeometry args={[0.025, 0.025, 0.1, 12]} /></mesh>
      </group>
      <GlassTube path={[c1, V3(3.1, 1.48), V3(3.2, 1.25), V3(3.2, 0.95)]} r={0.03} dark={dark} />
      <primitive object={P} />
      <primitive object={D} />
      <group position={[3.2, 0, 0]}>
        <Vessel kind="conical_flask" dark={dark} color={outColor} turbidity={0.8} fill={Math.max(0.001, receiverFill * ph.collected)} />
      </group>
      <group position={[1.75, 0, -0.35]}><ClampStand h={2.2} reach={0.3} /></group>
    </group>
  );
};
const MAT_STOPPER = new THREE.MeshStandardMaterial({color: '#7A5A3A', roughness: 0.9});

// ---------------------------------------------------------------- fractionating column (1 = 1 m)

export const FRACTIONS = [
  {name: 'LPG', color: '#CFE3F5', y: 13.2},
  {name: 'petrol', color: '#F2D460', y: 10.6},
  {name: 'kerosene', color: '#E8A23A', y: 8.0},
  {name: 'diesel', color: '#B66A2C', y: 5.4},
  {name: 'heavy oil', color: '#4A2E1C', y: 2.8},
];

/** Cut-away column: the back half is solid, the front is clear, so the trays and the rising vapour are visible. */
export const FractionatingTower: React.FC<{u: number; t: number}> = ({u, t}) => {
  const steel = useMemo(() => new THREE.MeshStandardMaterial({color: '#9AA3AE', roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide}), []);
  const front = useMemo(() => new THREE.MeshPhysicalMaterial({color: '#DDE6F0', roughness: 0.1, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false}), []);
  const pipe = useMemo(() => MAT.metal('#7D8692'), []);
  const furnace = useMemo(() => MAT.plastic('#5A3B2E', 0.8), []);
  const glow = useMemo(() => new THREE.MeshBasicMaterial({color: '#FF7A2F', toneMapped: false}), []);
  const trayMats = useMemo(() => FRACTIONS.map((f) => new THREE.MeshStandardMaterial({color: f.color, roughness: 0.4, emissive: f.color, emissiveIntensity: 0})), []);
  const sph = useMemo(() => new THREE.SphereGeometry(1, 8, 6), []);
  const vapMat = useMemo(() => new THREE.MeshBasicMaterial({vertexColors: false, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}), []);
  const n = 260;
  const P = useInstanced(sph, vapMat, n);
  const col = new THREE.Color();
  const H = 15, Rr = 1.5;
  // vapour enters at the bottom and rises; each particle belongs to one fraction and condenses (fades) at that fraction's tray
  for (let i = 0; i < n; i++) {
    const f = FRACTIONS[i % FRACTIONS.length];
    const per = 1.6 + f.y * 0.32, k = (((t + rand(21, i) * per) % per) / per);
    const y = 1.2 + (f.y - 1.2) * k;
    const rr = (Rr - 0.25) * Math.sqrt(rand(22, i)), an = rand(23, i) * 6.28;
    tmp.position.set(Math.cos(an) * rr, y, Math.sin(an) * rr * 0.9);
    tmp.scale.setScalar(smooth(u / 0.15) * 0.09 * (1 - smooth((k - 0.85) / 0.15)));
    tmp.updateMatrix(); P.setMatrixAt(i, tmp.matrix);
    P.setColorAt(i, col.set(f.color).multiplyScalar(1.2));
  }
  P.instanceMatrix.needsUpdate = true; if (P.instanceColor) P.instanceColor.needsUpdate = true;
  FRACTIONS.forEach((f, i) => { trayMats[i].emissiveIntensity = 0.7 * smooth((u - 0.15 - (FRACTIONS.length - 1 - i) * 0.1) / 0.15); });
  return (
    <group>
      <mesh position={[0, H / 2, 0]} material={steel} castShadow receiveShadow><cylinderGeometry args={[Rr, Rr, H, 48, 1, true, Math.PI / 2, Math.PI]} /></mesh>
      <mesh position={[0, H / 2, 0]} material={front}><cylinderGeometry args={[Rr, Rr, H, 48, 1, true, -Math.PI / 2, Math.PI]} /></mesh>
      <mesh position={[0, H + 0.4, 0]} material={steel} castShadow><sphereGeometry args={[Rr, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      {FRACTIONS.map((f, i) => (
        <group key={f.name} position={[0, f.y, 0]}>
          <mesh material={trayMats[i]} receiveShadow><cylinderGeometry args={[Rr - 0.05, Rr - 0.05, 0.12, 40]} /></mesh>
          {/* side outlet pipe to the right */}
          <mesh position={[Rr + 1.6, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={pipe} castShadow><cylinderGeometry args={[0.14, 0.14, 3.2, 16]} /></mesh>
          <mesh position={[Rr + 3.3, 0, 0]} material={trayMats[i]}><sphereGeometry args={[0.26, 16, 12]} /></mesh>
        </group>
      ))}
      {/* furnace heating the crude oil, with the feed pipe into the column base */}
      <mesh position={[-4.2, 1.4, 0]} material={furnace} castShadow receiveShadow><boxGeometry args={[2.6, 2.8, 2.2]} /></mesh>
      <mesh position={[-4.2, 0.9, 1.11]} material={glow}><planeGeometry args={[1.6, 0.6]} /></mesh>
      <mesh position={[-2.2, 1.2, 0]} rotation={[0, 0, Math.PI / 2]} material={pipe} castShadow><cylinderGeometry args={[0.2, 0.2, 1.6, 16]} /></mesh>
      <primitive object={P} />
      <pointLight color="#FF8A3D" intensity={6 * smooth(u / 0.1)} distance={8} position={[-4.2, 1.2, 2]} />
    </group>
  );
};

// ---------------------------------------------------------------- paper chromatography

/**
 * Glass jar with a little solvent; a paper strip hangs from a rod and dips in. A pencil line holds an ink spot. u: the solvent front climbs
 * from the bottom to near the top, and each ink component travels its own share (`travel`) of the front's rise above the line.
 */
export const Chromatography: React.FC<{u: number; dark: boolean; colors: string[]; travel: number[]; ink?: string}> = ({u, dark, colors, travel, ink = '#15151E'}) => {
  const jar: VesselShape = useMemo(() => ({...vesselShape('beaker'), height: 1.5, inner: (y: number) => (y < 0.03 ? 0 : 0.37), outer: [V2(0.0001, 0), V2(0.38, 0), V2(0.39, 0.02), V2(0.39, 1.5), V2(0.4, 1.506), V2(0.378, 1.506), V2(0.378, 0.03), V2(0.0001, 0.03)]}), []);
  const glass = useGlass(dark);
  const jarGeo = useMemo(() => { const g = new THREE.LatheGeometry(jar.outer, 64); g.computeVertexNormals(); return g; }, [jar]);
  const solvent = useMemo(() => liquidMaterial('#D6EAF4', 0.08, dark), [dark]);
  const solventGeo = useMemo(() => liquidGeometry(jar, 0.032, 0.17), [jar]);
  const paper = useMemo(() => new THREE.MeshStandardMaterial({color: '#F7F5EE', roughness: 1, side: THREE.DoubleSide}), []);
  const wet = useMemo(() => new THREE.MeshStandardMaterial({color: '#DCE3E8', roughness: 0.9, transparent: true, opacity: 0.85, side: THREE.DoubleSide}), []);
  const pencil = useMemo(() => new THREE.MeshBasicMaterial({color: '#6B6F78'}), []);
  const rod = useMemo(() => MAT.metal('#B9C0CA'), []);
  const spots = useMemo(() => colors.map((c) => new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: 0.9})), [colors]);
  const inkMat = useMemo(() => new THREE.MeshBasicMaterial({color: ink, transparent: true}), [ink]);
  const W = 0.3, y0 = 0.08, y1 = 1.55, lineY = 0.36, zP = 0.0;
  const front = lerp(0.17, 1.38, smooth(u));
  const rise = Math.max(0, front - lineY);
  const sep = clamp(rise / 0.35); // the spot only splits once the solvent has passed it and climbed a little
  inkMat.opacity = 1 - sep;
  return (
    <group>
      <mesh geometry={jarGeo} material={glass.body} renderOrder={2} castShadow />
      <mesh geometry={jarGeo} material={glass.rim} renderOrder={3} />
      <mesh geometry={solventGeo} material={solvent} renderOrder={1} />
      <mesh position={[0, y1 + 0.02, 0]} rotation={[0, 0, Math.PI / 2]} material={rod} castShadow><cylinderGeometry args={[0.012, 0.012, 1.0, 10]} /></mesh>
      <mesh position={[0, (y0 + y1) / 2, zP]} material={paper} castShadow><planeGeometry args={[W, y1 - y0]} /></mesh>
      <mesh position={[0, (y0 + front) / 2, zP + 0.002]} material={wet}><planeGeometry args={[W, front - y0]} /></mesh>
      <mesh position={[0, lineY - 0.03, zP + 0.003]} material={pencil}><planeGeometry args={[W * 0.9, 0.006]} /></mesh>
      <mesh position={[0, lineY, zP + 0.004]} material={inkMat}><circleGeometry args={[0.03, 20]} /></mesh>
      {colors.map((c, i) => (
        <mesh key={c + i} position={[0, lineY + rise * (travel[i] ?? 0.5), zP + 0.004 + i * 0.0005]} scale={[1, 1 + 1.4 * sep * (travel[i] ?? 0.5), 1]} material={spots[i]}>
          <circleGeometry args={[0.022 + 0.008 * sep, 24]} />
        </mesh>
      ))}
      {[0, 1].map((i) => <mesh key={i} position={[0, front, zP + 0.003 + i * 0.0001]} material={pencil} visible={false}><planeGeometry args={[W, 0.002]} /></mesh>)}
    </group>
  );
};

// ---------------------------------------------------------------- separating funnel

/** Inner radius of the separating funnel at height y (local); the stem joins the body at y = 1.55. */
function funnelInner(y: number): number {
  if (y < 1.55) return 0.016;
  if (y < 2.3) return 0.02 + 0.3 * Math.sin(((y - 1.55) / 0.75) * (Math.PI / 2));
  if (y < 2.75) return 0.32 - 0.26 * ((y - 2.3) / 0.45);
  return 0.06;
}
function funnelVolumeTo(y: number): number { let v = 0; for (let h = 1.55; h < y; h += 0.005) v += Math.PI * funnelInner(h) ** 2 * 0.005; return v; }
function funnelHeightFor(vol: number): number { let v = 0, h = 1.55; while (v < vol && h < 2.9) { v += Math.PI * funnelInner(h) ** 2 * 0.005; h += 0.005; } return h; }

/**
 * Separating funnel in a ring stand over a beaker. `mixed` 0..1 shows the shaken mixture before the layers form (1 = fully mixed).
 * u: 0 = closed, full; draining runs while u < 1 and the tap is open; the lower layer drains to `leave` of its volume.
 */
export const SeparatingFunnel: React.FC<{u: number; open: number; t: number; dark: boolean; lower: string; upper: string; mixed: number; leave?: number; lowerFrac?: number}> = ({u, open, t, dark, lower, upper, mixed, leave = 0.04, lowerFrac = 0.8}) => {
  const glass = useGlass(dark);
  const outer = useMemo(() => {
    const p: THREE.Vector2[] = [V2(0.024, 1.15), V2(0.024, 1.55)];
    for (let y = 1.56; y <= 2.9; y += 0.03) p.push(V2(funnelInner(y) + 0.012, y));
    p.push(V2(0.085, 2.92), V2(0.06, 2.92));
    const g = new THREE.LatheGeometry(p, 56); g.computeVertexNormals(); return g;
  }, []);
  const total = funnelVolumeTo(2.42);
  const vLow0 = total * lowerFrac, vUp = total - vLow0;
  const vLow = vLow0 * (1 - (1 - leave) * smooth(u));
  const yLow = funnelHeightFor(vLow), yUp = funnelHeightFor(vLow + vUp);
  const shape: VesselShape = useMemo(() => ({height: 2.9, wall: 0.01, base: 1.55, inner: (y: number) => funnelInner(y) - 0.004, outer: []}), []);
  const lowGeo = useGeometry(() => liquidGeometry(shape, 1.555, Math.max(1.56, yLow)), [shape, yLow]);
  const upGeo = useGeometry(() => liquidGeometry(shape, Math.max(1.56, yLow), Math.max(1.565, yUp)), [shape, yLow, yUp]);
  const mixGeo = useGeometry(() => liquidGeometry(shape, 1.555, Math.max(1.565, yUp)), [shape, yUp]);
  const lowMat = useMemo(() => liquidMaterial(lower, 0.22, dark), [lower, dark]);
  const upMat = useMemo(() => liquidMaterial(upper, 0.5, dark), [upper, dark]);
  const mixMat = useMemo(() => liquidMaterial('#E2CB7A', 0.6, dark), [dark]);
  mixMat.opacity = 0.7 * mixed; lowMat.opacity = 0.4 * (1 - mixed) + 0.02; upMat.opacity = 0.62 * (1 - mixed) + 0.02;
  lowMat.depthWrite = false; upMat.depthWrite = false; mixMat.depthWrite = false;
  const stopcock = useMemo(() => MAT.plastic('#E9EEF3', 0.3), []);
  const ring = useMemo(() => MAT.metal('#3A3F48'), []);
  const stream = useMemo(() => liquidMaterial(lower, 0.3, dark), [lower, dark]);
  const flowing = open > 0.5 && u < 0.999;
  const beakerFill = 0.04 + 0.34 * smooth(u);
  return (
    <group>
      <ClampStand h={2.05} reach={0.0} />
      <mesh position={[0, 2.05, 0]} rotation={[Math.PI / 2, 0, 0]} material={ring} castShadow><torusGeometry args={[0.22, 0.016, 8, 32]} /></mesh>
      <mesh position={[-0.08, 2.05, 0]} rotation={[0, 0, Math.PI / 2]} material={ring}><cylinderGeometry args={[0.01, 0.01, 0.16, 8]} /></mesh>
      <mesh geometry={outer} material={glass.body} renderOrder={2} castShadow />
      <mesh geometry={outer} material={glass.rim} renderOrder={3} />
      {mixed > 0.01 ? <mesh geometry={mixGeo} material={mixMat} renderOrder={1.1} /> : null}
      {mixed < 0.99 ? <><mesh geometry={lowGeo} material={lowMat} renderOrder={1} /><mesh geometry={upGeo} material={upMat} renderOrder={1.05} /></> : null}
      <mesh position={[0, 1.42, 0]} rotation={[0, 0, Math.PI / 2]} material={stopcock} castShadow><cylinderGeometry args={[0.035, 0.035, 0.14, 16]} /></mesh>
      <mesh position={[0.09, 1.42, 0]} rotation={[open * (Math.PI / 2), 0, 0]} material={stopcock} castShadow><boxGeometry args={[0.03, 0.14, 0.03]} /></mesh>
      {flowing ? <mesh position={[0, (1.15 + 0.05 + beakerFill * 0.7) / 2, 0]} material={stream}><cylinderGeometry args={[0.009, 0.007, 1.15 - (0.05 + beakerFill * 0.7), 8]} /></mesh> : null}
      <group position={[0, 0, 0]}>
        <Vessel kind="beaker" dark={dark} color={lower} turbidity={0.2} fill={beakerFill} />
      </group>
      {void t}
    </group>
  );
};

// ---------------------------------------------------------------- sublimation

/**
 * China dish of sand + camphor on a tripod over a burner, under an inverted glass funnel with a cotton plug. u: camphor leaves the dish
 * as vapour (never melting), rises, and deposits as white crystals on the cool inner wall of the funnel.
 */
export const Sublimation: React.FC<{u: number; heat: number; t: number; dark: boolean}> = ({u, heat, t, dark}) => {
  const glass = useGlass(dark);
  const china = useMemo(() => new THREE.MeshStandardMaterial({color: '#F4F2EC', roughness: 0.35, side: THREE.DoubleSide}), []);
  const dishGeo = useMemo(() => { const g = new THREE.SphereGeometry(0.62, 48, 12, 0, Math.PI * 2, Math.PI * 0.66, Math.PI * 0.34); g.translate(0, 0.62, 0); return g; }, []);
  const funnelGeo = useMemo(() => {
    const p = [V2(0.5, 0), V2(0.035, 0.68), V2(0.035, 1.25), V2(0.045, 1.25)];
    const g = new THREE.LatheGeometry(p, 56); g.computeVertexNormals(); return g;
  }, []);
  const cotton = useMemo(() => new THREE.MeshStandardMaterial({color: '#FFFFFF', roughness: 1}), []);
  const sand = useMemo(() => new THREE.MeshStandardMaterial({color: '#C9A66B', roughness: 1}), []);
  const camphor = useMemo(() => new THREE.MeshStandardMaterial({color: '#FBFBF7', roughness: 0.4, emissive: '#FFFFFF', emissiveIntensity: 0.05}), []);
  const vap = useMemo(() => new THREE.MeshBasicMaterial({color: dark ? '#FFFFFF' : '#C3D2E3', transparent: true, opacity: dark ? 0.35 : 0.7, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, toneMapped: false}), [dark]);
  const dep = useMemo(() => new THREE.MeshPhysicalMaterial({color: '#FFFFFF', roughness: 0.2, clearcoat: 1, emissive: '#FFFFFF', emissiveIntensity: 0.08}), []);
  const ico = useMemo(() => new THREE.IcosahedronGeometry(1, 0), []);
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const sph = useMemo(() => new THREE.SphereGeometry(1, 8, 6), []);
  const NS = 220, NC = 160, NV = 90, ND = 260;
  const S = useInstanced(ico, sand, NS), C = useInstanced(box, camphor, NC), Vp = useInstanced(sph, vap, NV), Dp = useInstanced(box, dep, ND);
  const dishY = 1.62;
  for (let i = 0; i < NS; i++) {
    const rr = 0.32 * Math.sqrt(rand(31, i)), an = rand(32, i) * 6.28;
    tmp.position.set(Math.cos(an) * rr, dishY + 0.03 + 0.04 * rand(33, i) * (1 - rr / 0.32), Math.sin(an) * rr); tmp.rotation.set(an, an, 0);
    tmp.scale.setScalar(0.012 + 0.006 * rand(34, i)); tmp.updateMatrix(); S.setMatrixAt(i, tmp.matrix);
  }
  S.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < NC; i++) {
    const gone = smooth((u - rand(35, i) * 0.8) / 0.2);
    const rr = 0.3 * Math.sqrt(rand(36, i)), an = rand(37, i) * 6.28;
    tmp.position.set(Math.cos(an) * rr, dishY + 0.06 + 0.04 * rand(38, i), Math.sin(an) * rr); tmp.rotation.set(an * 2, an, 0.3);
    tmp.scale.setScalar((0.018 + 0.01 * rand(39, i)) * (1 - gone)); tmp.updateMatrix(); C.setMatrixAt(i, tmp.matrix);
  }
  C.instanceMatrix.needsUpdate = true;
  const active = heat * (u > 0 && u < 1 ? 1 : 0.2) * smooth(u / 0.08);
  for (let i = 0; i < NV; i++) {
    const per = 1.8, k = (((t + rand(41, i) * per) % per) / per);
    const an = rand(42, i) * 6.28, y = dishY + 0.08 + 0.55 * k;
    const coneR = 0.5 * (1 - (y - (dishY + 0.02)) / 0.68);
    const rr = coneR * (0.2 + 0.75 * k) * rand(43, i);
    tmp.position.set(Math.cos(an) * rr, y, Math.sin(an) * rr); tmp.rotation.set(0, 0, 0);
    tmp.scale.setScalar(active * 0.03 * (0.5 + k)); tmp.updateMatrix(); Vp.setMatrixAt(i, tmp.matrix);
  }
  Vp.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < ND; i++) {
    const g = smooth((u - 0.1 - rand(44, i) * 0.75) / 0.15);
    const h = 0.08 + 0.55 * rand(45, i), an = rand(46, i) * 6.28;
    const r = 0.5 * (1 - h / 0.68) - 0.012;
    tmp.position.set(Math.cos(an) * r, dishY + 0.02 + h, Math.sin(an) * r); tmp.rotation.set(an, an * 1.3, 0.4);
    tmp.scale.setScalar((0.012 + 0.012 * rand(47, i)) * g); tmp.updateMatrix(); Dp.setMatrixAt(i, tmp.matrix);
  }
  Dp.instanceMatrix.needsUpdate = true;
  return (
    <group>
      <Burner on={heat} t={t} flameH={0.38} />
      <Tripod h={1.45} />
      <mesh geometry={dishGeo} position={[0, 1.47, 0]} material={china} castShadow receiveShadow />
      <primitive object={S} />
      <primitive object={C} />
      <group position={[0, dishY + 0.02, 0]}>
        <mesh geometry={funnelGeo} material={glass.body} renderOrder={2} />
        <mesh geometry={funnelGeo} material={glass.rim} renderOrder={3} />
        {[0, 1, 2, 3].map((i) => <mesh key={i} position={[(rand(51, i) - 0.5) * 0.04, 1.27 + i * 0.025, (rand(52, i) - 0.5) * 0.04]} material={cotton}><sphereGeometry args={[0.04, 12, 10]} /></mesh>)}
      </group>
      <primitive object={Vp} />
      <primitive object={Dp} />
    </group>
  );
};

/** Paper band printed with a word, for marking things inside a 3D set (sentence case is the caller's job). */
export const Tag: React.FC<{text: string; w?: number}> = ({text, w = 0.6}) => {
  const tex = useTextTexture(text, '#FFFFFF', '#1D2333', 512, 128);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({map: tex, toneMapped: false}), [tex]);
  return <mesh material={mat}><planeGeometry args={[w, w / 4]} /></mesh>;
};

void fresnelMaterial;
