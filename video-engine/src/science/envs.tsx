// Sets and lighting for the science style. Each environment brings its own lights, reflections and backdrop; the shot places apparatus
// on top. Units: lab sets 1 = 10 cm (bench at y = 0); outdoor sets 1 = 1 m (ground at y = 0).
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Reflections, MAT} from './materials.tsx';
import {Bench} from './apparatus.tsx';
import {rand} from './timeline.ts';
import type {EnvName, V3} from './types.ts';

export const DARK_ENVS = new Set<EnvName>(['dark_lab', 'micro']);

/** Big back-faced sphere with a vertical gradient (sky or room haze). */
const Backdrop: React.FC<{top: string; bottom: string; r?: number}> = ({top, bottom, r = 300}) => {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {uTop: {value: new THREE.Color(top)}, uBot: {value: new THREE.Color(bottom)}},
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uTop; uniform vec3 uBot; varying vec3 vP; void main(){ float k = smoothstep(-0.2, 0.7, vP.y); gl_FragColor = vec4(mix(uBot, uTop, k), 1.0); }',
    side: THREE.BackSide, depthWrite: false, fog: false,
  }), [top, bottom]);
  return <mesh material={mat} renderOrder={-10}><sphereGeometry args={[r, 32, 16]} /></mesh>;
};

/** Key light with a soft shadow map framed on `focus`. */
const Key: React.FC<{color: string; intensity: number; from: V3; focus: V3; span: number}> = ({color, intensity, from, focus, span}) => {
  const light = useMemo(() => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.02;
    l.shadow.radius = 4;
    const c = l.shadow.camera as THREE.OrthographicCamera;
    c.left = -span; c.right = span; c.top = span; c.bottom = -span; c.near = 0.1; c.far = 200;
    return l;
  }, [color, intensity, span]);
  light.position.set(focus[0] + from[0], focus[1] + from[1], focus[2] + from[2]);
  light.target.position.set(...focus);
  light.target.updateMatrixWorld();
  return <><primitive object={light} /><primitive object={light.target} /></>;
};

const LabRoom: React.FC<{dark: boolean}> = ({dark}) => {
  const wall = useMemo(() => new THREE.MeshStandardMaterial({color: dark ? '#141925' : '#8E9DAF', roughness: 0.9}), [dark]);
  const tile = useMemo(() => new THREE.MeshStandardMaterial({color: dark ? '#1A2030' : '#B3BFCC', roughness: 0.6}), [dark]);
  const shelf = useMemo(() => MAT.benchWood(), []);
  const bottleCols = ['#3F7FB5', '#8E5BB0', '#3E9E7A', '#C98A3A', '#B84A4A'];
  const bottles = useMemo(() => bottleCols.map((c) => new THREE.MeshStandardMaterial({color: c, roughness: 0.2, transparent: true, opacity: dark ? 0.5 : 0.75})), [dark]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <Bench w={14} d={3} />
      {/* back wall with a tiled splash-back and a shelf of reagent bottles */}
      <mesh position={[0, 4, -1.6]} receiveShadow material={wall}><planeGeometry args={[30, 10]} /></mesh>
      <mesh position={[0, 0.9, -1.58]} receiveShadow material={tile}><planeGeometry args={[30, 1.8]} /></mesh>
      <mesh position={[0, 2.6, -1.35]} castShadow receiveShadow material={shelf}><boxGeometry args={[12, 0.06, 0.5]} /></mesh>
      {Array.from({length: 16}, (_, i) => (
        <mesh key={i} position={[-5.6 + i * 0.75 + rand(3, i) * 0.2, 2.63 + 0.22, -1.35 + (rand(4, i) - 0.5) * 0.2]} castShadow material={bottles[i % bottles.length]}>
          <cylinderGeometry args={[0.12, 0.13, 0.44, 20]} />
        </mesh>
      ))}
    </group>
  );
};

