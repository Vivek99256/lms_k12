import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {TimelineParams} from './timeline.meta.ts';
import {Canvas, Title, Txt, accentOf, clamp01, lerp, readable, reveal, titleHeight, useBase, window01} from '../lib/kit.tsx';
import {layoutTimeline, type TLItem} from '../lib/timeline-layout.ts';

export const Timeline: React.FC<PanelRenderProps<TimelineParams>> = ({params, time, width, height}) => {
  const base = useBase(width, height);
  const {fs, u, s} = base;
  const top = titleHeight(params.title, fs);
  const lay = useMemo(
    () => layoutTimeline({events: params.events, scale: params.scale, orientation: params.orientation}, {width, height, top, fs}),
    [params.events, params.scale, params.orientation, width, height, top, fs],
  );
  const dotR = 8 * u + 3;
  const horiz = lay.orient === 'horizontal';
  const axisP = time.progress(undefined, 900, {easing: 'inOut', fallbackMs: 200});
  const fp = params.focus ? time.progress(params.focus.at, 700, {easing: 'inOut', fallbackMs: 5000}) : 0;
  const focusIdx = params.focus?.index ?? -1;

  const item = (it: TLItem) => {
    const e = params.events[it.i];
    const p = reveal(time, e.at, it.i, {baseMs: 700, gapMs: 650, ms: 550});
    if (p <= 0.001) return null;
    const col = accentOf(s, e.color ?? 0).solid;
    const isFocus = it.i === focusIdx;
    const dim = focusIdx >= 0 && !isFocus ? lerp(1, 0.4, fp) : 1;
    const em = isFocus ? fp : 0;
    const stemP = window01(p, 0, 0.6), textP = window01(p, 0.35, 1);
    const stemD = it.stem.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
    const slide = (1 - textP) * fs * 0.35 * (horiz ? (it.side === 0 ? 1 : -1) : -1);
    const inkCol = s.ink;
    const lines: React.ReactNode[] = [];
    let y = it.box.y;
    const place = (arr: string[], fill: string, weight: number) => {
      if (!arr.length) return;
      lines.push(<Txt key={'l' + lines.length} x={it.textX + (horiz ? 0 : slide)} y={y + (horiz ? slide : 0)} text={arr} fs={fs} fill={fill} weight={weight} anchor={it.align} vAlign="top" />);
      y += arr.length * it.lh;
    };
    if (horiz) place(it.dateLines, readable(s, col), 700);
    place(it.labelLines, inkCol, isFocus && em > 0.5 ? 800 : 700);
    place(it.detailLines, s.inkSoft, 400);
    const span = it.spanEnd;
    return (
      <g key={it.i} opacity={dim}>
        {span && <line x1={it.dot.x} y1={it.dot.y} x2={lerp(it.dot.x, span.x, p)} y2={lerp(it.dot.y, span.y, p)} stroke={col} strokeWidth={dotR * 1.5} strokeLinecap="round" opacity={0.85} />}
        <path d={stemD} fill="none" stroke={isFocus && em > 0.5 ? col : s.inkSoft} strokeWidth={(isFocus ? 3.5 : 2.5) * u} strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - stemP} opacity={0.9} />
        {!span && <circle cx={it.dot.x} cy={it.dot.y} r={dotR * p * (1 + 0.35 * em)} fill={col} stroke={s.bg} strokeWidth={3 * u} />}
        {span && <circle cx={it.dot.x} cy={it.dot.y} r={dotR * 0.7 * p} fill={s.bg} />}
        {isFocus && em > 0.01 && <circle cx={it.dot.x} cy={it.dot.y} r={dotR * 2.1} fill="none" stroke={col} strokeWidth={3 * u} opacity={em} />}
        <g opacity={textP}>
          {lines}
          {!horiz && it.dateBox && it.dateLines.length > 0 && <Txt x={it.dateBox.x + it.dateBox.w} y={it.dateBox.y + it.dateBox.h / 2} text={it.dateLines} fs={fs} fill={readable(s, col)} weight={700} anchor="end" />}
        </g>
      </g>
    );
  };

  const a = lay.axis;
  return (
    <Canvas width={width} height={height}>
      <Title title={params.title} base={base} opacity={clamp01(time.progress(undefined, 500) * 2)} />
      <line x1={a.x1} y1={a.y1} x2={lerp(a.x1, a.x2, axisP)} y2={lerp(a.y1, a.y2, axisP)} stroke={s.inkSoft} strokeWidth={4 * u} strokeLinecap="round" />
      {lay.ticks.map((t, i) => (
        <g key={'t' + i} opacity={axisP}>
          {horiz ? <line x1={t.x} y1={t.y - 7 * u} x2={t.x} y2={t.y + 7 * u} stroke={s.inkSoft} strokeWidth={2.5 * u} /> : <line x1={t.x - 7 * u} y1={t.y} x2={t.x + 7 * u} y2={t.y} stroke={s.inkSoft} strokeWidth={2.5 * u} />}
          {t.label && <Txt x={t.tx} y={t.ty} text={t.label} fs={fs * 0.88} fill={s.inkSoft} halo={s.bg} anchor={t.anchor} weight={500} />}
        </g>
      ))}
      {lay.items.map(item)}
    </Canvas>
  );
};
