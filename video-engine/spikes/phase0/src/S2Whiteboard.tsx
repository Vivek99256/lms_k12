import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import tp from '../generated/textpaths.json';
import naive from '../generated/naive-opentype.json';
import {BoardSurface, surfaceColors, type Surface} from './Board';
import {HandText, InkFilter, type HandMode, type ShapedItem} from './HandText';
import {FONT_SANS} from './tokens';

const T = tp as unknown as Record<string, ShapedItem>;
export type S2Props = {mode: HandMode; surface: Surface; hindi?: 'hi_kalam' | 'hi_noto'; gujarati?: 'gu_mukta' | 'gu_noto'};
// writing window: frames 12..192 (6 s). stills at 25/50/75/100 % land on 57, 102, 147, 192.
export const WRITE_START = 12, WRITE_END = 192;

export const S2Whiteboard: React.FC<S2Props> = ({mode, surface, hindi = 'hi_kalam', gujarati = 'gu_mukta'}) => {
  const frame = useCurrentFrame();
  const c = surfaceColors(surface);
  const span = WRITE_END - WRITE_START;
  const a = (f0: number, f1: number) => ({start: WRITE_START + span * f0, dur: span * (f1 - f0)});
  return (
    <BoardSurface surface={surface}>
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        <InkFilter />
        <HandText id="hi" frame={frame} item={T[hindi]} x={150} baseline={300} size={hindi === 'hi_kalam' ? 190 : 170} color={c.a} mode={mode} {...a(0, 0.3)} />
        <HandText id="gu" frame={frame} item={T[gujarati]} x={150} baseline={560} size={gujarati === 'gu_mukta' ? 175 : 165} color={c.b} mode={mode} {...a(0.3, 0.55)} />
        <HandText id="eq" frame={frame} item={T.eq_hyphen} x={130} baseline={850} size={150} color={c.ink} mode={mode} {...a(0.55, 1)} />
      </svg>
    </BoardSurface>
  );
};

/** Static evidence for complex-script shaping: opentype.js (no shaping) vs HarfBuzz vs the browser's own HTML text. */
export const S2Shaping: React.FC = () => {
  const rows: {label: string; d?: string; item?: ShapedItem; html?: string; font?: string; w: number; size: number; y: number; upem: number; color: string; naive?: boolean}[] = [];
  const bg = '#F7F8F6';
  const col = '#1B2540', bad = '#B91C1C', good = '#0F766E';
  const row = (y: number, label: string, node: React.ReactNode) => (
    <g key={label}><text x={60} y={y - 120} fontFamily={FONT_SANS} fontSize={26} fill="#667085">{label}</text>{node}</g>
  );
  const glyphRow = (item: ShapedItem, x: number, y: number, size: number, color: string) => (
    <g transform={`translate(${x} ${y}) scale(${size / item.upem})`}>{item.glyphs.map((g, i) => <path key={i} d={g.d} fill={color} transform={`translate(${g.x} ${-g.y}) scale(1 -1)`} />)}</g>
  );
  const naiveRow = (key: keyof typeof naive, x: number, y: number, size: number, color: string) => {
    const n = naive[key]; return <path d={n.d} fill={color} transform={`translate(${x} ${y}) scale(${size / n.upem})`} />;
  };
  void rows;
  return (
    <AbsoluteFill style={{background: bg, fontFamily: FONT_SANS}}>
      <div style={{position: 'absolute', left: 60, top: 36, fontSize: 40, fontWeight: 700, color: col}}>S2 · complex-script shaping: परिमेय संख्या / સંમેય સંખ્યા</div>
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        {row(250, 'opentype.js 2.0.0, glyph per code point (no shaping): 13 glyphs, i-matra stays after the consonant, kh+virama+ya not conjoined', naiveRow('hi_noto', 60, 250, 120, bad))}
        {row(250, '', <g />)}
        {row(250, '', <g />)}
        {row(420, 'HarfBuzz (harfbuzzjs 1.6.4, build-time) to SVG paths, Noto Sans Devanagari: 12 shaped glyphs', glyphRow(T.hi_noto, 60, 420, 120, good))}
        {row(590, 'opentype.js, Noto Sans Gujarati, no shaping: 12 glyphs (anusvara/conjunct unresolved)', naiveRow('gu_noto', 60, 590, 120, bad))}
        {row(760, 'HarfBuzz paths, Noto Sans Gujarati: 10 shaped glyphs', glyphRow(T.gu_noto, 60, 760, 120, good))}
      </svg>
      <div style={{position: 'absolute', left: 1180, top: 160, width: 700, color: col}}>
        <div style={{fontSize: 24, color: '#667085', marginBottom: 6}}>Browser text (Chrome HarfBuzz), same fonts</div>
        <div style={{fontFamily: 'NotoDeva', fontSize: 120, lineHeight: 1.25, color: good}}>परिमेय संख्या</div>
        <div style={{fontFamily: 'NotoGuj', fontSize: 120, lineHeight: 1.25, color: good}}>સંમેય સંખ્યા</div>
        <div style={{fontFamily: 'Kalam', fontSize: 120, lineHeight: 1.25, color: good}}>परिमेय संख्या</div>
        <div style={{fontFamily: 'MuktaVaani', fontSize: 120, lineHeight: 1.25, color: good}}>સંમેય સંખ્યા</div>
      </div>
    </AbsoluteFill>
  );
};

/** The three reveal methods on the same text at the same frame, for a direct comparison. Writing window 10..130. */
export const S2Compare: React.FC = () => {
  const frame = useCurrentFrame();
  const c = surfaceColors('green');
  const modes: HandMode[] = ['clip', 'dash', 'trace'];
  return (
    <BoardSurface surface="green">
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        <InkFilter />
        {modes.map((m, i) => (
          <g key={m}>
            <text x={60} y={250 + i * 300 + 75} fontFamily={FONT_SANS} fontSize={26} fill={c.dim}>{m === 'clip' ? 'A. slanted wipe + pen on the ink' : m === 'dash' ? 'B. outline stroke-dashoffset, then fill' : 'C. thick stroke along the outline, clipped to the glyph'}</text>
            <HandText id={`k${m}`} frame={frame} item={T.hi_kalam} x={60} baseline={250 + i * 300} size={140} color={c.a} mode={m} start={10} dur={110} />
            <HandText id={`e${m}`} frame={frame} item={T.eq_hyphen} x={820} baseline={250 + i * 300} size={110} color={c.ink} mode={m} start={10} dur={110} />
          </g>
        ))}
      </svg>
    </BoardSurface>
  );
};
