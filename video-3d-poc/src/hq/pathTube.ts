// Dynamic tube along a path with a per-ring radius profile. Used for the procedural biceps/triceps (volume-preserving bellies),
// their tendons and the motor nerve, so they follow the bones every frame.
import * as THREE from 'three';

export class PathTube {
  readonly geometry = new THREE.BufferGeometry();
  readonly mesh: THREE.Mesh;
  private pos: Float32Array; private uv: Float32Array;
  private samples: THREE.Vector3[];
  constructor(readonly rings: number, readonly seg: number, material: THREE.Material) {
    this.pos = new Float32Array(rings * seg * 3 + 6); this.uv = new Float32Array(rings * seg * 2 + 4);
    const idx: number[] = [];
    for (let i = 0; i < rings - 1; i++) for (let k = 0; k < seg; k++) {
      const a = i * seg + k, b = i * seg + ((k + 1) % seg), c = (i + 1) * seg + ((k + 1) % seg), d = (i + 1) * seg + k;
      idx.push(a, d, b, b, d, c);
    }
    const capA = rings * seg, capB = rings * seg + 1; // two cap centre vertices close the ends
    for (let k = 0; k < seg; k++) { idx.push(capA, k, (k + 1) % seg); idx.push(capB, (rings - 1) * seg + ((k + 1) % seg), (rings - 1) * seg + k); }
    this.geometry.setIndex(idx);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    this.mesh = new THREE.Mesh(this.geometry, material); this.mesh.frustumCulled = false;
    this.samples = Array.from({length: rings}, () => new THREE.Vector3());
  }
  /** pts: control points (>=2); radius(t) with t in 0..1; ref: preferred "up" so the cross-section keeps a stable orientation. */
  update(pts: THREE.Vector3[], radius: (t: number) => number, ref: THREE.Vector3, vLen = 0.12, uRep = 2, ellipse = 0.88): THREE.Vector3[] {
    const curve = pts.length === 2 ? new THREE.LineCurve3(pts[0], pts[1]) : new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const n = this.rings, seg = this.seg;
    for (let i = 0; i < n; i++) this.samples[i].copy(curve.getPoint(i / (n - 1)));
    const len = curve.getLength();
    const t = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3(), tmp = new THREE.Vector3();
    n1.copy(ref);
    for (let i = 0; i < n; i++) {
      t.copy(this.samples[Math.min(i + 1, n - 1)]).sub(this.samples[Math.max(i - 1, 0)]).normalize();
      n1.addScaledVector(t, -t.dot(n1)).normalize(); // parallel transport keeps the frame from twisting
      n2.crossVectors(t, n1).normalize();
      const r = radius(i / (n - 1));
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2; const c = Math.cos(a) * r * ellipse, s = Math.sin(a) * r;
        tmp.copy(this.samples[i]).addScaledVector(n1, c).addScaledVector(n2, s);
        const o = (i * seg + k) * 3; this.pos[o] = tmp.x; this.pos[o + 1] = tmp.y; this.pos[o + 2] = tmp.z;
        this.uv[(i * seg + k) * 2] = (k / seg) * uRep; this.uv[(i * seg + k) * 2 + 1] = (i / (n - 1)) * (len / vLen);
      }
    }
    const A = rings3(this.pos, n * seg); const s0 = this.samples[0], s1 = this.samples[n - 1];
    this.pos[A] = s0.x; this.pos[A + 1] = s0.y; this.pos[A + 2] = s0.z; this.pos[A + 3] = s1.x; this.pos[A + 4] = s1.y; this.pos[A + 5] = s1.z;
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    this.geometry.computeVertexNormals(); this.geometry.computeBoundingSphere();
    return this.samples;
  }
}
const rings3 = (_p: Float32Array, count: number) => count * 3;

/** Smooth bell profile: tendon radius at both ends, `peak` position of the belly's widest point. */
export const bellyProfile = (rEnd: number, rMax: number, peak = 0.45, sharp = 1.15) => {
  const k = Math.log(0.5) / Math.log(peak);
  return (t: number) => rEnd + (rMax - rEnd) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, k))), sharp);
};
