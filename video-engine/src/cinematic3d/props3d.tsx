// Reusable low-poly science props. Each is a fixed, reviewed module; a spec can only pick one by name and a variant from a list.
// Cartoon look = toon material + ink outline (outline is switched off by the quality tier). Units: 1 = about a 1 m object, origin at its base.
import React, {useContext} from 'react';
import * as THREE from 'three';
import type {V3} from './types.ts';
import {COLORS} from './types.ts';
import {Part, QualityCtx, mixHex} from './common.tsx';

const C = COLORS;
export const useSeg = () => { const q = useContext(QualityCtx); return (n: number) => Math.max(6, Math.round(n * q.seg)); };
const sph = (r: number, s: (n: number) => number) => <sphereGeometry args={[r, s(20), s(14)]} />;
const cyl = (rt: number, rb: number, h: number, s: (n: number) => number) => <cylinderGeometry args={[rt, rb, h, s(18)]} />;

type P = {variant?: string; color?: string; t: number; glow?: number};

export const Ball: React.FC<P & {kind?: 'cricket' | 'foot' | 'plain'}> = ({kind = 'cricket', color, variant, t}) => {
  const s = useSeg();
  const real = kind !== 'plain' && variant !== 'plain';
  const base = kind === 'foot' ? '#F6F1E7' : (color ?? C.red);
  return (
    <group position={[0, 0.3, 0]} rotation={[t * 1.4, t * 0.6, 0]}>
      <Part geo={sph(0.3, s)} color={variant === 'plain' ? (color ?? C.amber) : base} outline={0.05} />
      {real && kind === 'cricket' ? <Part geo={<torusGeometry args={[0.3, 0.012, 6, 28]} />} color={C.white} cast={false} outline={0} /> : null}
      {real && kind === 'foot' ? ([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as V3[]).map((d, i) => <Part key={i} geo={sph(0.085, s)} color={C.ink} pos={[d[0] * 0.285, d[1] * 0.285, d[2] * 0.285]} outline={0} cast={false} />) : null}
    </group>
  );
};

export const Car: React.FC<P> = ({variant, color, t}) => {
  const s = useSeg();
  if (variant === 'point') return <Part geo={sph(0.32, s)} color={C.gold} pos={[0, 0.4, 0]} outline={0.06} />;
  const body = color ?? C.red;
  return (
    <group>
      <Part geo={<boxGeometry args={[1.9, 0.5, 0.95]} />} color={body} pos={[0, 0.5, 0]} />
      <Part geo={<boxGeometry args={[1.0, 0.42, 0.85]} />} color={mixHex(body, '#FFFFFF', 0.35)} pos={[-0.1, 0.95, 0]} />
      {[[-0.6, 0.48], [0.6, 0.48], [-0.6, -0.48], [0.6, -0.48]].map(([x, z], i) => (
        <Part key={i} geo={<cylinderGeometry args={[0.24, 0.24, 0.16, s(14)]} />} color={C.ink} pos={[x, 0.24, z]} rot={[Math.PI / 2, t * 4, 0]} />
      ))}
    </group>
  );
};

export const Plane: React.FC<P> = ({color}) => {
  const s = useSeg();
  return (
    <group>
      <Part geo={<capsuleGeometry args={[0.28, 2.2, 6, s(14)]} />} color={color ?? C.white} rot={[0, 0, Math.PI / 2]} pos={[0, 0.5, 0]} />
      <Part geo={<boxGeometry args={[0.7, 0.06, 3.0]} />} color={C.sky} pos={[0.1, 0.5, 0]} />
      <Part geo={<boxGeometry args={[0.35, 0.5, 0.06]} />} color={C.sky} pos={[-1.15, 0.85, 0]} />
      <Part geo={<boxGeometry args={[0.3, 0.05, 1.0]} />} color={C.sky} pos={[-1.1, 0.55, 0]} />
    </group>
  );
};

export const Tree: React.FC<P> = ({color}) => {
  const s = useSeg();
  return (
    <group>
      <Part geo={cyl(0.12, 0.18, 1.0, s)} color={C.wood} pos={[0, 0.5, 0]} />
      <Part geo={sph(0.75, s)} color={color ?? C.green} pos={[0, 1.55, 0]} scale={[1, 0.9, 1]} />
      <Part geo={sph(0.5, s)} color={mixHex(color ?? C.green, '#FFFFFF', 0.15)} pos={[0.45, 1.95, 0.1]} />
    </group>
  );
};

export const Leaf: React.FC<P> = ({color}) => {
  const shape = React.useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.bezierCurveTo(0.7, 0.3, 0.7, 1.1, 0, 1.6); sh.bezierCurveTo(-0.7, 1.1, -0.7, 0.3, 0, 0);
    return sh;
  }, []);
  return (
    <group position={[0, 0.1, 0]} rotation={[-0.3, 0, 0]}>
      <Part geo={<extrudeGeometry args={[shape, {depth: 0.05, bevelEnabled: false}]} />} color={color ?? C.green} outline={0.03} />
      {[0, 1, 2].map((i) => <Part key={i} geo={<boxGeometry args={[0.02, 0.5, 0.01]} />} color={C.white} pos={[(i - 1) * 0.16, 0.8 + (i === 1 ? 0.15 : 0), 0.06]} rot={[0, 0, (i - 1) * 0.5]} outline={0} cast={false} />)}
      <Part geo={<boxGeometry args={[0.03, 1.5, 0.012]} />} color={C.white} pos={[0, 0.8, 0.06]} outline={0} cast={false} />
    </group>
  );
};

