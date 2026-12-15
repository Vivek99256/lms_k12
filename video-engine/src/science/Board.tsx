// A 2D panel beside the 3D picture, for what is clearer as text or a chart than as a scene: worked equations, a graph, a quiz, a sort into
// two groups, and a particle-size scale. Rows and marks appear on their spoken words. Same card language as the scene labels.
import React from 'react';
import type {Anchor, Board as BoardSpec, BoardItem} from './types.ts';
import {clamp, smooth, timeOf, windowAlpha, type Spoken} from './timeline.ts';

const FONT = 'Inter, "Segoe UI", Arial, sans-serif';
const C = {panel: 'rgba(12,16,40,0.9)', line: 'rgba(255,255,255,0.16)', text: '#FFFFFF', muted: '#AEB7CF', term: '#F2A33A', name: '#6F86FF', answer: '#3FBF7F'};

const appear = (t: number, a: number) => ({op: smooth((t - a) / 0.35), dy: (1 - smooth((t - a) / 0.35)) * 12});

const Check: React.FC<{s: number}> = ({s}) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={C.answer} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
);

export const BoardView: React.FC<{board: BoardSpec; sents: Spoken[]; t: number; start: number; end: number; w: number; h: number}> = ({board, sents, t, start, end, w, h}) => {
  const k = w / 1920;
  const T = (a: Anchor | undefined, d: number) => (a ? timeOf(a, sents) : d);
  const firstRow = [...(board.items ?? []), ...(board.columns ?? []).flatMap((c) => c.items)].map((it) => T(it.at, Infinity));
  const opens = T(board.at, start);
  // list, equation and sort cards open just before their first row is spoken, never as an empty card
  const a0 = firstRow.length && board.kind !== 'quiz' ? Math.max(opens, Math.min(...firstRow) - 0.6) : opens, a1 = T(board.until, end + 1);
  const op = windowAlpha(t, a0, a1, 0.4, 0.35);
  if (op <= 0) return null;
  const left = board.side === 'left';
  const W = 800 * k, top = 130 * k, H = h - top - 200 * k;
  const tall = board.kind === 'graph';
  const x = left ? 80 * k : w - W - 80 * k;
  const row = (it: BoardItem, i: number) => {
    const at = T(it.at, a0); const {op: o, dy} = appear(t, at);
    const color = it.tone === 'term' ? C.term : it.tone === 'muted' ? C.muted : C.text;
    const box = it.tone === 'answer';
    return (
      <div key={i} style={{opacity: o, transform: `translateY(${dy * k}px)`, fontSize: (it.big ? 48 : 36) * k, fontWeight: it.big ? 700 : 600, color, lineHeight: 1.3,
        fontVariantNumeric: 'tabular-nums', padding: box ? `${8 * k}px ${18 * k}px` : 0, border: box ? `${3 * k}px solid ${C.answer}` : 'none', borderRadius: 14 * k, alignSelf: 'flex-start'}}>{it.text}</div>
    );
  };
  let body: React.ReactNode = null;
  if (board.kind === 'list' || board.kind === 'equation') {
    body = <div style={{display: 'flex', flexDirection: 'column', gap: (board.kind === 'equation' ? 22 : 18) * k}}>{(board.items ?? []).map(row)}</div>;
  } else if (board.kind === 'quiz') {
    const oa = T(board.optionsAt, a0), ra = T(board.revealAt, Infinity);
    const revealed = smooth((t - ra) / 0.4);
    const think = clamp((t - oa) / Math.max(0.5, ra - oa));
    body = (
      <div style={{display: 'flex', flexDirection: 'column', gap: 18 * k}}>
        <div style={{fontSize: 36 * k, fontWeight: 600, color: C.text, lineHeight: 1.3}}>{board.question}</div>
        {(board.options ?? []).map((o, i) => {
          const {op: oo, dy} = appear(t, oa + i * 0.35);
          const right = i === board.answer;
          const dim = right ? 1 : 1 - 0.55 * revealed;
          return (
            <div key={i} style={{opacity: oo * dim, transform: `translateY(${dy * k}px)`, display: 'flex', alignItems: 'center', gap: 18 * k, padding: `${14 * k}px ${20 * k}px`, borderRadius: 16 * k,
              border: `${3 * k}px solid ${right && revealed > 0 ? `rgba(63,191,127,${0.3 + 0.7 * revealed})` : C.line}`, background: 'rgba(255,255,255,0.04)'}}>
              <div style={{width: 46 * k, height: 46 * k, borderRadius: 12 * k, background: right && revealed > 0.5 ? C.answer : 'rgba(255,255,255,0.1)', color: C.text, fontWeight: 700, fontSize: 28 * k, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{String.fromCharCode(65 + i)}</div>
              <div style={{flex: 1, fontSize: 34 * k, fontWeight: 600, color: C.text}}>{o}</div>
              {right && revealed > 0.5 ? <Check s={36 * k} /> : null}
            </div>
          );
        })}
        {t > oa && t < ra + 0.3 ? <div style={{height: 6 * k, borderRadius: 3 * k, background: 'rgba(255,255,255,0.1)', marginTop: 6 * k}}><div style={{height: '100%', width: `${think * 100}%`, borderRadius: 3 * k, background: C.name}} /></div> : null}
      </div>
    );
  } else if (board.kind === 'sort') {
    body = (
      <div style={{display: 'flex', gap: 22 * k}}>
        {(board.columns ?? []).map((c, i) => (
          <div key={i} style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 14 * k, padding: 18 * k, borderRadius: 16 * k, border: `${2 * k}px solid ${C.line}`, background: 'rgba(255,255,255,0.03)'}}>
            <div style={{fontSize: 34 * k, fontWeight: 700, color: i === 0 ? C.name : C.term}}>{c.title}</div>
            {c.items.map((it, j) => { const {op: o, dy} = appear(t, T(it.at, a0)); return (
              <div key={j} style={{opacity: o, transform: `translateY(${dy * k}px)`, fontSize: 30 * k, fontWeight: 600, color: C.text, padding: `${10 * k}px ${16 * k}px`, borderRadius: 12 * k, background: 'rgba(255,255,255,0.08)'}}>{it.text}</div>
            ); })}
          </div>
        ))}
      </div>
    );
  } else if (board.kind === 'graph' && board.axes) {
    const ax = board.axes, gw = W - 230 * k, gh = H - 230 * k, ox = 110 * k, oy = gh + 20 * k;
    const px = (v: number) => ox + (v / ax.xMax) * gw, py = (v: number) => oy - (v / ax.yMax) * gh;
    const ticks = (max: number, step: number) => Array.from({length: Math.floor(max / step) + 1}, (_, i) => i * step);
    body = (
      <svg width={W - 60 * k} height={gh + 110 * k} style={{overflow: 'visible'}}>
        {ticks(ax.yMax, ax.yStep).map((v) => <g key={'y' + v}><line x1={ox} x2={ox + gw} y1={py(v)} y2={py(v)} stroke={C.line} strokeWidth={1.5 * k} /><text x={ox - 14 * k} y={py(v) + 9 * k} fill={C.muted} fontSize={24 * k} textAnchor="end" fontFamily={FONT}>{v}</text></g>)}
        {ticks(ax.xMax, ax.xStep).map((v) => <text key={'x' + v} x={px(v)} y={oy + 36 * k} fill={C.muted} fontSize={24 * k} textAnchor="middle" fontFamily={FONT}>{v}</text>)}
        <line x1={ox} x2={ox + gw} y1={oy} y2={oy} stroke="#FFFFFF" strokeWidth={2.5 * k} />
        <line x1={ox} x2={ox} y1={oy} y2={py(ax.yMax)} stroke="#FFFFFF" strokeWidth={2.5 * k} />
        <text x={ox + gw / 2} y={oy + 80 * k} fill={C.text} fontSize={28 * k} textAnchor="middle" fontFamily={FONT} fontWeight={600}>{ax.x}</text>
        <text x={ox - 80 * k} y={py(ax.yMax / 2)} fill={C.text} fontSize={28 * k} textAnchor="middle" fontFamily={FONT} fontWeight={600} transform={`rotate(-90 ${ox - 80 * k} ${py(ax.yMax / 2)})`}>{ax.y}</text>
        {(board.series ?? []).map((s, i) => {
          const f = T(s.from, a0), to = T(s.to, f + 1.5);
          const u = smooth((t - f) / Math.max(0.2, to - f));
          if (u <= 0) return null;
          const pts = s.points; const n = (pts.length - 1) * u; const whole = Math.floor(n); const part = n - whole;
          const drawn = pts.slice(0, whole + 1).map(([a, b]) => [px(a), py(b)] as [number, number]);
          if (whole + 1 < pts.length) { const [a0x, a0y] = pts[whole], [a1x, a1y] = pts[whole + 1]; drawn.push([px(a0x + (a1x - a0x) * part), py(a0y + (a1y - a0y) * part)]); }
          return <polyline key={i} points={drawn.map((p) => p.join(',')).join(' ')} fill="none" stroke={C.name} strokeWidth={6 * k} strokeLinecap="round" strokeLinejoin="round" />;
        })}
        {(board.marks ?? []).map((m, i) => { const o = smooth((t - T(m.at, a0)) / 0.35);
          // a point with the curve continuing up and to the right gets its caption below, off the line
          const below = (board.marks ?? []).some((q) => q.x > m.x && q.y >= m.y);
          return o > 0 ? (
          <g key={'m' + i} opacity={o}>
            <line x1={px(m.x)} x2={px(m.x)} y1={oy} y2={py(m.y)} stroke={C.term} strokeWidth={2 * k} strokeDasharray={`${8 * k} ${7 * k}`} />
            <line x1={ox} x2={px(m.x)} y1={py(m.y)} y2={py(m.y)} stroke={C.term} strokeWidth={2 * k} strokeDasharray={`${8 * k} ${7 * k}`} />
            <circle cx={px(m.x)} cy={py(m.y)} r={11 * k} fill={C.term} />
            <text x={px(m.x) + (px(m.x) > ox + gw * 0.6 && !below ? -18 : 18) * k} y={py(m.y) + (below ? 46 : -22) * k} fill={C.text} fontSize={30 * k} fontWeight={700} textAnchor={px(m.x) > ox + gw * 0.6 && !below ? 'end' : 'start'} fontFamily={FONT}>{m.text}</text>
          </g>
        ) : null; })}
      </svg>
    );
  } else if (board.kind === 'scale') {
    // log ruler 0.1 nm .. 100 000 nm
    const gw = W - 120 * k, ox = 50 * k, ry = 420 * k;
    const lx = (nm: number) => ox + ((Math.log10(nm) + 1) / 6) * gw;
    const ticks = [0.1, 1, 10, 100, 1000, 10000, 100000];
    body = (
      <svg width={W - 60 * k} height={540 * k} style={{overflow: 'visible'}}>
        <line x1={ox} x2={ox + gw} y1={ry} y2={ry} stroke="#FFFFFF" strokeWidth={3 * k} />
        {ticks.map((v) => <g key={v}><line x1={lx(v)} x2={lx(v)} y1={ry - 12 * k} y2={ry + 12 * k} stroke="#FFFFFF" strokeWidth={2.5 * k} /><text x={lx(v)} y={ry + 48 * k} fill={v === 1 || v === 1000 ? C.text : C.muted} fontSize={(v === 1 || v === 1000 ? 26 : 20) * k} fontWeight={v === 1 || v === 1000 ? 700 : 500} textAnchor="middle" fontFamily={FONT}>{v >= 1 ? `${v.toLocaleString('en-IN')} nm` : `${v} nm`}</text></g>)}
        {(board.bands ?? []).map((b, i) => { const o = smooth((t - T(b.at, a0)) / 0.4); if (o <= 0) return null; const x0 = lx(Math.max(0.1, b.from)), x1 = lx(Math.min(100000, b.to)); const y = ry - 80 * k - i * 110 * k; return (
          <g key={i} opacity={o}>
            <rect x={x0} y={y} width={Math.max(4 * k, (x1 - x0) * clamp((t - T(b.at, a0)) / 0.6))} height={50 * k} rx={10 * k} fill={b.color} opacity={0.9} />
            <text x={x0 > ox + gw * 0.45 ? x1 : x0} y={y - 12 * k} fill="#FFFFFF" fontSize={26 * k} fontWeight={700} textAnchor={x0 > ox + gw * 0.45 ? 'end' : 'start'} fontFamily={FONT}>{b.text}</text>
          </g>
        ); })}
        <text x={ox} y={ry + 100 * k} fill={C.muted} fontSize={22 * k} fontFamily={FONT}>Particle size (each step is ten times larger)</text>
      </svg>
    );
  }
  return (
    <div style={{position: 'absolute', left: x, top, width: W, height: tall ? H : undefined, maxHeight: H, opacity: op, background: C.panel, border: `${2 * k}px solid ${C.line}`, borderRadius: 22 * k, padding: `${30 * k}px ${36 * k}px`,
      boxSizing: 'border-box', fontFamily: FONT, display: 'flex', flexDirection: 'column', gap: 22 * k, boxShadow: '0 10px 30px rgba(0,0,0,0.35)'}}>
      {board.title ? <div style={{fontSize: 40 * k, fontWeight: 700, color: C.text}}>{board.title}</div> : null}
      <div style={{flex: tall ? 1 : undefined, position: 'relative'}}>{body}</div>
    </div>
  );
};