/** Trees around a clearing, a canopy overhead with gaps, and light shafts through the gaps (see Sunbeams in micro.tsx-free sunbeams.tsx). */
const Forest: React.FC = () => {
  const bark = useMemo(() => new THREE.MeshStandardMaterial({color: '#4A3626', roughness: 0.95}), []);
  const leaves = useMemo(() => [0, 1, 2].map((i) => new THREE.MeshStandardMaterial({color: ['#2F5A2A', '#3B6B30', '#26491F'][i], roughness: 0.85, flatShading: true})), []);
  const ground = useMemo(() => new THREE.MeshStandardMaterial({color: '#4A5A2C', roughness: 1}), []);
  const trees = useMemo(() => Array.from({length: 26}, (_, i) => {
    const a = rand(21, i) * Math.PI * 2, r = 5 + rand(22, i) * 14;
    return {x: Math.cos(a) * r, z: Math.sin(a) * r - 4, h: 9 + rand(23, i) * 6, w: 0.25 + rand(24, i) * 0.2};
  }), []);
  const blobs = useMemo(() => Array.from({length: 46}, (_, i) => ({x: (rand(31, i) - 0.5) * 34, y: 10 + rand(32, i) * 4, z: (rand(33, i) - 0.5) * 30 - 4, s: 2.2 + rand(34, i) * 2.4, m: i % 3})), []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={ground}><circleGeometry args={[60, 48]} /></mesh>
      {trees.map((t, i) => <mesh key={i} position={[t.x, t.h / 2, t.z]} castShadow material={bark}><cylinderGeometry args={[t.w * 0.8, t.w, t.h, 10]} /></mesh>)}
      {blobs.map((b, i) => <mesh key={'b' + i} position={[b.x, b.y, b.z]} castShadow material={leaves[b.m]}><icosahedronGeometry args={[b.s, 1]} /></mesh>)}
    </group>
  );
};

const Playground: React.FC = () => {
  const sand = useMemo(() => new THREE.MeshStandardMaterial({color: '#D8C69C', roughness: 1}), []);
  const grass = useMemo(() => new THREE.MeshStandardMaterial({color: '#7DAE58', roughness: 1}), []);
  const wall = useMemo(() => new THREE.MeshStandardMaterial({color: '#F1E3C6', roughness: 0.8}), []);
  const roof = useMemo(() => new THREE.MeshStandardMaterial({color: '#B5533C', roughness: 0.7}), []);
  const win = useMemo(() => new THREE.MeshStandardMaterial({color: '#5D7FA3', roughness: 0.2, metalness: 0.2}), []);
  const bark = useMemo(() => new THREE.MeshStandardMaterial({color: '#6A4A30', roughness: 0.9}), []);
  const leaf = useMemo(() => new THREE.MeshStandardMaterial({color: '#4E8A3A', roughness: 0.85, flatShading: true}), []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={grass}><circleGeometry args={[80, 48]} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow material={sand}><circleGeometry args={[9, 48]} /></mesh>
      {/* school building behind */}
      <group position={[0, 0, -16]}>
        <mesh position={[0, 3, 0]} castShadow receiveShadow material={wall}><boxGeometry args={[30, 6, 5]} /></mesh>
        <mesh position={[0, 6.4, 0]} castShadow material={roof}><boxGeometry args={[31, 0.8, 5.6]} /></mesh>
        {Array.from({length: 10}, (_, i) => [1.6, 4.2].map((y, k) => <mesh key={i + '-' + k} position={[-13 + i * 2.9, y, 2.52]} material={win}><boxGeometry args={[1.4, 1.2, 0.05]} /></mesh>))}
      </group>
      {[[-12, -8], [13, -6], [-15, 4], [16, 6]].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.6, 0]} castShadow material={bark}><cylinderGeometry args={[0.18, 0.25, 3.2, 10]} /></mesh>
          <mesh position={[0, 4, 0]} castShadow material={leaf}><icosahedronGeometry args={[2.1, 1]} /></mesh>
        </group>
      ))}
    </group>
  );
};