export const Atom: React.FC<P> = ({variant = 'shells', t}) => {
  const s = useSeg();
  if (variant === 'solid') return <Part geo={sph(0.9, s)} color={C.sky} pos={[0, 0.9, 0]} />;
  if (variant === 'plum') {
    return (
      <group position={[0, 0.9, 0]}>
        <Part geo={sph(0.95, s)} color={C.pink} opacity={0.55} outline={0} />
        {[[0.3, 0.2, 0.2], [-0.4, -0.1, 0.3], [0.1, -0.4, -0.3], [-0.2, 0.4, -0.2], [0.45, -0.2, -0.1]].map((p, i) => <Part key={i} geo={sph(0.11, s)} color={C.ink} pos={p as V3} outline={0} />)}
      </group>
    );
  }
  const far = variant === 'nuclear' ? 1.5 : 1.1;
  const rings = variant === 'nuclear' ? [far] : [0.55, 0.85, 1.15];
  return (
    <group position={[0, 1.1, 0]}>
      <Part geo={sph(variant === 'nuclear' ? 0.09 : 0.2, s)} color={C.red} outline={0.06} />
      {rings.map((r, i) => (
        <group key={i} rotation={[Math.PI / 2 + i * 0.5, i * 0.4, 0]}>
          <mesh><torusGeometry args={[r, 0.008, 6, 48]} /><meshBasicMaterial color={C.grey} /></mesh>
          <Part geo={sph(0.08, s)} color={C.sky} pos={[Math.cos(t * (1.6 - i * 0.35) + i * 2) * r, Math.sin(t * (1.6 - i * 0.35) + i * 2) * r, 0]} outline={0.05} cast={false} />
        </group>
      ))}
    </group>
  );
};

export const Planet: React.FC<P> = ({variant = 'earth', t, color}) => {
  const s = useSeg();
  const base = variant === 'earth' ? C.sky : (color ?? C.amber);
  return (
    <group position={[0, 1, 0]} rotation={[0.2, t * 0.25, 0]}>
      <Part geo={sph(1, s)} color={base} />
      {variant === 'earth' ? [[0.35, 0.5, 0.75, 0.38], [-0.5, -0.2, 0.8, 0.3], [0.1, -0.65, 0.7, 0.22]].map((p, i) => <Part key={i} geo={sph(p[3], s)} color={C.green} pos={[p[0], p[1], p[2] * 0.85]} scale={[1, 1, 0.35]} outline={0} cast={false} />) : null}
      {variant === 'ringed' ? <mesh rotation={[Math.PI / 2.4, 0, 0]}><torusGeometry args={[1.6, 0.09, 6, 48]} /><meshToonMaterial color={C.gold} /></mesh> : null}
    </group>
  );
};

