// "Voluntary movement" sample world: student at a lab bench lifts a glass; X-ray view shows bones, biceps/triceps, tendon,
// muscle fibres and the motor nerve. Everything animates from one function of the frame number.
import * as THREE from 'three';
import {clone as cloneSkinned} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {loadGltf} from './useGltf';
import {staticFile} from 'remotion';
import {RGBELoader} from 'three/examples/jsm/loaders/RGBELoader.js';
import {attachRigid, anchorPoint, makeRig, poseRightArm, modelMatrix, type Anchor, type Rig} from './rig';
import {PathTube, bellyProfile} from './pathTube';
import {createFiberBundle, type FiberBundle} from './fibers';

export type Assets = {
  student: Awaited<ReturnType<typeof loadGltf>>; ual: Awaited<ReturnType<typeof loadGltf>>; arm: Awaited<ReturnType<typeof loadGltf>>;
  room: Awaited<ReturnType<typeof loadGltf>>; glass: Awaited<ReturnType<typeof loadGltf>>;
  anchors: Record<string, Anchor>; env: THREE.DataTexture; tex: Record<string, THREE.Texture>;
};

export async function loadAssets(): Promise<Assets> {
  const tl = new THREE.TextureLoader();
  const texNames: [string, boolean][] = [['muscle_albedo', true], ['muscle_normal', false], ['tendon_albedo', true], ['tendon_normal', false]];
  const [student, ual, arm, room, glass, anchors, env, texs] = await Promise.all([
    loadGltf('hq/char/student.glb'), loadGltf('hq/anim/UAL1_Standard.glb'), loadGltf('hq/anatomy/arm.glb'), loadGltf('hq/env/classroom.glb'), loadGltf('hq/env/glass.glb'),
    fetch(staticFile('hq/anatomy/anchors.json')).then((r) => r.json()) as Promise<Record<string, Anchor>>,
    new RGBELoader().loadAsync(staticFile('hq/env/small_empty_room_1_hdri.hdr')),
    Promise.all(texNames.map(([n, srgb]) => tl.loadAsync(staticFile(`hq/tex/${n}.png`)).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return [n, t] as const; }))),
  ]);
  env.mapping = THREE.EquirectangularReflectionMapping;
  return {student, ual, arm, room, glass, anchors, env, tex: Object.fromEntries(texs)};
}