/** Paddy field: shallow water between rows of rice plants, an earth bund in front, trees on the horizon (1 = 1 m). */
const Farm: React.FC = () => {
  const water = useMemo(() => new THREE.MeshStandardMaterial({color: '#7FA6A0', roughness: 0.15, metalness: 0.2}), []);
  const earth = useMemo(() => new THREE.MeshStandardMaterial({color: '#8A6A45', roughness: 1}), []);
  const plant = useMemo(() => new THREE.MeshStandardMaterial({color: '#6FA23A', roughness: 0.8, flatShading: true}), []);
  const tree = useMemo(() => new THREE.MeshStandardMaterial({color: '#3F6B2E', roughness: 0.9, flatShading: true}), []);
  const geo = useMemo(() => new THREE.ConeGeometry(0.09, 0.7, 5), []);
  const n = 2400;
  const P = useMemo(() => { const m = new THREE.InstancedMesh(geo, plant, n); m.frustumCulled = false; return m; }, [geo, plant]);
  useMemo(() => {
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 60), k = i % 60;
      o.position.set(-24 + k * 0.8 + (rand(71, i) - 0.5) * 0.2, 0.32, 1.2 - row * 0.75 + (rand(72, i) - 0.5) * 0.15);
      o.rotation.set((rand(73, i) - 0.5) * 0.3, rand(74, i) * 6, (rand(75, i) - 0.5) * 0.3);
      o.scale.set(1, 0.8 + rand(76, i) * 0.5, 1); o.updateMatrix(); P.setMatrixAt(i, o.matrix);
    }
    P.instanceMatrix.needsUpdate = true;
  }, [P]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, -14]} receiveShadow material={water}><planeGeometry args={[80, 34]} /></mesh>
      <mesh position={[0, 0.12, 3.2]} receiveShadow castShadow material={earth}><boxGeometry args={[80, 0.3, 3]} /></mesh>
      <primitive object={P} />
      {Array.from({length: 14}, (_, i) => <mesh key={i} position={[-30 + i * 4.6 + rand(77, i) * 2, 2.6, -34 - rand(78, i) * 4]} castShadow material={tree}><icosahedronGeometry args={[2.4 + rand(79, i), 1]} /></mesh>)}
    </group>
  );
};

/** Refinery at dusk: storage tanks, pipe racks and distant columns behind the main column (1 = 1 m). */
const Refinery: React.FC = () => {
  const ground = useMemo(() => new THREE.MeshStandardMaterial({color: '#5D626A', roughness: 0.95}), []);
  const tank = useMemo(() => new THREE.MeshStandardMaterial({color: '#C9CDD3', roughness: 0.5, metalness: 0.4}), []);
  const pipe = useMemo(() => MAT.metal('#7D8692'), []);
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({color: '#FFD9A0', toneMapped: false}), []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={ground}><circleGeometry args={[140, 48]} /></mesh>
      {[[-16, -18, 5, 7], [-6, -24, 6, 8], [10, -22, 5, 6], [22, -16, 4.5, 7], [-26, -8, 4, 6]].map(([x, z, r, h], i) => (
        <mesh key={i} position={[x, h / 2, z]} castShadow receiveShadow material={tank}><cylinderGeometry args={[r, r, h, 40]} /></mesh>
      ))}
      {[[16, -30, 1.2, 22], [26, -34, 1.0, 18], [-30, -28, 1.1, 20]].map(([x, z, r, h], i) => (
        <mesh key={'c' + i} position={[x, h / 2, z]} castShadow material={pipe}><cylinderGeometry args={[r, r, h, 24]} /></mesh>
      ))}
      {[2.2, 4.4].map((y, i) => <mesh key={'p' + i} position={[0, y, -9]} rotation={[0, 0, Math.PI / 2]} castShadow material={pipe}><cylinderGeometry args={[0.18, 0.18, 60, 12]} /></mesh>)}
      {Array.from({length: 10}, (_, i) => <mesh key={'l' + i} position={[-27 + i * 6, 6 + (i % 3), -26]} material={lamp}><sphereGeometry args={[0.15, 8, 6]} /></mesh>)}
    </group>
  );
};

