import React from 'react';
import {add, compare, mul, q, sub, toNumber, toString as qs, type Q} from '../shared-sample/rational';
import {easeBack, easeInOut, easeOut, prog} from './tokens';

export type LineTheme = {axis: string; tick: string; label: string; sign: string; hop: string; hop2: string; point: string; answer: string; interval: string; dim: string};
export const LINE_DARK: LineTheme = {axis: '#F4F1E8', tick: '#8FB0A6', label: '#F4F1E8', sign: '#FF8C73', hop: '#FFD45E', hop2: '#8CCBFF', point: '#FF8C73', answer: '#6FE3B5', interval: '#8CCBFF', dim: '#8FB0A6'};

/** Stacked fraction (or integer) as SVG text, centred on x, bar on y. Sign sits left of the bar. */
export const SvgFrac: React.FC<{v: Q; x: number; y: number; size: number; color: string; signColor: string; font?: string; weight?: number}> = ({v, x, y, size, color, signColor, font = 'Inter, sans-serif', weight = 600}) => {
  const neg = v.n < 0n;
  const n = (neg ? -v.n : v.n).toString(), d = v.d.toString();
  const common = {fontFamily: font, fontWeight: weight, textAnchor: 'middle' as const, fontSize: size, style: {fontVariantNumeric: 'tabular-nums'}};
  if (v.d === 1n) {
    return <g><text x={x + (neg ? size * 0.2 : 0)} y={y + size * 0.36} fill={color} {...common}>{n}</text>{neg ? <text x={x - size * (0.28 + 0.3 * Math.max(0, n.length - 1) * 0.5)} y={y + size * 0.36} fill={signColor} {...common}>{'\u2212'}</text> : null}</g>;
  }
  const w = Math.max(n.length, d.length) * size * 0.62;
  return (
    <g>
      <text x={x} y={y - size * 0.14} fill={color} {...common}>{n}</text>
      <rect x={x - w / 2 - 2} y={y - size * 0.03} width={w + 4} height={Math.max(2, size * 0.07)} rx={1} fill={color} />
      <text x={x} y={y + size * 0.86} fill={color} {...common}>{d}</text>
      {neg ? <text x={x - w / 2 - size * 0.42} y={y + size * 0.36 - size * 0.2} fill={signColor} {...common}>{'\u2212'}</text> : null}
    </g>
  );
};

export type Hop = {from: Q; to: Q; start: number; dur: number; color?: string; label?: Q | string; lift?: number};
export type NLProps = {
  min: Q; max: Q; step: Q; labelEvery: Q; extraLabels?: Q[];
  x0: number; x1: number; y: number; frame: number; start: number; th?: LineTheme;
  hops?: Hop[]; startPoint?: {at: Q; start: number}; answer?: {at: Q; start: number; label?: boolean};
  interval?: {from: Q; to: Q; start: number; label?: string; closedFrom?: boolean; closedTo?: boolean};
  labelSize?: number;
};

const tickCount = (min: Q, max: Q, step: Q) => { let c = 0; for (let v = min; compare(v, max) <= 0 && c < 400; v = add(v, step)) c++; return c; };
const isMultiple = (v: Q, base: Q) => { const r = mul(v, q(base.d, base.n)); return r.d === 1n; };

