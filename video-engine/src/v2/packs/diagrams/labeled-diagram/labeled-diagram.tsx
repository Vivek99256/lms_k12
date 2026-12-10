import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {LShape, LabeledDiagramParams} from './labeled-diagram.meta.ts';
import {Canvas, Title, Txt, accentOf, clamp01, contrastRatio, reveal, titleHeight, useBase, type Base} from '../lib/kit.tsx';
import {layoutDiagram, type DShape} from '../lib/diagram-layout.ts';
import {safePath} from '../lib/svg-path.ts';

export const ShapeView: React.FC<{sh: LShape; i: number; base: Base; p: number}> = ({sh, i, base, p}) => {
  const {s, u} = base;
  if (p <= 0.001) return null;
  const col = accentOf(s, sh.color ?? 0);
  const fill = sh.fill === 'none' ? 'none' : sh.fill === 'solid' ? col.solid : col.soft;
  const stroke = sh.stroke === 'none' ? 'none' : sh.stroke === 'ink' ? s.ink : col.solid;
  const common = {fill: sh.kind === 'line' ? 'none' : fill, stroke, strokeWidth: (sh.width ?? 3) * u, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const, vectorEffect: 'non-scaling-stroke' as const, opacity: p};
  switch (sh.kind) {
    case 'rect': return <rect key={i} x={sh.x} y={sh.y} width={sh.w} height={sh.h} rx={Math.min(sh.w ?? 0, sh.h ?? 0) * 0.06} {...common} />;
    case 'circle': return <circle key={i} cx={sh.x} cy={sh.y} r={sh.r} {...common} />;
    case 'ellipse': return <ellipse key={i} cx={sh.x} cy={sh.y} rx={sh.rx} ry={sh.ry} {...common} />;
    case 'line': return <line key={i} x1={sh.x1} y1={sh.y1} x2={sh.x2} y2={sh.y2} {...common} />;
    case 'polygon': return <polygon key={i} points={(sh.points ?? []).map((q) => q.join(',')).join(' ')} {...common} />;
    case 'path': { const d = safePath(sh.d); return d ? <path key={i} d={d} {...common} /> : null; }
  }
};

export const LabeledDiagram: React.FC<PanelRenderProps<LabeledDiagramParams>> = ({params, time, width, height}) => {
  const base = useBase(width, height);
  const {fs, u, s} = base;
  const top = titleHeight(params.title, fs);
  const lay = useMemo(
    () => layoutDiagram({viewBox: params.viewBox, shapes: params.shapes as DShape[], parts: params.parts, style: params.style}, {width, height, top, fs}),
    [params.viewBox, params.shapes, params.parts, params.style, width, height, top, fs],
  );
  const art = lay.art;
  const partBase = 700 + params.shapes.length * 110;
  const badgeR = fs * 0.62;

  return (
    <Canvas width={width} height={height}>
      <Title title={params.title} base={base} opacity={clamp01(time.progress(undefined, 500) * 2)} />
      <g transform={`translate(${art.x} ${art.y}) scale(${art.scale})`}>
        {params.shapes.map((sh, i) => <ShapeView key={i} sh={sh} i={i} base={base} p={reveal(time, sh.at, i, {baseMs: 200, gapMs: 120, ms: 450})} />)}
      </g>
      {lay.parts.map((pl) => {
        const def = params.parts[pl.i];
        const p = reveal(time, def.at, pl.i, {baseMs: partBase, gapMs: 650, ms: 500});
        if (p <= 0.001) return null;
        const col = accentOf(s, def.color ?? pl.i);
        const lines: React.ReactNode[] = [];
        if (pl.box) {
          const x = pl.align === 'end' ? pl.box.x + pl.box.w : pl.box.x;
          lines.push(<Txt key="l" x={x} y={pl.box.y} text={pl.labelLines} fs={fs} fill={s.ink} weight={700} anchor={pl.align ?? 'start'} vAlign="top" />);
          if (pl.detailLines.length) lines.push(<Txt key="d" x={x} y={pl.box.y + pl.labelLines.length * pl.lh} text={pl.detailLines} fs={fs} fill={s.inkSoft} weight={400} anchor={pl.align ?? 'start'} vAlign="top" />);
        }
        if (lay.mode === 'callouts' && pl.leader) {
          const d = pl.leader.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
          const lp = clamp01(p * 1.4), tp = clamp01((p - 0.35) * 1.6);
          return (
            <g key={pl.i}>
              <path d={d} fill="none" stroke={col.solid} strokeWidth={2.5 * u} strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - lp} />
              <circle cx={pl.anchor.x} cy={pl.anchor.y} r={(5 * u + 3) * lp} fill={col.solid} stroke={s.bg} strokeWidth={2 * u} />
              <g opacity={tp}>{lines}</g>
            </g>
          );
        }
        // legend layout: badge on the drawing and a numbered entry
        const num = String(pl.i + 1);
        const badgeText = contrastRatio(s.bg, col.solid) >= contrastRatio(s.ink, col.solid) ? s.bg : s.ink;
        return (
          <g key={pl.i}>
            <g opacity={p}>
              <circle cx={pl.anchor.x} cy={pl.anchor.y} r={badgeR * p} fill={col.solid} stroke={s.bg} strokeWidth={3 * u} />
              <Txt x={pl.anchor.x} y={pl.anchor.y} text={num} fs={fs * 0.82} fill={badgeText} weight={800} />
            </g>
            {pl.legend && (
              <g opacity={clamp01((p - 0.2) * 1.25)}>
                <circle cx={pl.legend.x + badgeR} cy={pl.legend.y} r={badgeR} fill={col.solid} />
                <Txt x={pl.legend.x + badgeR} y={pl.legend.y} text={num} fs={fs * 0.82} fill={badgeText} weight={800} />
                <Txt x={pl.box!.x} y={pl.box!.y} text={pl.labelLines} fs={fs} fill={s.ink} weight={600} anchor="start" vAlign="top" />
              </g>
            )}
          </g>
        );
      })}
    </Canvas>
  );
};
