import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import {useSurface} from '../../../theme.tsx';
import {FONT_ROLES, defaultMeasurer} from '../../../text/measure.ts';
import {useTextReady} from '../../../text/ready.ts';
import {layoutWrite, type LineSpec} from '../../../text/layout.ts';
import {TypeLines, type WordHighlight} from '../../../text/rich-text.tsx';
import {inkColor, softColor} from '../colors.ts';
import {pauseFrames, span, startFrame} from '../timing.ts';
import {bodyOf, headOf, type TextParams} from './text.meta.ts';

export const BoardText: React.FC<PanelRenderProps<TextParams>> = ({params, time, width, height}) => {
  const surface = useSurface();
  const ready = useTextReady();
  const head = headOf(params), body = bodyOf(params);
  const definition = params.term !== undefined;
  const barW = definition ? Math.max(6, Math.round(width * 0.006)) : 0;
  const innerLeft = definition ? barW + Math.round(width * 0.045) : 0;
  const specs: LineSpec[] = useMemo(() => [
    ...(head ? [{text: head, scale: definition ? 1.3 : 1.4, font: FONT_ROLES.heading, gapAfter: 0.32}] : []),
    ...body.map((t) => ({text: t, gapAfter: 0.3})),
  ], [head, body.join('\u0001'), definition]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = JSON.stringify([specs, width, height, params.maxSize, params.align, params.valign]);
  const laid = useMemo(() => (ready ? layoutWrite(specs, {width: width - innerLeft, height, maxSize: params.maxSize ?? 56, minSize: 32, font: FONT_ROLES.ui, measure: defaultMeasurer(), align: params.align, valign: params.valign}) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the serialised inputs
    [ready, key]);
  if (!laid) return null;

  const headSrc = head ? 0 : -1;
  const bodySrc = (par: number) => (head ? 1 : 0) + par;
  const words = laid.lines.reduce((n, l) => n + l.words.length, 0);
  const revealMs = params.revealMs ?? Math.min(6000, 400 + words * 110);
  const start = startFrame(time, params.enter, pauseFrames(time, 300));
  const reveal = params.reveal === 'none' ? 1 : span(time, start, revealMs).p;
  const revealEnd = params.reveal === 'none' ? 0 : start + time.dur(revealMs);

  const hls: WordHighlight[] = [];
  (params.highlights ?? []).forEach((h) => {
    const s = startFrame(time, h.at, revealEnd);
    const p = span(time, s, h.ms ?? 450).p;
    hls.push({src: bodySrc(h.paragraph ?? 0), from: h.from, to: h.to, progress: p, color: softColor(h.color ?? 'amber', surface)});
  });
  if (params.follow && time.activeToken && (params.follow.sentence === undefined || params.follow.sentence === time.activeToken.sentence)) {
    // the spoken word, counted over all body words in reading order
    let idx = time.activeToken.token - (params.follow.offset ?? 0);
    if (idx >= 0) {
      for (let par = 0; par < body.length; par++) {
        const n = body[par].split(/\s+/).filter(Boolean).length;
        if (idx < n) { hls.push({src: bodySrc(par), from: idx, progress: 1, color: softColor(params.follow.color ?? 'amber', surface)}); break; }
        idx -= n;
      }
    }
  }
  const fonts = [...(head ? [FONT_ROLES.heading] : []), ...body.map(() => FONT_ROLES.ui)];
  const accent = inkColor(params.color ?? (definition ? 'blue' : undefined), surface);
  const colors = [...(head ? [accent] : []), ...body.map(() => surface.ink)];
  void headSrc;
  const top = laid.lines.length ? Math.min(...laid.lines.map((l) => l.baseline - 0.9 * l.size)) : 0;
  const bottom = laid.lines.length ? Math.max(...laid.lines.map((l) => l.baseline + 0.3 * l.size)) : 0;
  return (
    <div style={{position: 'relative', width, height}}>
      {definition && <div style={{position: 'absolute', left: Math.round(width * 0.02), top, width: barW, height: bottom - top, background: accent, borderRadius: barW / 2, transformOrigin: 'top', transform: `scaleY(${Math.min(1, reveal * 3)})`}} />}
      <div style={{position: 'absolute', left: innerLeft, top: 0, width: width - innerLeft, height}}>
        <TypeLines lines={laid.lines} width={width - innerLeft} height={height} fonts={fonts} colors={colors} highlights={hls} reveal={reveal} />
      </div>
    </div>
  );
};
