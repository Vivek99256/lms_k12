import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BOARD, PAPER} from './tokens';

export type Surface = 'green' | 'white';
export const surfaceColors = (s: Surface) => s === 'green'
  ? {bg: BOARD.bg, edge: BOARD.bgDeep, ink: BOARD.chalk, a: BOARD.yellow, b: BOARD.mint, c: BOARD.coral, d: BOARD.sky, dim: BOARD.dim, smudge: '#F4F1E8'}
  : {bg: '#F7F8F6', edge: '#DADFD9', ink: '#1B2540', a: '#C2410C', b: '#0F766E', c: '#B91C1C', d: '#1D4ED8', dim: '#7C8794', smudge: '#8A97A8'};

/** Classroom board: flat surface, faint eraser ghosting, a soft edge shadow and a bottom marker rail. */
export const BoardSurface: React.FC<{surface: Surface; children?: React.ReactNode}> = ({surface, children}) => {
  const c = surfaceColors(surface);
  return (
    <AbsoluteFill style={{background: c.bg}}>
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        <defs>
          <filter id="ghost" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation={34} /></filter>
          <radialGradient id="vig" cx="50%" cy="46%" r="75%"><stop offset="60%" stopColor="#000" stopOpacity={0} /><stop offset="100%" stopColor="#000" stopOpacity={surface === 'green' ? 0.38 : 0.08} /></radialGradient>
        </defs>
        {/* eraser ghosting */}
        <g filter="url(#ghost)" opacity={surface === 'green' ? 0.07 : 0.10} fill={c.smudge}>
          <ellipse cx={520} cy={300} rx={420} ry={60} transform="rotate(-6 520 300)" />
          <ellipse cx={1300} cy={620} rx={520} ry={50} transform="rotate(4 1300 620)" />
          <ellipse cx={800} cy={900} rx={600} ry={45} transform="rotate(-2 800 900)" />
        </g>
        <rect width={1920} height={1080} fill="url(#vig)" />
        {/* marker rail */}
        <rect x={0} y={1010} width={1920} height={70} fill={surface === 'green' ? '#0B1B18' : '#C9CFC8'} />
        <rect x={0} y={1006} width={1920} height={5} fill={surface === 'green' ? '#2C4C45' : '#B2B9B1'} />
      </svg>
      {children}
    </AbsoluteFill>
  );
};
export const _unused = PAPER;
