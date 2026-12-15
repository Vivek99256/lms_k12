import React from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import {useSurface} from '../../../theme.tsx';
import {WriteBlock} from '../../../text/handwrite.tsx';
import type {MarkKind} from '../../../text/hand-shapes.ts';
import {inkColor} from '../colors.ts';
import {pauseFrames, span, startFrame} from '../timing.ts';
import type {MarkParams} from './mark.meta.ts';

export const BoardMark: React.FC<PanelRenderProps<MarkParams>> = ({params, time, width, height}) => {
  const surface = useSurface();
  const norm = (params.units ?? 'norm') === 'norm';
  const sx = norm ? width : 1, sy = norm ? height : 1;
  let prevEnd = pauseFrames(time, 300);
  const drawn = (params.marks ?? []).map((m, i) => {
    const rect = m.rect ? {x: m.rect.x * sx, y: m.rect.y * sy, w: m.rect.w * sx, h: m.rect.h * sy} : undefined;
    const from = m.from ? {x: m.from.x * sx, y: m.from.y * sy} : undefined, to = m.to ? {x: m.to.x * sx, y: m.to.y * sy} : undefined;
    const len = rect ? Math.hypot(rect.w, rect.h) : from && to ? Math.hypot(to.x - from.x, to.y - from.y) : 200;
    const ms = m.ms ?? Math.round(450 + Math.min(1100, len * 1.2));
    const start = startFrame(time, m.at, prevEnd + pauseFrames(time, 200));
    const s = span(time, start, ms);
    prevEnd = s.end;
    return {m, i, rect, from, to, s};
  });
  const lastEnd = drawn.length ? Math.max(...drawn.map((d) => d.s.end)) : 0;
  return (
    <div style={{position: 'relative', width, height}}>
      {drawn.map(({m, i, rect, from, to, s}) => (
        <WriteBlock
          key={i} width={width} height={height} progress={s.p} pen={params.pen !== false}
          penOut={i === drawn.length - 1 ? Math.min(1, Math.max(0, (time.frame - lastEnd) / time.dur(350))) : 0}
          items={[{kind: 'mark', spec: {kind: m.kind as MarkKind, rect, from, to, side: m.side, width: m.width, seed: (m.seed ?? 1) + i * 31, wobble: params.wobble}, color: inkColor(m.color ?? 'red', surface)}]}
        />
      ))}
    </div>
  );
};
