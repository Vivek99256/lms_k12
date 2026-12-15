import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import {useSurface} from '../../../theme.tsx';
import {FONT_ROLES, defaultMeasurer} from '../../../text/measure.ts';
import {useTextReady} from '../../../text/ready.ts';
import {WriteBlock, naturalWriteMs, type WriteItem} from '../../../text/handwrite.tsx';
import {inkColor} from '../colors.ts';
import {pauseFrames, span, spanBefore, startFrame} from '../timing.ts';
import {layoutWrite, wordRects, type Laid} from '../../../text/layout.ts';
import type {WriteParams} from './write.meta.ts';
import type {MarkKind} from '../../../text/hand-shapes.ts';

const START_MS = 350;

export const BoardWrite: React.FC<PanelRenderProps<WriteParams>> = ({params, time, width, height}) => {
  const surface = useSurface();
  const ready = useTextReady();
  const font = params.font === 'ui' ? FONT_ROLES.ui : FONT_ROLES.hand;
  const key = JSON.stringify([params.lines.map((l) => [l.text, l.scale]), params.align, params.valign, params.maxSize, params.minSize, params.font, width, height]);
  const laid: Laid | null = useMemo(() => {
    if (!ready) return null;
    return layoutWrite(params.lines.map((l) => ({text: l.text, scale: l.scale})), {
      width, height, maxSize: params.maxSize ?? 96, minSize: params.minSize ?? 32, font, measure: defaultMeasurer(), align: params.align, valign: params.valign,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the serialised inputs
  }, [ready, key]);
  if (!laid) return null;

  // blocks: a line with its own `at` starts a new block; the lines after it join that block
  const blocks: {first: number; srcs: number[]; at?: WriteParams['lines'][number]['at']}[] = [];
  params.lines.forEach((l, i) => {
    if (!blocks.length || l.at) blocks.push({first: i, srcs: [i], at: l.at});
    else blocks[blocks.length - 1].srcs.push(i);
  });
  const itemsOf = (srcs: number[]): WriteItem[] => laid.lines.filter((l) => srcs.includes(l.src)).map((l) => ({kind: 'text', text: l.text, x: l.x, baseline: l.baseline, size: l.size, font, color: inkColor(params.lines[l.src].color, surface)}));
  const natural = blocks.map((b) => naturalWriteMs(itemsOf(b.srcs), params.cps ?? 7));
  const totalNat = natural.reduce((a, b) => a + b, 0) || 1;
  const ms = blocks.map((_, i) => (params.durationMs ? (params.durationMs * natural[i]) / totalNat : natural[i]));

  let cursor = pauseFrames(time, START_MS);
  const timing = blocks.map((b, i) => {
    const fallback = i === 0 ? startFrame(time, params.start, cursor) : cursor + pauseFrames(time, 500);
    const start = i === 0 ? fallback : startFrame(time, b.at, fallback);
    const s = spanBefore(time, start, ms[i], blocks[i + 1] ? time.at(blocks[i + 1].at) : null);
    cursor = s.end;
    return s;
  });
  const lastEnd = timing[timing.length - 1].end;
  const penOut = Math.min(1, Math.max(0, (time.frame - lastEnd) / time.dur(350)));
  const pen = params.pen !== false;

  // marks: after the block that holds their line (or on their own cue)
  const marks = (params.marks ?? []).map((m, i) => {
    const bi = Math.max(0, blocks.findIndex((b) => b.srcs.includes(m.line)));
    const rects = wordRects(laid, m.line, m.from ?? 0, m.to ?? m.from ?? 9999);
    const start = startFrame(time, m.at, timing[bi].end + pauseFrames(time, 250 + i * 150));
    const rect = m.kind === 'circle' || m.kind === 'box' || m.kind === 'tick' || m.kind === 'cross' ? (rects.length ? [rects[0]] : []) : rects;
    return {m, i, rect, s: span(time, start, 450 + Math.min(900, rects.reduce((a, r) => a + r.w, 0) * 0.6))};
  });

  return (
    <div style={{position: 'relative', width, height}}>
      {blocks.map((b, i) => (
        <WriteBlock key={i} items={itemsOf(b.srcs)} width={width} height={height} progress={timing[i].p} pen={pen} penOut={i === blocks.length - 1 && !marks.length ? penOut : 0} />
      ))}
      {marks.flatMap(({m, i, rect, s}) => rect.map((r, k) => (
        <WriteBlock key={`m${i}.${k}`} items={[{kind: 'mark', spec: {kind: m.kind as MarkKind, rect: r, width: m.width, seed: (params.seed ?? 1) + i * 17 + k}, color: inkColor(m.color ?? 'red', surface)}]} width={width} height={height} progress={s.p} pen={pen} penOut={i === marks.length - 1 && k === rect.length - 1 ? Math.min(1, Math.max(0, (time.frame - s.end) / time.dur(350))) : 0} />
      )))}
    </div>
  );
};
