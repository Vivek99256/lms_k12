// Renders a TypesetLayout. `type` style draws SVG text on exact baselines with the UI font, one term at a time; `hand` style hands the same layout to the
// whiteboard writer (text/handwrite.tsx, owned by the board pack). Frame-pure: everything derives from the per-term progress function it is given.
import React from 'react';
import {STACKS} from '../../../fonts.ts';
import type {InkFont} from '../../../ink-types.ts';
import {HandWrite} from '../../../text/handwrite.tsx';
import {tokenBoxes, type Role, type TypesetLayout} from './typeset-layout.ts';

const family = (f: InkFont | undefined) => (f === 'hand' ? STACKS.hand : STACKS.ui);

export type InkColor = (role: Role, token: number) => string | undefined;

/** Plates behind highlighted terms: [{token, color, opacity}]. */
export type Plate = {token: number; color: string; opacity: number};

export const TypedInk: React.FC<{layout: TypesetLayout; reveal?: (token: number) => number; color?: InkColor; ink: string; plates?: Plate[]}> = ({layout, reveal, color, ink, plates}) => {
  const boxes = plates && plates.length ? tokenBoxes(layout) : [];
  const pad = layout.size * 0.1;
  return (
    <svg width={layout.width} height={layout.height} viewBox={`0 0 ${layout.width} ${layout.height}`} style={{display: 'block', overflow: 'visible'}}>
      {plates?.map((p, i) => {
        const b = boxes[p.token];
        if (!b || p.opacity <= 0.001) return null;
        return <rect key={`plate${i}`} x={b.x - pad} y={b.y - pad} width={b.w + 2 * pad} height={b.h + 2 * pad} rx={layout.size * 0.12} fill={p.color} opacity={p.opacity} />;
      })}
      {layout.items.map((it, i) => {
        const tok = it.token ?? 0;
        const p = reveal ? reveal(tok) : 1;
        if (p <= 0.001) return null;
        const col = it.color ?? color?.(layout.roles[i], tok) ?? ink;
        if (it.kind === 'rule') {
          return <line key={i} x1={it.x1} y1={it.y1} x2={it.x1 + (it.x2 - it.x1) * p} y2={it.y2} stroke={col} strokeWidth={it.width} strokeLinecap="butt" />;
        }
        const dy = (1 - p) * it.size * 0.14;
        return (
          <text key={i} x={it.x} y={it.y + dy} fontSize={it.size} fontFamily={family(it.font)} fontWeight={it.weight ?? 400} fontStyle={it.italic ? 'italic' : 'normal'} fill={col} opacity={p}
            textAnchor={it.anchor === 'middle' ? 'middle' : 'start'} style={{fontKerning: 'none', fontOpticalSizing: 'none', fontFeatureSettings: '"calt" 0, "liga" 0', whiteSpace: 'pre'}}>{it.text}</text>
        );
      })}
    </svg>
  );
};

/** One maths line in either style. `reveal(token)` is that term's eased 0..1; in hand style the writer's single progress is the mean of all terms. */
export const MathInk: React.FC<{layout: TypesetLayout; style: 'type' | 'hand'; reveal: (token: number) => number; color?: InkColor; ink: string; plates?: Plate[]}> = ({layout, style, reveal, color, ink, plates}) => {
  if (style === 'hand') {
    let sum = 0;
    for (let t = 0; t < layout.tokenCount; t++) sum += reveal(t);
    const progress = sum / layout.tokenCount;
    const recoloured: TypesetLayout = {...layout, items: layout.items.map((it, i) => { const c = it.color ?? color?.(layout.roles[i], it.token ?? 0); return c ? {...it, color: c} : it; })};
    const boxes = plates && plates.length ? tokenBoxes(layout) : [];
    const pad = layout.size * 0.1;
    return (
      <div style={{position: 'relative', width: layout.width, height: layout.height}}>
        {plates?.map((p, i) => { const b = boxes[p.token]; return b && p.opacity > 0.001 ? <div key={i} style={{position: 'absolute', left: b.x - pad, top: b.y - pad, width: b.w + 2 * pad, height: b.h + 2 * pad, borderRadius: layout.size * 0.12, background: p.color, opacity: p.opacity}} /> : null; })}
        <div style={{position: 'absolute', left: 0, top: 0}}><HandWrite layout={recoloured} progress={progress} color={ink} /></div>
      </div>
    );
  }
  return <TypedInk layout={layout} reveal={reveal} color={color} ink={ink} plates={plates} />;
};
