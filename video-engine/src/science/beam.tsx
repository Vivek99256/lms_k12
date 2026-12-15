// A light beam (laser) travelling along +x. Its path is visible ONLY where something scatters it: inside a vessel in proportion to the
// medium's scatter (with the particles there glinting, see particles.tsx), faint glints where it crosses glass walls, and a spot where it
// lands. In clean air and in a true solution nothing is drawn: that invisibility is the scientific point, so it is never faked.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {V3} from './types.ts';

/** Soft glowing tube: bright along the axis face-on, fading to the edges. */
function glowMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {uColor: {value: new THREE.Color(color)}, uI: {value: 1}},
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uI; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(uColor * f * uI, f * uI); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
}

import {type BeamSegment} from './beamMath.ts';
export {beamSegments, type BeamSegment} from './beamMath.ts';

export const Beam: React.FC<{from: V3; xEnd: number; segments: BeamSegment[]; on: number; color?: string; t: number; walls: number[]}> = ({from, xEnd, segments, on, color = '#FF3B2F', t, walls}) => {
  // one material pair per segment: each segment has its own brightness
  const mats = useMemo(() => Array.from({length: 8}, () => ({core: glowMaterial(color), halo: glowMaterial(color)})), [color]);
  const spot = useMemo(() => glowMaterial(color), [color]);
  const glint = useMemo(() => glowMaterial('#FFB3A8'), []);
  if (on <= 0) return null;
  const [, y, z] = from;
  spot.uniforms.uI.value = 0.5 * on;
  const flick = 0.94 + 0.06 * Math.sin(t * 37) * Math.sin(t * 13);
  return (
    <group>
      {segments.filter((s) => s.scatter > 0).map((s, i) => {
        const L = s.x1 - s.x0, cx = (s.x0 + s.x1) / 2;
        const {core, halo} = mats[i % mats.length];
        core.uniforms.uI.value = on * flick * (1.1 + 1.6 * s.scatter);
        halo.uniforms.uI.value = on * flick * 0.7 * s.scatter;
        return (
          <group key={i} position={[cx, y, z]} rotation={[0, 0, Math.PI / 2]}>
            <mesh material={core} renderOrder={4}><cylinderGeometry args={[0.006 + 0.004 * s.scatter, 0.006 + 0.004 * s.scatter, L, 16, 1, true]} /></mesh>
            <mesh material={halo} renderOrder={4}><cylinderGeometry args={[0.03 + 0.025 * s.scatter, 0.03 + 0.025 * s.scatter, L, 20, 1, true]} /></mesh>
          </group>
        );
      })}
      {/* glass walls the beam crosses scatter a little light: small glints */}
      {walls.map((x, i) => (
        <mesh key={'g' + i} position={[x, y, z]} material={glint} renderOrder={5}><sphereGeometry args={[0.012 * on, 12, 8]} /></mesh>
      ))}
      {/* the spot where the beam lands, and the laser aperture */}
      <mesh position={[xEnd - 0.004, y, z]} rotation={[0, -Math.PI / 2, 0]} renderOrder={5}>
        <circleGeometry args={[0.018, 24]} /><meshBasicMaterial color={color} toneMapped={false} transparent opacity={on} />
      </mesh>
      <mesh position={[xEnd - 0.006, y, z]} material={spot} renderOrder={5}><sphereGeometry args={[0.05, 16, 12]} /></mesh>
      <mesh position={[from[0], y, z]} renderOrder={5}><sphereGeometry args={[0.008, 12, 8]} /><meshBasicMaterial color={'#FFD0C8'} toneMapped={false} /></mesh>
    </group>
  );
};