export const Sun: React.FC<P> = ({t}) => {
  const s = useSeg();
  return (
    <group position={[0, 1, 0]}>
      <mesh><sphereGeometry args={[1, s(24), s(16)]} /><meshBasicMaterial color={C.gold} /></mesh>
      <mesh scale={1.25 + Math.sin(t * 2) * 0.03}><sphereGeometry args={[1, s(16), s(10)]} /><meshBasicMaterial color={C.amber} transparent opacity={0.25} depthWrite={false} /></mesh>
    </group>
  );
};

export const Cloud: React.FC<P> = ({variant = 'white', t}) => {
  const s = useSeg();
  const col = variant === 'white' ? C.white : '#6B7090';
  return (
    <group position={[0, 1.2, 0]}>
      {[[0, 0, 0, 0.6], [0.55, -0.05, 0.1, 0.45], [-0.55, -0.1, 0, 0.45], [0.2, 0.3, 0, 0.45]].map((p, i) => <Part key={i} geo={sph(p[3], s)} color={col} pos={[p[0], p[1], p[2]]} outline={0.03} />)}
      {variant === 'rain' ? [0, 1, 2, 3, 4, 5].map((i) => {
        const ph = ((t * 1.2 + i * 0.37) % 1);
        return <mesh key={i} position={[(i - 2.5) * 0.22, -0.4 - ph * 1.1, 0.05]}><sphereGeometry args={[0.04, 6, 6]} /><meshBasicMaterial color={C.sky} transparent opacity={1 - ph} /></mesh>;
      }) : null}
    </group>
  );
};

export const Flask: React.FC<P> = ({variant = 'empty', t}) => {
  const s = useSeg();
  return (
    <group>
      <Part geo={<cylinderGeometry args={[0.18, 0.62, 0.9, s(20), 1, true]} />} color="#CFEFF7" pos={[0, 0.5, 0]} opacity={0.5} outline={0} />
      <Part geo={cyl(0.19, 0.19, 0.5, s)} color="#CFEFF7" pos={[0, 1.15, 0]} opacity={0.5} outline={0} />
      {variant === 'liquid' ? <Part geo={cyl(0.34, 0.57, 0.42, s)} color={C.teal} pos={[0, 0.27, 0]} opacity={0.9} outline={0} /> : null}
      {variant === 'liquid' ? [0, 1, 2].map((i) => <mesh key={i} position={[Math.sin(i * 2) * 0.18, 0.2 + ((t * 0.5 + i * 0.33) % 1) * 0.45, 0.1]}><sphereGeometry args={[0.04, 6, 6]} /><meshBasicMaterial color={C.white} transparent opacity={0.8} /></mesh>) : null}
    </group>
  );
};

export const Magnifier: React.FC<P> = () => {
  const s = useSeg();
  return (
    <group position={[0, 0.9, 0]} rotation={[0, 0, -0.5]}>
      <Part geo={<torusGeometry args={[0.45, 0.06, 10, s(28)]} />} color={C.gold} />
      <mesh><circleGeometry args={[0.43, s(24)]} /><meshBasicMaterial color="#BFE8F2" transparent opacity={0.4} /></mesh>
      <Part geo={cyl(0.05, 0.06, 0.6, s)} color={C.wood} pos={[0, -0.78, 0]} />
    </group>
  );
};

