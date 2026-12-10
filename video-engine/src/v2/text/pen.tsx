// A flat marker drawn at the writing position: a cone nib, a barrel and a cap, with a subtle offset shadow (no blur). Used by the whiteboard writer and the
// hand-drawn marks. `x`,`y` is the nib tip.
import React from 'react';

export type PenTipProps = {
  x: number; y: number;
  /** Marker colour (the ink being written). */
  color: string;
  /** Cap and clip colour. */
  cap: string;
  /** Size of the writing in px: the marker scales with it. */
  size: number;
  /** 0..1 opacity. */
  opacity?: number;
  /** Lift above the surface in px (shadow grows with it). */
  lift?: number;
  /** Rotation of the barrel in degrees (default -52: pointing up and to the right, as a right hand holds it). */
  angle?: number;
};

export const PenTip: React.FC<PenTipProps> = ({x, y, color, cap, size, opacity = 1, lift = 0, angle = -52}) => {
  if (opacity <= 0.001) return null;
  const len = Math.min(150, Math.max(72, size * 1.9)), w = Math.min(26, Math.max(12, size * 0.3)), nib = len * 0.22;
  const body = (fill: string, fillCap: string) => (
    <g>
      <path d={`M0 0 L${nib} ${-w * 0.36} L${nib} ${w * 0.36} Z`} fill={fill} />
      <rect x={nib} y={-w / 2} width={len - nib} height={w} rx={w * 0.28} fill={fill} />
      <rect x={len * 0.72} y={-w / 2 - 1} width={len * 0.28} height={w + 2} rx={w * 0.28} fill={fillCap} />
    </g>
  );
  return (
    <g opacity={opacity} pointerEvents="none">
      {/* flat offset shadow in screen space: grows a little as the pen lifts */}
      <g transform={`translate(${x + 3 + lift * 0.4} ${y + 4 + lift * 0.7}) rotate(${angle})`} opacity={0.14}>{body('#000', '#000')}</g>
      <g transform={`translate(${x} ${y - lift}) rotate(${angle})`}>{body(color, cap)}</g>
    </g>
  );
};
