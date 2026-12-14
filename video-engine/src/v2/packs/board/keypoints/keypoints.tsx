import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import {useSurface} from '../../../theme.tsx';
import {FONT_ROLES, defaultMeasurer} from '../../../text/measure.ts';
import {useTextReady} from '../../../text/ready.ts';
import {layoutWrite, type LaidLine, type LineSpec} from '../../../text/layout.ts';
import {TypeLines} from '../../../text/rich-text.tsx';
import {WriteBlock, naturalWriteMs, type WriteItem} from '../../../text/handwrite.tsx';
import {inkColor} from '../colors.ts';
import {pauseFrames, span, spanBefore, startFrame} from '../timing.ts';
import type {KeyPointsParams} from './keypoints.meta.ts';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const BoardKeyPoints: React.FC<PanelRenderProps<KeyPointsParams>> = ({params, time, width, height}) => {
  const surface = useSurface();
  const ready = useTextReady();
  const hand = params.style !== 'type';
  const marker = params.marker ?? 'dot';
  const font = hand ? FONT_ROLES.hand : FONT_ROLES.ui;
  const titleFont = hand ? FONT_ROLES.hand : FONT_ROLES.heading;
  const indent = Math.round(Math.min(110, Math.max(64, width * 0.06)));
  const specs: LineSpec[] = useMemo(() => [
    ...(params.title ? [{text: params.title, scale: 1.2, font: titleFont, gapAfter: 0.5}] : []),
    ...params.points.map((pt) => ({text: pt.text, indent, gapAfter: 0.42})),
  ], [params.title, JSON.stringify(params.points.map((q) => q.text)), indent, hand]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = JSON.stringify([specs, width, height, params.maxSize]);
  const laid = useMemo(() => (ready ? layoutWrite(specs, {width, height, maxSize: params.maxSize ?? 64, minSize: 32, font, measure: defaultMeasurer(), valign: 'middle'}) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the serialised inputs
    [ready, key]);
  if (!laid) return null;

  const off = params.title ? 1 : 0;
  const linesOf = (src: number): LaidLine[] => laid.lines.filter((l) => l.src === src);
  const gap = pauseFrames(time, params.gapMs ?? 700);
  type Slot = {src: number; start: number; end: number; p: number; ms: number};
  const slots: Slot[] = [];
  let cursor = pauseFrames(time, 300);
  const ordered = [...(params.title ? [{src: 0, at: params.start}] : []), ...params.points.map((pt, i) => ({src: i + off, at: pt.at}))];
  ordered.forEach((o, k) => {
    const isTitle = params.title && k === 0;
    const items: WriteItem[] = linesOf(o.src).map((l) => ({kind: 'text', text: l.text, x: l.x, baseline: l.baseline, size: l.size, font}));
    const words = linesOf(o.src).reduce((n, l) => n + l.words.length, 0);
    const markerMs = isTitle || marker === 'number' ? 0 : 420;
    const ms = (hand ? naturalWriteMs(items, params.cps ?? 7) : 300 + words * 110) + markerMs;
    const s0 = startFrame(time, o.at, k === 0 ? cursor : cursor + gap);
    const sp = spanBefore(time, s0, ms, ordered[k + 1] ? time.at(ordered[k + 1].at) : null);
    cursor = sp.end;
    slots.push({src: o.src, start: s0, end: sp.end, p: sp.p, ms});
  });

  const dim = params.dim ?? 0.55;
  return (
    <div style={{position: 'relative', width, height}}>
      {slots.map((slot, k) => {
        const isTitle = !!params.title && k === 0;
        const lines = linesOf(slot.src);
        if (!lines.length) return null;
        const first = lines[0];
        const pointIndex = slot.src - off;
        const accent = isTitle ? inkColor('blue', surface) : surface.accents[pointIndex % surface.accents.length].solid;
        const textColor = isTitle ? accent : inkColor(params.points[pointIndex]?.color, surface);
        const next = slots[k + 1];
        const opacity = next && !isTitle ? 1 - (1 - dim) * span(time, next.start, 350).p : 1;
        const m = first.size * 0.62;
        const mx = first.x - indent + (indent - m) / 2 - 4, my = first.baseline - 0.74 * first.size + (0.74 * first.size - m) / 2 + 0.06 * first.size;
        const textItems: WriteItem[] = lines.map((l) => ({kind: 'text', text: l.text, x: l.x, baseline: l.baseline, size: l.size, font, color: textColor}));
        const markerItem = ((): WriteItem | null => {
          if (isTitle) return null;
          if (marker === 'number') return {kind: 'text', text: `${pointIndex + 1}.`, x: first.x - indent, baseline: first.baseline, size: first.size, font, color: accent};
          if (marker === 'tick') return {kind: 'mark', spec: {kind: 'tick', rect: {x: mx, y: my, w: m, h: m}, width: Math.max(4, first.size * 0.09), seed: pointIndex + 3}, color: accent};
          if (marker === 'arrow') return {kind: 'mark', spec: {kind: 'arrow', from: {x: mx - 2, y: my + m / 2}, to: {x: mx + m * 1.05, y: my + m / 2}, width: Math.max(4, first.size * 0.085), seed: pointIndex + 5}, color: accent};
          return {kind: 'mark', spec: {kind: 'circle', rect: {x: mx + m * 0.4, y: my + m * 0.4, w: m * 0.2, h: m * 0.2}, width: Math.max(4.5, first.size * 0.1), seed: pointIndex + 7}, color: accent};
        })();
        const markerShare = markerItem && markerItem.kind === 'mark' ? 420 / slot.ms : 0;
        const markerP = markerShare ? clamp01(slot.p / markerShare) : 1;
        const textP = markerShare ? clamp01((slot.p - markerShare) / (1 - markerShare)) : slot.p;
        const done = k === slots.length - 1 ? clamp01((time.frame - slot.end) / time.dur(350)) : 0;
        return (
          <div key={slot.src} style={{position: 'absolute', left: 0, top: 0, width, height, opacity}}>
            {markerItem && markerItem.kind === 'mark' && <WriteBlock items={[markerItem]} width={width} height={height} progress={markerP} pen={hand && markerP < 1} />}
            {hand
              ? <WriteBlock items={markerItem && markerItem.kind === 'text' ? [markerItem, ...textItems] : textItems} width={width} height={height} progress={textP} pen penOut={done} />
              : (
                <>
                  {markerItem && markerItem.kind === 'text' && <TypeLines lines={[{text: markerItem.text, src: 0, sub: 0, x: markerItem.x, baseline: markerItem.baseline, size: markerItem.size, width: 0, lineHeight: 0, words: [{text: markerItem.text, index: 0, x0: markerItem.x, x1: markerItem.x}]}]} width={width} height={height} fonts={[FONT_ROLES.uiBold]} colors={[accent]} reveal={clamp01(textP * 6)} />}
                  <TypeLines lines={lines} width={width} height={height} fonts={[isTitle ? titleFont : font]} colors={[textColor]} reveal={markerShare ? textP : slot.p} />
                </>
              )}
          </div>
        );
      })}
    </div>
  );
};