export const Compass: React.FC<P> = ({t}) => {
  const s = useSeg();
  const a = Math.sin(t * 1.7) * 0.25 * Math.exp(-t * 0.1);
  return (
    <group position={[0, 0.1, 0]}>
      <Part geo={cyl(0.7, 0.7, 0.16, s)} color={C.grey} />
      <Part geo={cyl(0.6, 0.6, 0.02, s)} color={C.white} pos={[0, 0.1, 0]} outline={0} />
      <group position={[0, 0.14, 0]} rotation={[0, a, 0]}>
        <Part geo={<coneGeometry args={[0.08, 0.5, 4]} />} color={C.red} pos={[0, 0, -0.25]} rot={[-Math.PI / 2, 0, 0]} outline={0.04} />
        <Part geo={<coneGeometry args={[0.08, 0.5, 4]} />} color={C.sky} pos={[0, 0, 0.25]} rot={[Math.PI / 2, 0, 0]} outline={0.04} />
      </group>
    </group>
  );
};

export const Thermometer: React.FC<P> = ({t}) => {
  const s = useSeg();
  const lvl = 0.35 + 0.25 * (0.5 + 0.5 * Math.sin(t * 0.6));
  return (
    <group>
      <Part geo={<capsuleGeometry args={[0.1, 1.4, 6, s(12)]} />} color="#E6F3F8" pos={[0, 0.95, 0]} outline={0.04} />
      <Part geo={sph(0.2, s)} color="#E6F3F8" pos={[0, 0.2, 0]} outline={0.04} />
      <Part geo={sph(0.14, s)} color={C.red} pos={[0, 0.2, 0.01]} outline={0} cast={false} />
      <Part geo={<boxGeometry args={[0.06, lvl * 2, 0.06]} />} color={C.red} pos={[0, 0.2 + lvl, 0.03]} outline={0} cast={false} />
    </group>
  );
};

export const House: React.FC<P> = ({color}) => (
  <group>
    <Part geo={<boxGeometry args={[1.8, 1.2, 1.5]} />} color={color ?? C.wood} pos={[0, 0.6, 0]} />
    <Part geo={<coneGeometry args={[1.5, 0.8, 4]} />} color={C.red} pos={[0, 1.6, 0]} rot={[0, Math.PI / 4, 0]} />
    <Part geo={<boxGeometry args={[0.35, 0.65, 0.05]} />} color={C.indigo} pos={[0, 0.33, 0.76]} outline={0.02} />
    <Part geo={<boxGeometry args={[0.35, 0.35, 0.05]} />} color={C.sky} pos={[0.55, 0.7, 0.76]} outline={0.02} />
  </group>
);

export const Book: React.FC<P> = ({color}) => (
  <group>
    <Part geo={<boxGeometry args={[0.9, 0.18, 1.2]} />} color={C.white} pos={[0, 0.09, 0]} />
    <Part geo={<boxGeometry args={[0.94, 0.06, 1.24]} />} color={color ?? C.indigo} pos={[0, 0.03, 0]} outline={0.02} />
    <Part geo={<boxGeometry args={[0.94, 0.06, 1.24]} />} color={color ?? C.indigo} pos={[0, 0.18, 0]} outline={0.02} />
  </group>
);

export const Clock: React.FC<P> = ({t}) => {
  const s = useSeg();
  return (
    <group position={[0, 1.0, 0]}>
      <Part geo={<cylinderGeometry args={[0.7, 0.7, 0.14, s(28)]} />} color={C.white} rot={[Math.PI / 2, 0, 0]} />
      <mesh position={[0, 0, 0.09]} rotation={[0, 0, -t * 0.9]}><boxGeometry args={[0.04, 0.5, 0.02]} /><meshBasicMaterial color={C.ink} /></mesh>
      <mesh position={[0, 0, 0.1]} rotation={[0, 0, -t * 0.075]}><boxGeometry args={[0.06, 0.32, 0.02]} /><meshBasicMaterial color={C.red} /></mesh>
    </group>
  );
};