export const NumberLine: React.FC<NLProps> = ({min, max, step, labelEvery, extraLabels = [], x0, x1, y, frame, start, th = LINE_DARK, hops = [], startPoint, answer, interval, labelSize = 30}) => {
  const span = toNumber(sub(max, min));
  const X = (v: Q) => x0 + ((toNumber(v) - toNumber(min)) / span) * (x1 - x0);
  const grow = easeInOut(prog(frame, start, 26));
  const total = tickCount(min, max, step);
  const ticks: {v: Q; i: number}[] = [];
  let i = 0;
  for (let v = min; compare(v, max) <= 0 && i < 400; v = add(v, step), i++) ticks.push({v, i});
  const showLabel = (v: Q) => isMultiple(v, labelEvery) || extraLabels.some((e) => compare(e, v) === 0);
  const half = (x1 - x0) * grow;
  return (
    <g>
      {/* axis grows from the left */}
      <line x1={x0 - 30} y1={y} x2={x0 - 30 + (x1 - x0 + 60) * grow} y2={y} stroke={th.axis} strokeWidth={5} strokeLinecap="round" />
      {grow > 0.98 ? <><path d={`M${x1 + 30},${y} l-16,-10 m16,10 l-16,10`} stroke={th.axis} strokeWidth={5} strokeLinecap="round" fill="none" /><path d={`M${x0 - 30},${y} l16,-10 m-16,10 l16,10`} stroke={th.axis} strokeWidth={5} strokeLinecap="round" fill="none" /></> : null}
      {ticks.map(({v, i: k}) => {
        const xx = X(v);
        if (xx - x0 > half + 2) return null;
        const major = showLabel(v);
        const isZero = v.n === 0n;
        const h = isZero ? 26 : major ? 20 : 11;
        return (
          <g key={k}>
            <line x1={xx} y1={y - h} x2={xx} y2={y + h} stroke={major ? th.axis : th.tick} strokeWidth={major ? 4 : 2.5} strokeLinecap="round" />
            {major ? <SvgFrac v={v} x={xx} y={y + 56 + (v.d === 1n ? 6 : 14)} size={labelSize} color={th.label} signColor={th.sign} /> : null}
          </g>
        );
      })}
      {interval ? (() => {
        const p = easeOut(prog(frame, interval.start, 22));
        const xa = X(interval.from), xb = X(interval.to);
        return (
          <g opacity={Math.min(1, p * 2)}>
            <rect x={xa} y={y - 15} width={(xb - xa) * p} height={30} rx={4} fill={th.interval} opacity={0.38} />
            {[[xa, interval.closedFrom], [xb, interval.closedTo]].map(([xx, closed], k) => (
              <circle key={k} cx={xx as number} cy={y} r={11} fill={closed ? th.interval : '#14302B'} stroke={th.interval} strokeWidth={4} opacity={k === 0 ? 1 : p > 0.6 ? 1 : 0} />
            ))}
            {interval.label ? <text x={(xa + xb) / 2} y={y - 40} textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight={600} fontSize={28} fill={th.interval} opacity={p}>{interval.label}</text> : null}
          </g>
        );
      })() : null}
      {void total}
      {/* hops */}
      {hops.map((h, k) => {
        const a = X(h.from), b = X(h.to);
        const lift = h.lift ?? 120;
        const col = h.color ?? th.hop;
        const t = easeInOut(prog(frame, h.start, h.dur));
        if (t <= 0) return null;
        const mx = (a + b) / 2, up = y - 18 - lift;
        const d = `M${a},${y - 14} Q${mx},${up} ${b},${y - 14}`;
        // arrowhead direction = tangent at the end of the curve
        const tx = b - mx, ty = y - 14 - up; const L = Math.hypot(tx, ty); const ux = tx / L, uy = ty / L;
        const ah = 16;
        return (
          <g key={k}>
            <path d={d} pathLength={1} fill="none" stroke={col} strokeWidth={6} strokeLinecap="round" strokeDasharray="1 1" strokeDashoffset={1 - t} />
            {t > 0.97 ? <path d={`M${b},${y - 14} l${-ux * ah - uy * ah * 0.6},${-uy * ah + ux * ah * 0.6} M${b},${y - 14} l${-ux * ah + uy * ah * 0.6},${-uy * ah - ux * ah * 0.6}`} stroke={col} strokeWidth={6} strokeLinecap="round" fill="none" /> : null}
            {h.label !== undefined ? (
              <g opacity={easeOut(prog(frame, h.start + h.dur * 0.35, 14))}>
                {typeof h.label === 'string'
                  ? <text x={mx} y={up - 18 + lift * 0.12} textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight={650} fontSize={34} fill={col}>{h.label}</text>
                  : <g><text x={mx - 44} y={up - 4 + lift * 0.12} textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight={650} fontSize={34} fill={col}>{h.label.n < 0n ? '\u2212' : '+'}</text><SvgFrac v={h.label.n < 0n ? {n: -h.label.n, d: h.label.d} : h.label} x={mx} y={up - 12 + lift * 0.12} size={34} color={col} signColor={col} /></g>}
              </g>
            ) : null}
          </g>
        );
      })}
      {/* moving point: sits on start, then follows each hop in turn */}
      {startPoint ? (() => {
        let pos = X(startPoint.at), lift = 0;
        for (const h of hops) {
          const t = easeInOut(prog(frame, h.start, h.dur));
          if (t > 0) { const a = X(h.from), b = X(h.to); pos = a + (b - a) * t; lift = Math.sin(Math.PI * t) * (h.lift ?? 120) * 0.5; }
        }
        const s = easeBack(prog(frame, startPoint.start, 14));
        const yy = y - lift;
        return <g opacity={Math.min(1, s * 3)}><circle cx={pos} cy={yy} r={15 * Math.max(0, s)} fill={th.point} stroke="#14302B" strokeWidth={4} /></g>;
      })() : null}
      {answer ? (() => {
        const p = easeBack(prog(frame, answer.start, 18));
        const xx = X(answer.at);
        return <g opacity={Math.min(1, p * 2)}><circle cx={xx} cy={y} r={22 * Math.max(0, p)} fill="none" stroke={th.answer} strokeWidth={5} />{answer.label ? <g transform={`translate(0 ${72 * 0})`}><rect x={xx - 46} y={y + 108} width={92} height={4} rx={2} fill={th.answer} opacity={0} /></g> : null}</g>;
      })() : null}
    </g>
  );
};
export {qs as _qs};