/** Environment = lights + backdrop + set. `focus` aims the key light and its shadow frame. */
export const Env: React.FC<{name: EnvName; focus: V3}> = ({name, focus}) => {
  switch (name) {
    case 'dark_lab':
      return (
        <>
          <color attach="background" args={['#06080E']} />
          <fog attach="fog" args={['#06080E', 6, 26]} />
          <Reflections intensity={0.22} />
          <hemisphereLight args={['#3A4A70', '#0A0C12', 0.18]} />
          <Key color="#FFE9CF" intensity={0.55} from={[2, 7, 5]} focus={focus} span={5} />
          <pointLight color="#8FA8FF" intensity={1.2} distance={9} position={[focus[0] - 3, 2.5, focus[2] - 1]} />
          <LabRoom dark />
        </>
      );
    case 'lab':
      return (
        <>
          {/* mid-tone room (not white): clear glass and pale liquids need a darker background to read */}
          <color attach="background" args={['#93A1B2']} />
          <fog attach="fog" args={['#93A1B2', 12, 40]} />
          <Reflections intensity={0.75} />
          <hemisphereLight args={['#F4F8FF', '#8A8070', 0.6]} />
          <Key color="#FFF6E8" intensity={2.2} from={[-4, 8, 5]} focus={focus} span={5} />
          <directionalLight color="#C8DAFF" intensity={0.6} position={[6, 4, -3]} />
          <LabRoom dark={false} />
        </>
      );
    case 'forest':
      return (
        <>
          <Backdrop top="#BFD9C4" bottom="#5B7354" />
          <fogExp2 attach="fog" args={['#6F8A6A', 0.035]} />
          <Reflections intensity={0.35} />
          <hemisphereLight args={['#D7EAD0', '#2A3420', 0.55]} />
          <Key color="#FFF0C8" intensity={2.6} from={[-6, 14, -4]} focus={focus} span={14} />
          <Forest />
        </>
      );
    case 'playground':
      return (
        <>
          <Backdrop top="#79B4E8" bottom="#E8F2F8" />
          <fog attach="fog" args={['#E8F2F8', 30, 120]} />
          <Reflections intensity={0.6} />
          <hemisphereLight args={['#DCEBFF', '#7D8F5A', 0.9]} />
          <Key color="#FFF3DC" intensity={2.7} from={[8, 12, 6]} focus={focus} span={8} />
          <Playground />
        </>
      );
    case 'farm':
      return (
        <>
          <Backdrop top="#8CC2EC" bottom="#EEF4F0" />
          <fog attach="fog" args={['#E6EFEA', 25, 90]} />
          <Reflections intensity={0.6} />
          <hemisphereLight args={['#E4F0FF', '#6E7A4A', 0.85]} />
          <Key color="#FFF1D6" intensity={2.6} from={[-8, 12, 6]} focus={focus} span={8} />
          <Farm />
        </>
      );
    case 'refinery':
      return (
        <>
          <Backdrop top="#2B3558" bottom="#E59A63" />
          <fog attach="fog" args={['#8A6E68', 40, 140]} />
          <Reflections intensity={0.45} />
          <hemisphereLight args={['#B7C4E8', '#3A2E2A', 0.7]} />
          <Key color="#FFC48A" intensity={2.2} from={[-14, 10, 10]} focus={focus} span={14} />
          <directionalLight color="#9FB2FF" intensity={0.5} position={[10, 8, 6]} />
          <Refinery />
        </>
      );
    case 'micro':
    default:
      return (
        <>
          <Backdrop top="#0E2150" bottom="#04081C" />
          <fogExp2 attach="fog" args={['#071436', 0.06]} />
          <Reflections intensity={0.5} />
          <hemisphereLight args={['#7FA6FF', '#0A1230', 0.55]} />
          <directionalLight color="#DDE8FF" intensity={1.4} position={[3, 6, 5]} />
          <pointLight color="#6FB7FF" intensity={2} distance={30} position={[-6, -2, 4]} />
        </>
      );
  }
};