export const Sack: React.FC<P> = ({color}) => {
  const s = useSeg();
  return (
    <group>
      <Part geo={sph(0.55, s)} color={color ?? C.wood} pos={[0, 0.5, 0]} scale={[1, 1.1, 0.9]} />
      <Part geo={cyl(0.2, 0.28, 0.25, s)} color={mixHex(color ?? C.wood, '#000000', 0.15)} pos={[0, 1.15, 0]} />
    </group>
  );
};

export const Drop: React.FC<P> = ({color}) => {
  const s = useSeg();
  return (
    <group position={[0, 0.4, 0]}>
      <Part geo={sph(0.32, s)} color={color ?? C.sky} />
      <Part geo={<coneGeometry args={[0.3, 0.5, s(16)]} />} color={color ?? C.sky} pos={[0, 0.4, 0]} />
    </group>
  );
};

export const Phone: React.FC<P> = ({color}) => (
  <group position={[0, 0.7, 0]}>
    <Part geo={<boxGeometry args={[0.45, 0.9, 0.06]} />} color={color ?? C.ink} />
    <mesh position={[0, 0, 0.035]}><planeGeometry args={[0.38, 0.8]} /><meshBasicMaterial color={C.sky} /></mesh>
  </group>
);

export const Person: React.FC<P> = ({variant = 'kid', color, t}) => {
  const s = useSeg();
  const k = variant === 'kid' ? 0.75 : 1;
  return (
    <group scale={k}>
      <Part geo={<capsuleGeometry args={[0.2, 0.55, 6, s(12)]} />} color={color ?? C.teal} pos={[0, 0.8, 0]} />
      <Part geo={sph(0.24, s)} color={C.skin} pos={[0, 1.5 + Math.sin(t * 2.2) * 0.01, 0]} />
      <Part geo={sph(0.255, s)} color="#2A1B14" pos={[0, 1.56, -0.03]} scale={[1, 0.85, 1]} outline={0.03} />
      <Part geo={cyl(0.07, 0.07, 0.5, s)} color={C.ink} pos={[-0.09, 0.25, 0]} outline={0.04} />
      <Part geo={cyl(0.07, 0.07, 0.5, s)} color={C.ink} pos={[0.09, 0.25, 0]} outline={0.04} />
    </group>
  );
};

export const Dam: React.FC<P> = ({t}) => (
  <group>
    <Part geo={<boxGeometry args={[4.2, 2.0, 0.7]} />} color="#B9B2A4" pos={[0, 1.0, 0]} />
    <Part geo={<boxGeometry args={[4.0, 1.5, 3]} />} color={C.sky} pos={[0, 0.75, -1.9]} opacity={0.75} outline={0} />
    <mesh position={[0, 1.55 + Math.sin(t * 1.5) * 0.02, -1.9]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[4.0, 3]} /><meshBasicMaterial color={C.white} transparent opacity={0.25} /></mesh>
  </group>
);

// ---- school-science apparatus and models (same proportions in scripts/blender_plate.py) --------------------------------------------------
export const Microscope: React.FC<P> = () => {
  const s = useSeg();
  return (
    <group>
      <Part geo={<boxGeometry args={[0.9, 0.12, 0.7]} />} color={C.ink} pos={[0, 0.06, 0]} />
      <Part geo={<boxGeometry args={[0.16, 1.1, 0.2]} />} color={C.grey} pos={[-0.3, 0.65, 0]} />
      <Part geo={<boxGeometry args={[0.55, 0.06, 0.45]} />} color={C.grey} pos={[0.05, 0.55, 0]} />
      <Part geo={cyl(0.1, 0.1, 0.75, s)} color={C.white} pos={[0.05, 1.05, 0]} rot={[0, 0, -0.35]} />
      <Part geo={cyl(0.07, 0.05, 0.18, s)} color={C.ink} pos={[0.14, 0.7, 0]} rot={[0, 0, -0.35]} outline={0.03} />
      <Part geo={cyl(0.08, 0.08, 0.16, s)} color={C.ink} pos={[-0.08, 1.45, 0]} rot={[0, 0, -0.35]} outline={0.03} />
      <Part geo={<boxGeometry args={[0.3, 0.015, 0.12]} />} color="#CFEFF7" pos={[0.05, 0.59, 0]} outline={0} cast={false} />
    </group>
  );
};

