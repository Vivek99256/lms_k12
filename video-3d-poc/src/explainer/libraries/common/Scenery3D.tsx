// 3D environment for magnified (microscopic) scenes: background colour, depth fog, lighting and drifting particles that give the camera parallax.
import React, {useMemo} from 'react';
import {mulberry32} from '../../../lib/anim';
import type {AssetCtx, AssetDef} from '../../engine/types';

const Void3D: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const bg = typeof ctx.props.color === 'string' ? (ctx.props.color as string) : '#0d2236';
  const f = ctx.frame;
  const parts = useMemo(() => {
    const r = mulberry32(3);
    return Array.from({length: 70}, () => ({x: -8 + r() * 40, y: -9 + r() * 18, z: -12 + r() * 20, s: 0.05 + r() * 0.22, sp: 0.2 + r() * 0.8, ph: r() * 6.28}));
  }, []);
  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 14, 46]} />
      <ambientLight intensity={0.85} color="#b9d4ff" />
      <directionalLight position={[6, 9, 8]} intensity={2.3} color="#fff3dc" />
      <directionalLight position={[-9, -4, -6]} intensity={1.0} color="#6fa4ff" />
      {parts.map((p, i) => (
        <mesh key={i} position={[p.x + Math.sin(f / (50 / p.sp) + p.ph) * 0.5, p.y + Math.cos(f / (70 / p.sp) + p.ph) * 0.4, p.z]}>
          <sphereGeometry args={[p.s, 8, 6]} />
          <meshBasicMaterial color="#8fd3ee" transparent opacity={0.12 + p.s * 0.5} />
        </mesh>
      ))}
    </>
  );
};

export const scenery3dAssets: AssetDef[] = [
  {id: 'common.env.void3d', kind: 'environment', subject: 'common', title: '3D microscopic backdrop', concepts: ['microscope', 'cell', 'neuron', 'magnified', 'microscopic', '3d'], description: 'Dark blue-green volume with fog, key and rim lights and drifting particles for 3D scenes.', props: {color: {kind: 'string'}}, actions: {}, renderer: 'r3f', licence: {type: 'own'}, component: Void3D},
];
