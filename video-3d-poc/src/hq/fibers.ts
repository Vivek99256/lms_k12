// A bundle of skeletal-muscle fibres (long unbranched cylinders, several nuclei, light/dark striations) for the close-up.
import * as THREE from 'three';

function bandTexture(): THREE.CanvasTexture {
  const w = 64, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  // one sarcomere: dark A band, light I band, thin Z line. Texture repeats along the fibre.
  const A = '#9c2a2e', I = '#e6a49a';
  g.fillStyle = I; g.fillRect(0, 0, w, h);
  g.fillStyle = A; g.fillRect(0, h * 0.2, w, h * 0.6);
  const grad = g.createLinearGradient(0, h * 0.2, 0, h * 0.8); grad.addColorStop(0, 'rgba(255,255,255,0.0)'); grad.addColorStop(0.5, 'rgba(255,200,190,0.28)'); grad.addColorStop(1, 'rgba(255,255,255,0.0)');
  g.fillStyle = grad; g.fillRect(0, h * 0.2, w, h * 0.6); // lighter H zone in the middle of the A band
  g.fillStyle = 'rgba(70,10,15,0.65)'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); // Z lines
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export type FiberBundle = {group: THREE.Group; fibreMat: THREE.MeshPhysicalMaterial; nucleiMat: THREE.MeshStandardMaterial; sheathMat: THREE.MeshPhysicalMaterial; length: number; radius: number};

export function createFiberBundle(length = 0.2): FiberBundle {
  const group = new THREE.Group();
  const tex = bandTexture(); tex.repeat.set(1, length / 0.0042);
  const fibreMat = new THREE.MeshPhysicalMaterial({map: tex, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4, transparent: true});
  const nucleiMat = new THREE.MeshStandardMaterial({color: '#6a4aa8', roughness: 0.5, emissive: '#6a4aa8', emissiveIntensity: 0.15, transparent: true});
  const sheathMat = new THREE.MeshPhysicalMaterial({color: '#f3dcd2', transparent: true, opacity: 0.0, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false});
  const rf = 0.0068; const placements: [number, number][] = [[0, 0]];
  for (const [ring, count] of [[1, 6], [2, 12]] as const) for (let i = 0; i < count; i++) { const a = (i / count) * Math.PI * 2 + ring * 0.3; placements.push([Math.cos(a) * rf * 2.05 * ring, Math.sin(a) * rf * 2.05 * ring]); }
  const geo = new THREE.CylinderGeometry(rf, rf, length, 20, 1, false);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const nuc = new THREE.SphereGeometry(1, 14, 10);
  const nucleiList: THREE.Matrix4[] = [];
  placements.forEach(([x, z], i) => {
    const m = new THREE.Mesh(geo, fibreMat); m.position.set(x, 0, z); group.add(m);
    for (let k = 0; k < 6; k++) { // nuclei sit just under the surface (peripheral), spread along the fibre
      const y = (rnd() - 0.5) * length * 0.9, a = rnd() * Math.PI * 2;
      const mat4 = new THREE.Matrix4().compose(new THREE.Vector3(x + Math.cos(a) * rf * 0.93, y, z + Math.sin(a) * rf * 0.93), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0)), new THREE.Vector3(0.0016, 0.0058, 0.0027));
      nucleiList.push(mat4);
    }
    void i;
  });
  const inst = new THREE.InstancedMesh(nuc, nucleiMat, nucleiList.length); nucleiList.forEach((m, i) => inst.setMatrixAt(i, m)); inst.frustumCulled = false; group.add(inst);
  const sheath = new THREE.Mesh(new THREE.CylinderGeometry(rf * 5.4, rf * 5.4, length, 32, 1, true), sheathMat); group.add(sheath);
  return {group, fibreMat, nucleiMat, sheathMat, length, radius: rf * 5};
}