export const Magnet: React.FC<P> = () => {
  const s = useSeg();
  return (
    <group position={[0, 0.75, 0]}>
      <Part geo={<torusGeometry args={[0.38, 0.14, 10, s(24), Math.PI]} />} color={C.red} />
      <Part geo={cyl(0.14, 0.14, 0.45, s)} color={C.red} pos={[0.38, -0.22, 0]} />
      <Part geo={cyl(0.14, 0.14, 0.45, s)} color={C.red} pos={[-0.38, -0.22, 0]} />
      <Part geo={cyl(0.145, 0.145, 0.2, s)} color={C.white} pos={[0.38, -0.55, 0]} />
      <Part geo={cyl(0.145, 0.145, 0.2, s)} color={C.white} pos={[-0.38, -0.55, 0]} />
    </group>
  );
};

export const Bulb: React.FC<P> = ({t}) => {
  const s = useSeg();
  const glow = 0.75 + 0.1 * Math.sin(t * 3);
  return (
    <group>
      <Part geo={cyl(0.2, 0.2, 0.32, s)} color={C.grey} pos={[0, 0.16, 0]} />
      <Part geo={sph(0.42, s)} color="#FFF4C2" pos={[0, 0.72, 0]} opacity={0.75} outline={0.03} />
      <mesh position={[0, 0.66, 0]}><torusGeometry args={[0.1, 0.018, 6, 20]} /><meshBasicMaterial color={C.amber} /></mesh>
      <mesh position={[0, 0.72, 0]} scale={glow}><sphereGeometry args={[0.62, s(16), s(10)]} /><meshBasicMaterial color={C.gold} transparent opacity={0.18} depthWrite={false} /></mesh>
    </group>
  );
};

export const Balance: React.FC<P> = ({t}) => {
  const s = useSeg();
  const tilt = Math.sin(t * 0.9) * 0.08 * Math.exp(-t * 0.08);
  const pan = (x: number) => (
    <group position={[x, -Math.sin(tilt) * x, 0]}>
      <Part geo={cyl(0.012, 0.012, 0.42, s)} color={C.ink} pos={[0, -0.21, 0]} outline={0} cast={false} />
      <Part geo={cyl(0.34, 0.26, 0.06, s)} color={C.gold} pos={[0, -0.44, 0]} />
    </group>
  );
  return (
    <group>
      <Part geo={cyl(0.4, 0.5, 0.12, s)} color={C.wood} pos={[0, 0.06, 0]} />
      <Part geo={cyl(0.06, 0.06, 1.25, s)} color={C.grey} pos={[0, 0.72, 0]} />
      <group position={[0, 1.32, 0]}>
        <Part geo={<boxGeometry args={[1.6, 0.07, 0.07]} />} color={C.grey} rot={[0, 0, -tilt]} />
        {pan(0.78)}{pan(-0.78)}
      </group>
    </group>
  );
};

export const Ruler: React.FC<P> = () => (
  <group position={[0, 0.03, 0]} rotation={[0, -0.3, 0]}>
    <Part geo={<boxGeometry args={[2.0, 0.05, 0.36]} />} color={C.gold} outline={0.02} />
    {Array.from({length: 11}).map((_, i) => <mesh key={i} position={[-0.95 + i * 0.19, 0.03, 0.12 - (i % 5 === 0 ? 0.04 : 0)]}><boxGeometry args={[0.015, 0.01, i % 5 === 0 ? 0.16 : 0.08]} /><meshBasicMaterial color={C.ink} /></mesh>)}
  </group>
);