// ---------- animation helpers ----------
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const ramp = (f: number, a: number, b: number) => smooth((f - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Piecewise smooth interpolation through [frame, value] keys. */
export function keys(f: number, k: [number, number][]): number {
  if (f <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++) if (f <= k[i + 1][0]) return lerp(k[i][1], k[i + 1][1], smooth((f - k[i][0]) / (k[i + 1][0] - k[i][0])));
  return k[k.length - 1][1];
}
type V3 = [number, number, number];
export type CamKey = {f: number; pos: V3; look: V3; fov: number};
export function cameraAt(f: number, ks: CamKey[]): {pos: THREE.Vector3; look: THREE.Vector3; fov: number} {
  let i = 0; while (i < ks.length - 2 && f > ks[i + 1].f) i++;
  const a = ks[i], b = ks[Math.min(i + 1, ks.length - 1)];
  const t = b.f === a.f ? 1 : smooth((f - a.f) / (b.f - a.f));
  const l = (x: V3, y: V3) => new THREE.Vector3(lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t));
  return {pos: l(a.pos, b.pos), look: l(a.look, b.look), fov: lerp(a.fov, b.fov, t)};
}

export type Beats = {lift: number; skeletal: number; attached: number; fibres: number; nuclei: number; striations: number; axon: number; terminals: number; muscles: number; end: number};

export type World = {
  root: THREE.Group; rig: Rig; update: (f: number) => void;
  cam: {pos: THREE.Vector3; look: THREE.Vector3; fov: number};
  labelPoints: Record<string, THREE.Vector3>;  // world-space anchors for on-screen labels
  state: {flex: number; xray: number; act: number};
  debug: {glass?: [number, number, number, number]};
};

const FLEX_KEYS = (b: Beats): [number, number][] => [
  [0, 1.2], [b.lift - 4, 1.2], [b.lift + 84, 2.25], [b.lift + 108, 2.25],           // lift the glass
  [b.lift + 118, 2.25], [b.skeletal - 22, 1.3],                                     // relax (lower) while the body fades to X-ray
  [b.skeletal, 1.3], [b.attached + 40, 2.5], [b.striations - 20, 2.5],              // contraction: biceps pulls the forearm up
  [b.striations + 28, 1.5], [b.terminals + 8, 1.5], [b.muscles + 26, 2.5], [b.end + 60, 2.5], // relax, then nerve signal triggers contraction
];

export const CAMERA_KEYS = (b: Beats): CamKey[] => [
  {f: 0, pos: [-2.7, 1.55, 2.5], look: [0.0, 1.02, 0.25], fov: 30},
  {f: b.lift + 60, pos: [-1.55, 1.3, 1.75], look: [-0.12, 1.0, 0.3], fov: 30},
  {f: b.skeletal - 30, pos: [-1.3, 1.22, 1.5], look: [-0.14, 1.0, 0.3], fov: 30},
  {f: b.skeletal + 40, pos: [-0.62, 1.12, 0.95], look: [-0.19, 1.0, 0.245], fov: 30},
  {f: b.fibres - 30, pos: [-0.52, 1.14, 0.88], look: [-0.19, 1.03, 0.165], fov: 30},
  {f: b.fibres + 40, pos: [-0.32, 1.1, 0.62], look: [-0.18, 1.05, 0.085], fov: 30},
  {f: b.striations + 30, pos: [-0.30, 1.08, 0.56], look: [-0.18, 1.05, 0.065], fov: 30},
  {f: b.striations + 70, pos: [-0.62, 1.12, 0.95], look: [-0.19, 1.0, 0.245], fov: 30},
  {f: b.muscles + 10, pos: [-0.7, 1.18, 1.1], look: [-0.19, 1.02, 0.245], fov: 30},
  {f: b.end - 10, pos: [-1.6, 1.4, 1.9], look: [-0.05, 1.02, 0.3], fov: 30},
  {f: b.end + 60, pos: [-1.9, 1.45, 2.1], look: [-0.05, 1.05, 0.3], fov: 30},
];

export function buildWorld(A: Assets, beats: Beats): World {
  const root = new THREE.Group();
  const labelPoints: Record<string, THREE.Vector3> = {};
  // ---- room ----
  const room = A.room.scene.clone(true);
  room.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.receiveShadow = true; m.castShadow = !/floor|wall_|wainscot|sky/.test(m.name); } });
  root.add(room);
  const benchStuff: THREE.Object3D[] = []; room.traverse((o) => { if (/^(bench|prop_|notebook|ruler|stool)/.test(o.name)) benchStuff.push(o); });
  // ---- character ----
  const charGroup = new THREE.Group(); charGroup.scale.setScalar(0.82); root.add(charGroup);
  const model = cloneSkinned(A.student.scene); charGroup.add(model);
  const bodyMats: THREE.MeshStandardMaterial[] = [];
  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; const mat = (m.material as THREE.MeshStandardMaterial).clone(); m.material = mat; bodyMats.push(mat); } });
  root.updateMatrixWorld(true);
  const rig = makeRig(model);
  const mixer = new THREE.AnimationMixer(model);
  const idle = A.ual.animations.find((a) => a.name === 'Idle_Loop')!; mixer.clipAction(idle).play();
  // ---- anatomy: rigid pieces follow their bones ----
  const anatomy = A.arm.scene.clone(true); const rigid: THREE.Object3D[] = [];
  for (const child of [...anatomy.children]) {
    const bone = child.name.split('__')[1]; if (!bone || !rig.bones[bone]) continue;
    child.updateMatrix(); attachRigid(rig, bone, child); rigid.push(child);
    child.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.frustumCulled = false; const mm = m.material as THREE.MeshStandardMaterial; mm.envMapIntensity = 0.9; } });
  }
  // ---- procedural muscles ----
  const muscleMat = new THREE.MeshPhysicalMaterial({map: A.tex.muscle_albedo, normalMap: A.tex.muscle_normal, roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.35, emissive: new THREE.Color('#ff3b1f'), emissiveIntensity: 0, transparent: true});
  const tendonMat = new THREE.MeshPhysicalMaterial({map: A.tex.tendon_albedo, normalMap: A.tex.tendon_normal, roughness: 0.28, clearcoat: 0.5, emissive: new THREE.Color('#ffe9b0'), emissiveIntensity: 0, transparent: true});
  const nerveMat = new THREE.MeshStandardMaterial({color: '#f1dc8a', roughness: 0.45, emissive: new THREE.Color('#ffd54a'), emissiveIntensity: 0.1});
  const biceps = new PathTube(30, 28, muscleMat), bTendon = new PathTube(12, 12, tendonMat);
  const triceps = new PathTube(30, 28, muscleMat), tTendon = new PathTube(12, 12, tendonMat);
  const oT1 = new PathTube(8, 10, tendonMat), oT2 = new PathTube(8, 10, tendonMat);
  const nerve = new PathTube(48, 10, nerveMat);
  const branches = [0, 1, 2].map(() => new PathTube(8, 8, nerveMat));
  const bulbMat = new THREE.MeshStandardMaterial({color: '#f6e7a1', roughness: 0.4, emissive: new THREE.Color('#ffd54a'), emissiveIntensity: 0.2});
  const bulbs = [0, 1, 2].map(() => new THREE.Mesh(new THREE.SphereGeometry(0.0062, 14, 10), bulbMat));
  const dyn: THREE.Object3D[] = [biceps.mesh, bTendon.mesh, triceps.mesh, tTendon.mesh, oT1.mesh, oT2.mesh, nerve.mesh, ...branches.map((b) => b.mesh), ...bulbs];
  dyn.forEach((o) => { o.frustumCulled = false; model.add(o); });
  // pulse
  const pulse = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 16, 12), new THREE.MeshBasicMaterial({color: '#fff6c2'}));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshBasicMaterial({color: '#ffd54a', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending}));
  const pLight = new THREE.PointLight('#ffd54a', 0, 0.35, 2);
  pulse.add(core, halo, pLight); model.add(pulse);
  const trail = [0, 1, 2, 3].map((i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0045 - i * 0.0006, 10, 8), new THREE.MeshBasicMaterial({color: '#ffd54a', transparent: true, opacity: 0.5 - i * 0.1, depthWrite: false, blending: THREE.AdditiveBlending})); model.add(m); return m; });
  // fibre bundle (close-up)
  const fib: FiberBundle = createFiberBundle(0.2); model.add(fib.group); fib.group.visible = false;
  // ---- glass in the hand ----
  const glass = A.glass.scene.clone(true); model.add(glass);
  glass.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const mat = (m.material as THREE.MeshStandardMaterial).clone(); mat.transparent = true; mat.depthWrite = false; mat.opacity = m.name.startsWith('water') ? 0.78 : 0.34; if (m.name.startsWith('water')) mat.color.set('#4aa3dc'); else mat.color.set('#e8f4ff'); mat.envMapIntensity = 1.6; mat.side = THREE.DoubleSide; m.material = mat; m.renderOrder = 5; } });
  // ---- lights / environment ----
  const env = A.env; root.userData.env = env;
  const key = new THREE.DirectionalLight('#fff1dc', 2.4); key.position.set(-2.2, 3.4, 2.8); key.target.position.set(0, 0.9, 0.2); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, {left: -2.2, right: 2.2, top: 2.2, bottom: -1.2, near: 0.5, far: 9}); key.shadow.camera.updateProjectionMatrix();
  const rim = new THREE.DirectionalLight('#ffe2b8', 1.8); rim.position.set(3.4, 2.4, -0.8); rim.target.position.set(0, 1, 0.2);
  const xKey = new THREE.SpotLight('#fff2e6', 0, 3, 0.7, 0.6, 1.2); xKey.position.set(-0.9, 1.7, 1.4); xKey.target.position.set(-0.14, 1.0, 0.3);
  const xRim = new THREE.PointLight('#5ab7ff', 0, 3, 1.6); xRim.position.set(0.5, 1.4, -0.5);
  root.add(key, key.target, rim, rim.target, xKey, xKey.target, xRim);
  // dark backdrop used by the X-ray view
  const back = new THREE.Mesh(new THREE.SphereGeometry(3.2, 32, 16), new THREE.MeshBasicMaterial({color: '#07111d', side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false})); back.position.set(-0.1, 1.0, 0.3); back.renderOrder = -10; root.add(back);

  const debug: World['debug'] = {};
  const cam = {pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30};
  const A_ = (n: string, out: THREE.Vector3) => anchorPoint(rig, A.anchors[n], out);
  const oB = new THREE.Vector3(), iB = new THREE.Vector3(), oT = new THREE.Vector3(), iT = new THREE.Vector3(), sh = new THREE.Vector3(), el = new THREE.Vector3();
  A_('bicepsOrigin', oB); A_('bicepsInsertion', iB); const D0b = oB.distanceTo(iB);
  A_('tricepsOrigin', oT); A_('tricepsInsertion', iT); const D0t = oT.distanceTo(iT);
  const LT_B = 0.05, LT_T = 0.04, RB0 = 0.033, RT0 = 0.028;
  const Lb0 = D0b - LT_B, Lt0 = D0t - LT_T;
  const state = {flex: 1.2, xray: 0, act: 0};
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), mid = new THREE.Vector3(), nTmp = new THREE.Vector3();
  const flexKeys = FLEX_KEYS(beats), camKeys = CAMERA_KEYS(beats);
  const ual = A.ual; void ual;

  const GRIP = {along: 0.05, palm: 0.012, axis: 0 as 0 | 1 | 2, sign: -1};
  const handM = new THREE.Matrix4(), hx = new THREE.Vector3(), hy = new THREE.Vector3(), hz = new THREE.Vector3(), hp = new THREE.Vector3();
  function placeGlass(f: number) {
    const g = debug.glass ? {along: debug.glass[0], palm: debug.glass[1], axis: Math.round(debug.glass[2]) as 0 | 1 | 2, sign: debug.glass[3]} : GRIP;
    modelMatrix(rig, rig.bones['hand_r'], handM); handM.extractBasis(hx, hy, hz); hp.setFromMatrixPosition(handM);
    const axes = [hx, hy, hz]; const along = hy.clone().normalize(); const palmN = axes[g.axis].clone().normalize().multiplyScalar(g.sign);
    const centre = hp.clone().addScaledVector(along, g.along).addScaledVector(palmN, g.palm);
    const drink = ramp(state.flex, 2.2, 2.5) * 0.55;               // tilt toward the face when the arm is fully flexed
    glass.rotation.set(-drink, 0, 0);
    glass.position.copy(centre).addScaledVector(new THREE.Vector3(0, 1, 0), -0.055 * Math.cos(drink)).addScaledVector(new THREE.Vector3(0, 0, 1), 0.055 * Math.sin(drink));
  }

  const awayFromHumerus = (a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3) => {
    mid.copy(a).add(b).multiplyScalar(0.5);
    const s = A_('shoulder', tmpA).clone(), e = A_('elbow', tmpB).clone(); const ax = e.clone().sub(s); const t = clamp(mid.clone().sub(s).dot(ax) / ax.lengthSq());
    const p = s.addScaledVector(ax, t); return out.copy(mid).sub(p).normalize();
  };

  function update(f: number) {
    state.flex = keys(f, flexKeys);
    const dflex = keys(f + 1, flexKeys) - keys(f - 1, flexKeys);
    state.act = clamp(dflex * 22) * 0.9 + (state.flex > 2.3 ? 0.35 : 0);
    // X-ray: body fades while the camera dives into the arm; returns near the end
    const x = ramp(f, beats.skeletal - 60, beats.skeletal - 8) * (1 - ramp(f, beats.muscles + 40, beats.muscles + 100));
    state.xray = x;
    // ---- skeleton pose ----
    mixer.setTime(f / 30);
    root.updateMatrixWorld(true);
    poseRightArm(rig, {swing: 0.22, out: 0.10, flex: state.flex, twist: -1.0});
    model.updateMatrixWorld(true);
    placeGlass(f);
    // ---- body ghosting ----
    for (const m of bodyMats) { m.transparent = x > 0.01; m.opacity = lerp(1, 0.07, x); m.depthWrite = x < 0.5; m.needsUpdate = false; }
    benchStuff.forEach((o) => { o.visible = x < 0.5; });
    rigid.forEach((o) => { o.visible = x > 0.01; });
    dyn.forEach((o) => { o.visible = x > 0.01; });
    // ---- biceps ----
    A_('bicepsOrigin', oB); A_('bicepsInsertion', iB); A_('tricepsOrigin', oT); A_('tricepsInsertion', iT);
    const bow = awayFromHumerus(oB, iB, nTmp.clone());
    const dir = iB.clone().sub(oB); const D = dir.length(); dir.normalize();
    const Lb = Math.max(0.06, D - LT_B); const E = oB.clone().addScaledVector(dir, Lb);
    const rMaxB = RB0 * Math.sqrt(Lb0 / Lb) * (1 + 0.10 * state.act);
    const midB = oB.clone().lerp(E, 0.5).addScaledVector(bow, 0.006);
    biceps.update([oB, midB, E], bellyProfile(0.0075, rMaxB, 0.46), bow, 0.12, 2, 0.9);
    bTendon.update([E, E.clone().lerp(iB, 0.5).addScaledVector(bow, 0.002), iB], () => 0.0048, bow, 0.05, 2, 0.6);
    const side = new THREE.Vector3().crossVectors(dir, bow).normalize();
    oT1.update([oB.clone().addScaledVector(side, 0.012).addScaledVector(bow, 0.004), oB.clone().lerp(E, 0.08).addScaledVector(side, 0.006)], () => 0.0036, bow, 0.05, 2, 1);
    oT2.update([oB.clone().addScaledVector(side, -0.012).addScaledVector(bow, 0.0), oB.clone().lerp(E, 0.08).addScaledVector(side, -0.006)], () => 0.0036, bow, 0.05, 2, 1);
    // ---- triceps (lengthens as the elbow flexes, thins) ----
    const bowT = awayFromHumerus(oT, iT, nTmp.clone());
    const dT = iT.clone().sub(oT); const DT = dT.length(); dT.normalize();
    const Lt = Math.max(0.06, DT - LT_T); const ET = oT.clone().addScaledVector(dT, Lt);
    const rMaxT = RT0 * Math.sqrt(Lt0 / Lt);
    triceps.update([oT, oT.clone().lerp(ET, 0.5).addScaledVector(bowT, 0.004), ET], bellyProfile(0.0075, rMaxT, 0.4), bowT, 0.12, 2, 0.9);
    tTendon.update([ET, iT], () => 0.0048, bowT, 0.05, 2, 0.6);
    // ---- activation glow ----
    const hl = ramp(f, beats.skeletal - 4, beats.skeletal + 14) * (1 - ramp(f, beats.attached + 40, beats.attached + 70));
    muscleMat.emissiveIntensity = 0.55 * state.act + 0.55 * hl * (0.6 + 0.4 * Math.sin(f / 5));
    tendonMat.emissiveIntensity = 0.5 * ramp(f, beats.attached - 4, beats.attached + 12) * (1 - ramp(f, beats.attached + 50, beats.attached + 80)) * (0.6 + 0.4 * Math.sin(f / 5));
    // ---- nerve + pulse ----
    const entryT = 0.34; const entry = oB.clone().lerp(E, entryT).addScaledVector(bow, rMaxB * 0.92);
    const nA = A_('nerveStart', new THREE.Vector3()), nM = A_('nerveMid', new THREE.Vector3());
    const nMid2 = nM.clone().lerp(entry, 0.55).addScaledVector(bow, 0.004);
    const npts = [nA, nM, nMid2, entry];
    const nr = (t: number) => 0.0036 * (1 - 0.35 * t);
    const samples = nerve.update(npts, nr, bow, 0.05, 2, 1);
    // terminals: three short branches ending in bulbs on the muscle surface
    branches.forEach((b, i) => {
      const along = entryT + (i - 1) * 0.1; const tip = oB.clone().lerp(E, along).addScaledVector(bow, rMaxB * 0.98).addScaledVector(side, (i - 1) * 0.0);
      b.update([entry, entry.clone().lerp(tip, 0.5).addScaledVector(side, (i - 1) * 0.004), tip], (t) => 0.0024 * (1 - 0.3 * t), bow, 0.04, 2, 1);
      bulbs[i].position.copy(tip);
    });
    const pT = keys(f, [[beats.axon - 8, 0], [beats.axon + 40, 1], [9999, 1]]);
    const idx = clamp(Math.floor(pT * (samples.length - 1)), 0, samples.length - 1);
    pulse.position.copy(samples[idx]);
    const pv = (f >= beats.axon - 8 && pT < 1) ? 1 : 0;
    pulse.visible = pv > 0 && x > 0.4;
    pLight.intensity = pv * 0.6;
    trail.forEach((t, i) => { const j = clamp(idx - (i + 1) * 3, 0, samples.length - 1); t.position.copy(samples[j]); t.visible = pulse.visible; });
    const arrive = ramp(f, beats.axon + 36, beats.terminals + 14) * (1 - ramp(f, beats.muscles + 40, beats.muscles + 70));
    bulbMat.emissiveIntensity = 0.25 + 1.6 * arrive; nerveMat.emissiveIntensity = 0.1 + 0.5 * (pv > 0 ? 1 : 0) + 0.3 * arrive;
    muscleMat.emissiveIntensity += 0.6 * arrive * (0.7 + 0.3 * Math.sin(f / 3));
    // ---- fibre close-up: belly fades, fibre bundle appears inside the biceps ----
    const fz = ramp(f, beats.fibres - 24, beats.fibres + 6) * (1 - ramp(f, beats.striations + 24, beats.striations + 56));
    fib.group.visible = fz > 0.01;
    const axis = E.clone().sub(oB).normalize(); const center = oB.clone().lerp(E, 0.5);
    fib.group.position.copy(center); fib.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    fib.fibreMat.opacity = fz; fib.nucleiMat.opacity = fz; fib.sheathMat.opacity = 0.16 * fz;
    muscleMat.opacity = 1 - 0.97 * fz;
    const nuc = ramp(f, beats.nuclei - 2, beats.nuclei + 14) * (1 - ramp(f, beats.nuclei + 40, beats.nuclei + 60));
    fib.nucleiMat.emissiveIntensity = 0.15 + 1.4 * nuc * (0.6 + 0.4 * Math.sin(f / 4));
    // ---- lighting for the two looks ----
    const sceneEnvI = lerp(1.0, 0.12, x);
    root.userData.envIntensity = sceneEnvI;
    key.intensity = lerp(2.4, 0.15, x); rim.intensity = lerp(1.8, 0.2, x);
    xKey.intensity = 90 * x; xRim.intensity = 14 * x;
    (back.material as THREE.MeshBasicMaterial).opacity = 0.96 * x;
    // ---- camera + label anchors ----
    Object.assign(cam, cameraAt(f, camKeys));
    cam.pos.x += Math.sin(f / 61) * 0.006; cam.pos.y += Math.cos(f / 83) * 0.004;
    const toWorld = (p: THREE.Vector3) => model.localToWorld(p.clone());
    labelPoints.biceps = toWorld(oB.clone().lerp(E, 0.55).addScaledVector(bow, rMaxB));
    labelPoints.tendon = toWorld(E.clone().lerp(iB, 0.5));
    labelPoints.bone = toWorld(A_('humerusAxisMid', new THREE.Vector3()).addScaledVector(bow, -0.03));
    labelPoints.nerve = toWorld(nM);
    labelPoints.fibre = toWorld(center.clone().addScaledVector(new THREE.Vector3(0.0, 0.0, 0.0), 0));
    labelPoints.glass = glass.getWorldPosition(new THREE.Vector3());
    void mid; void el; void sh;
  }
  root.userData.setEnv = (scene: THREE.Scene) => { scene.environment = env; };
  return {root, rig, update, cam, labelPoints, state, debug};
}
