// Shared look for the science style: a local reflection environment (no downloaded HDRI), glass, liquids and lab surfaces.
import React, {useLayoutEffect, useMemo} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

const envCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

/** Sets scene.environment to a PMREM of Three's procedural RoomEnvironment (reflections on glass and metal). `intensity` dims it for dark sets. */
export const Reflections: React.FC<{intensity: number}> = ({intensity}) => {
  const {gl, scene} = useThree();
  useLayoutEffect(() => {
    let tex = envCache.get(gl);
    if (!tex) {
      const pm = new THREE.PMREMGenerator(gl);
      tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
      envCache.set(gl, tex);
    }
    scene.environment = tex;
    scene.environmentIntensity = intensity;
  }, [gl, scene, intensity]);
  return null;
};

/** Fresnel rim: bright at grazing angles, clear face-on. This is what makes thin glass read as glass without a transmission pass. */
export function fresnelMaterial(color = '#FFFFFF', power = 2.6, strength = 0.9, blend: 'add' | 'ink' = 'add'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {uColor: {value: new THREE.Color(color)}, uPower: {value: power}, uStrength: {value: strength}},
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){
        // a ShaderMaterial does not apply the instance transform by itself: without this every instance draws at the origin
        #ifdef USE_INSTANCING
          vec4 p = instanceMatrix * vec4(position, 1.0); vec3 n = mat3(instanceMatrix) * normal;
        #else
          vec4 p = vec4(position, 1.0); vec3 n = normal;
        #endif
        vec4 mv = modelViewMatrix * p; vN = normalize(normalMatrix * n); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uPower; uniform float uStrength; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower) * uStrength; gl_FragColor = vec4(uColor * (BLEND_ADD ? f : 1.0), f); }`.replace('BLEND_ADD', blend === 'add' ? 'true' : 'false'),
    // 'ink' = a darker edge drawn over the background: in a lit room a bright additive rim vanishes against the wall
    transparent: true, depthWrite: false, blending: blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide,
  });
}

export function useGlass(dark: boolean) {
  return useMemo(() => ({
    body: new THREE.MeshPhysicalMaterial({color: dark ? '#F4FAFF' : '#E4F0FB', metalness: 0, roughness: 0.03, transparent: true, opacity: dark ? 0.1 : 0.22, clearcoat: 1, clearcoatRoughness: 0.02,
      specularIntensity: 1, envMapIntensity: dark ? 1.2 : 1.0, side: THREE.DoubleSide, depthWrite: false}),
    rim: dark ? fresnelMaterial('#9FB8D8', 2.4, 0.55) : fresnelMaterial('#2C4866', 1.8, 0.8, 'ink'),
  }), [dark]);
}

/** Liquid body: a coloured, partly see-through volume. turbidity 0 = clear, 1 = opaque (milky / muddy). */
export function liquidMaterial(color: string, turbidity: number, dark: boolean): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: 0.12, metalness: 0, transparent: true, opacity: Math.min(0.97, 0.16 + turbidity * (dark ? 0.8 : 0.95)), envMapIntensity: dark ? 0.6 : 0.55,
    // in a lit room strong reflections wash a coloured liquid out to pastel (muddy water read as milk, blood as pink)
    clearcoat: dark ? 0.6 : 0.3, depthWrite: turbidity > 0.85, side: THREE.FrontSide,
    // a turbid liquid glows a little in its own colour so it does not go black in a dark room (light scattered inside it)
    emissive: new THREE.Color(color), emissiveIntensity: dark ? 0.05 + turbidity * 0.12 : 0,
  });
}

export const MAT = {
  benchTop: () => new THREE.MeshStandardMaterial({color: '#2C3340', roughness: 0.55, metalness: 0.05}),
  benchWood: () => new THREE.MeshStandardMaterial({color: '#6B4F36', roughness: 0.7}),
  metal: (c = '#AEB6C2') => new THREE.MeshStandardMaterial({color: c, roughness: 0.28, metalness: 0.9}),
  plastic: (c: string, rough = 0.45) => new THREE.MeshStandardMaterial({color: c, roughness: rough, metalness: 0}),
  paper: () => new THREE.MeshStandardMaterial({color: '#F3F1EA', roughness: 0.95, side: THREE.DoubleSide}),
};