export const Cell: React.FC<P> = ({variant = 'animal', t}) => {
  const s = useSeg();
  const plant = variant === 'plant';
  const bits: V3[] = [[0.4, 0.15, 0.25], [-0.45, 0.2, -0.2], [0.2, -0.25, -0.35], [-0.3, -0.2, 0.3]];
  return (
    <group position={[0, 0.75, 0]} rotation={[0, t * 0.15, 0]}>
      {plant ? <Part geo={<boxGeometry args={[1.5, 1.2, 1.2]} />} color={C.green} opacity={0.35} outline={0.02} /> : null}
      <Part geo={sph(plant ? 0.62 : 0.72, s)} color={plant ? '#BFE8B0' : C.pink} scale={plant ? [1.15, 0.92, 0.92] : [1.1, 0.85, 1]} opacity={0.55} outline={plant ? 0 : 0.02} />
      <Part geo={sph(0.24, s)} color={C.purple} pos={[-0.08, 0.05, 0]} outline={0.03} />
      {bits.map((p, i) => plant
        ? <Part key={i} geo={sph(0.12, s)} color={C.green} pos={p} scale={[1.5, 0.8, 0.8]} outline={0} cast={false} />
        : <Part key={i} geo={<capsuleGeometry args={[0.06, 0.16, 4, s(8)]} />} color={C.amber} pos={p} rot={[0, 0, 1.2 + i]} outline={0} cast={false} />)}
    </group>
  );
};

export const PropMesh: React.FC<{prop: string} & P> = ({prop, ...p}) => {
  switch (prop) {
    case 'cricket_ball': return <Ball {...p} kind="cricket" />;
    case 'football': return <Ball {...p} kind="foot" />;
    case 'car': return <Car {...p} />;
    case 'plane': return <Plane {...p} />;
    case 'tree': return <Tree {...p} />;
    case 'leaf': return <Leaf {...p} />;
    case 'atom': return <Atom {...p} />;
    case 'planet': return <Planet {...p} />;
    case 'sun': return <Sun {...p} />;
    case 'cloud': return <Cloud {...p} />;
    case 'flask': return <Flask {...p} />;
    case 'magnifier': return <Magnifier {...p} />;
    case 'compass': return <Compass {...p} />;
    case 'thermometer': return <Thermometer {...p} />;
    case 'house': return <House {...p} />;
    case 'book': return <Book {...p} />;
    case 'clock': return <Clock {...p} />;
    case 'sack': return <Sack {...p} />;
    case 'drop': return <Drop {...p} />;
    case 'phone': return <Phone {...p} />;
    case 'person': return <Person {...p} />;
    case 'dam': return <Dam {...p} />;
    case 'microscope': return <Microscope {...p} />;
    case 'magnet': return <Magnet {...p} />;
    case 'bulb': return <Bulb {...p} />;
    case 'balance': return <Balance {...p} />;
    case 'ruler': return <Ruler {...p} />;
    case 'cell': return <Cell {...p} />;
    default: return null;
  }
};

export const ShapeMesh: React.FC<{shape: string; color: string; opacity: number}> = ({shape, color, opacity}) => {
  const s = useSeg();
  const geo = {
    sphere: <sphereGeometry args={[0.5, s(20), s(14)]} />, cube: <boxGeometry args={[0.9, 0.9, 0.9]} />, cylinder: <cylinderGeometry args={[0.4, 0.4, 0.9, s(18)]} />,
    cone: <coneGeometry args={[0.5, 1, s(18)]} />, torus: <torusGeometry args={[0.4, 0.14, 10, s(24)]} />, disc: <cylinderGeometry args={[0.6, 0.6, 0.12, s(24)]} />,
    capsule: <capsuleGeometry args={[0.28, 0.5, 6, s(12)]} />, pyramid: <coneGeometry args={[0.65, 1, 4]} />,
  }[shape] ?? <sphereGeometry args={[0.5, 12, 8]} />;
  return <Part geo={geo} color={color} pos={[0, 0.5, 0]} opacity={opacity} outline={0.04} />;
};
