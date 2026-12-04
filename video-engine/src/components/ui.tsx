// Shared building blocks for the templates (cards, arrows, icons). HTML for text (it wraps), SVG for connectors and shapes.
import React from 'react';
import {C, FONT_SANS} from '../lib/theme';

export const Card: React.FC<{
  x: number; y: number; w: number; h?: number; fill?: string; border?: string; opacity?: number; scale?: number; shadow?: boolean;
  tiltY?: number; active?: boolean; children?: React.ReactNode; style?: React.CSSProperties;
}> = ({x, y, w, h, fill = C.white, border = C.indigo, opacity = 1, scale = 1, shadow = true, tiltY = 0, active = false, children, style}) => (
  <div
    style={{
      position: 'absolute', left: x, top: y, width: w, height: h, boxSizing: 'border-box', background: fill, border: `3px solid ${border}`, borderRadius: 24,
      opacity,
      transform: `perspective(1200px) rotateY(${tiltY}deg) scale(${active ? scale * 1.035 : scale})`,
      transformOrigin: 'center',
      boxShadow: shadow
        ? active
          ? `0 22px 44px -10px rgba(27,31,59,0.28), 0 0 0 4px ${border}33`
          : '0 14px 28px -8px rgba(27,31,59,0.14), inset 0 2px 0 rgba(255,255,255,0.65)'
        : 'none',
      padding: '18px 24px', ...style,
    }}
  >
    {children}
  </div>
);

export const Text: React.FC<{
  size?: number; weight?: number; color?: string; align?: 'left' | 'center' | 'right'; children: React.ReactNode; style?: React.CSSProperties;
}> = ({size = 36, weight = 600, color = C.ink, align = 'left', children, style}) => (
  <div style={{fontFamily: FONT_SANS, fontSize: size, fontWeight: weight, color, textAlign: align, lineHeight: 1.22, ...style}}>{children}</div>
);

/** Number badge used on steps, timeline stops and recap points. */
export const Dot: React.FC<{n?: number | string; size?: number; fill?: string; color?: string}> = ({n, size = 56, fill = C.indigo, color = C.white}) => (
  <div style={{width: size, height: size, borderRadius: size, background: fill, color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT_SANS, fontWeight: 800, fontSize: size * 0.5, flex: 'none'}}>
    {n}
  </div>
);

/** Arrow from (x1,y1) to (x2,y2); `p` (0..1) draws it progressively. */
export const Arrow: React.FC<{x1: number; y1: number; x2: number; y2: number; color?: string; width?: number; p?: number; opacity?: number; head?: number}> = ({
  x1, y1, x2, y2, color = C.ink, width = 8, p = 1, opacity = 1, head = 26,
}) => {
  if (p <= 0.02 || opacity <= 0.01) return null;
  const ex = x1 + (x2 - x1) * p, ey = y1 + (y2 - y1) * p;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const hx = (a: number) => ex - head * Math.cos(ang + a), hy = (a: number) => ey - head * Math.sin(ang + a);
  return (
    <g opacity={opacity * Math.min(1, p * 3)} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <line x1={x1} y1={y1} x2={ex - Math.cos(ang) * 6} y2={ey - Math.sin(ang) * 6} />
      {p > 0.12 && <path d={`M ${hx(0.45)} ${hy(0.45)} L ${ex} ${ey} L ${hx(-0.45)} ${hy(-0.45)}`} />}
    </g>
  );
};

/** Full-frame SVG layer so connectors and shapes share the card coordinates. */
export const Layer: React.FC<{children: React.ReactNode}> = ({children}) => (
  <svg width={1920} height={1080} style={{position: 'absolute', left: 0, top: 0}}>{children}</svg>
);

export const Tick: React.FC<{x: number; y: number; s?: number; p?: number; color?: string}> = ({x, y, s = 40, p = 1, color = C.green}) => (
  <g transform={`translate(${x} ${y}) scale(${s / 50})`}>
    <circle r={30} fill={color} opacity={0.18 * p} />
    <path d="M -16 2 L -4 14 L 18 -12" fill="none" stroke={color} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={100} strokeDashoffset={100 * (1 - p)} />
  </g>
);

export const Cross: React.FC<{x: number; y: number; s?: number; p?: number; color?: string}> = ({x, y, s = 40, p = 1, color = C.red}) => (
  <g transform={`translate(${x} ${y}) scale(${s / 50})`}>
    <circle r={30} fill={color} opacity={0.18 * p} />
    <path d="M -14 -14 L 14 14" stroke={color} strokeWidth={8} strokeLinecap="round" strokeDasharray={60} strokeDashoffset={60 * (1 - Math.min(1, p * 2))} />
    <path d="M 14 -14 L -14 14" stroke={color} strokeWidth={8} strokeLinecap="round" strokeDasharray={60} strokeDashoffset={60 * (1 - Math.max(0, p * 2 - 1))} />
  </g>
);

/** Small coloured tag such as "Illustration" or "Everyday example". */
export const Tag: React.FC<{text: string; fill?: string; color?: string; border?: string; style?: React.CSSProperties}> = ({text, fill = C.amberSoft, color = '#8A5A00', border = C.amber, style}) => (
  <div style={{display: 'inline-block', background: fill, color, border: `2px solid ${border}`, borderRadius: 999, padding: '6px 18px', fontFamily: FONT_SANS, fontWeight: 700, fontSize: 24, ...style}}>{text}</div>
);
