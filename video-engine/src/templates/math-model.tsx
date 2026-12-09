// math_model: a number line or fraction bars drawn from the numbers the narration talks about. Each item of params.items is one number
// ("-3/4", "0.5", "2/5"); beats that name items (animation_sequence `items`) make the point drop onto the line, or the bar fill, exactly while
// that number is spoken. Nothing is decorative: every mark is a number from the plan.
import React from 'react';
import {C, accent} from '../lib/theme';
import {ease, tween} from '../lib/anim';
import {fitSize, pairs, str, useScene} from '../components/scene';
import {Card, Layer, Text} from '../components/ui';

/** "-3/4", "0.5", "−2", "5/2" as a number, or null when the label is not a plain number or fraction. */
export function parseValue(label: string): {value: number; n: number | null; d: number | null} | null {
  const t = label.replace(/[−–]/g, '-').replace(/\s+/g, '');
  const m = t.match(/^([-+]?)(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const a = Number(m[2]);
  const b = m[3] === undefined ? 1 : Number(m[3]);
  if (!isFinite(a) || !isFinite(b) || b === 0) return null;
  const whole = Number.isInteger(a) && Number.isInteger(b);
  return {value: (sign * a) / b, n: whole ? sign * a : null, d: whole ? b : null};
}

export const MathModel: React.FC = () => {
  const {params, startOf, appear, frame, fps, focus} = useScene();
  const kind = str(params.kind) === 'fraction_bar' ? 'fraction_bar' : 'number_line';
  const items = pairs(params.items).slice(0, kind === 'fraction_bar' ? 4 : 6);
  const n = items.length;
  const parsed = items.map((it) => parseValue(it.label));
  const starts = items.map((_, i) => startOf(i, n));
  const lit = focus ? focus.slots.filter((s) => s >= 0 && s < n) : [];
  // Without named items the latest item that has appeared is the focus.
  const entered = starts.reduce((a, s, i) => (frame >= s ? i : a), -1);
  const activeIdx = focus ? (lit.length ? lit[lit.length - 1] : -1) : entered;

  if (kind === 'fraction_bar') {
    const rows = items.length;
    const rowH = Math.min(96, Math.floor(520 / Math.max(1, rows)) - 36);
    const top = 250 + Math.max(0, (4 - rows)) * 40;
    return (
      <>
        {items.map((it, i) => {
          const f = parsed[i];
          const p = appear(starts[i]);
          const d = f && f.d ? Math.min(12, Math.max(1, f.d)) : 1;
          const nn = f && f.n !== null && f.d ? Math.max(0, Math.min(f.n, d * 2)) : 0;
          const bars = Math.max(1, Math.ceil(nn / d));
          const y = top + i * (rowH + 40);
          const a = accent(i);
          const on = lit.includes(i) || (!focus && i === activeIdx);
          const barW = 1000;
          return (
            <React.Fragment key={i}>
              <div style={{position: 'absolute', left: 130, top: y, width: 260, height: rowH, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', opacity: p}}>
                <Text size={fitSize(it.label, 60, 34, 5)} weight={800} color={on ? a.solid : C.ink} align="right">{it.label}</Text>
              </div>
              <Layer>
                {Array.from({length: bars}).map((_, b) => (
                  <g key={b} opacity={p}>
                    {Array.from({length: d}).map((__, c) => {
                      const idx = b * d + c;
                      const fillP = tween(frame, starts[i] + 10 + idx * 4, 10, 0, 1, ease.outCubic);
                      const barBW = (barW - 20 * (bars - 1)) / bars;
                      const w = barBW / d;
                      const x = 430 + b * (barBW + 20) + c * w;
                      return (
                        <g key={c}>
                          <rect x={x} y={y} width={w - 3} height={rowH} rx={10} fill={C.white} stroke={a.solid} strokeWidth={on ? 5 : 3} />
                          {idx < nn ? <rect x={x} y={y} width={(w - 3) * fillP} height={rowH} rx={10} fill={a.solid} opacity={0.9} /> : null}
                        </g>
                      );
                    })}
                  </g>
                ))}
              </Layer>
              {it.note ? (
                <div style={{position: 'absolute', left: 1450, top: y, width: 380, height: rowH, display: 'flex', alignItems: 'center', opacity: p}}>
                  <Text size={fitSize(it.note, 28, 20, 24)} weight={600} color={C.inkSoft}>{it.note}</Text>
                </div>
              ) : null}
            </React.Fragment>
          );
        })}
      </>
    );
  }

  // number line
  const vals = parsed.map((p) => (p ? p.value : null));
  const nums = vals.filter((v): v is number => v !== null);
  let lo = Math.floor(Math.min(0, ...nums));
  let hi = Math.ceil(Math.max(0, ...nums));
  if (hi - lo < 2) {
    lo -= 1;
    hi += 1;
  }
  hi = Math.min(hi, lo + 12);
  const x0 = 190, x1 = 1730, y0 = 480;
  const xAt = (v: number) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
  const lineP = appear(4, Math.round(fps * 0.7));
  const act = activeIdx >= 0 ? items[activeIdx] : null;
  return (
    <>
      <Layer>
        <line x1={x0 - 40} y1={y0} x2={x0 - 40 + (x1 - x0 + 80) * lineP} y2={y0} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />
        {Array.from({length: hi - lo + 1}).map((_, k) => {
          const v = lo + k;
          return (
            <g key={k} opacity={lineP}>
              <line x1={xAt(v)} y1={y0 - 18} x2={xAt(v)} y2={y0 + 18} stroke={C.ink} strokeWidth={v === 0 ? 7 : 4} />
              <text x={xAt(v)} y={y0 + 62} textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight={v === 0 ? 800 : 600} fontSize={34} fill={C.inkSoft}>{v < 0 ? `−${Math.abs(v)}` : v}</text>
            </g>
          );
        })}
        {items.map((it, i) => {
          const v = vals[i];
          if (v === null || v < lo || v > hi) return null;
          const p = appear(starts[i], Math.round(fps * 0.5));
          const a = accent(i);
          const on = lit.includes(i) || (!focus && i === activeIdx);
          const drop = (1 - p) * -70;
          const up = i % 2 === 0;
          const ly = up ? y0 - 120 : y0 + 150;
          return (
            <g key={i} opacity={p}>
              <line x1={xAt(v)} y1={y0 + drop} x2={xAt(v)} y2={up ? ly + 30 : ly - 44} stroke={a.solid} strokeWidth={3} strokeDasharray="6 6" />
              <circle cx={xAt(v)} cy={y0 + drop} r={on ? 20 : 14} fill={a.solid} stroke={on ? C.amber : C.white} strokeWidth={on ? 6 : 3} />
              <text x={xAt(v)} y={ly} textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight={800} fontSize={on ? 46 : 38} fill={on ? a.solid : C.ink}>{it.label.replace(/-/g, '−')}</text>
            </g>
          );
        })}
      </Layer>
      {act && act.note ? (
        <Card x={360} y={690} w={1200} h={100} opacity={appear(starts[Math.max(0, activeIdx)] ?? 8)} fill={C.white} border={accent(activeIdx).solid} style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 24, padding: '8px 32px'}}>
          <Text size={34} weight={800} color={accent(activeIdx).solid}>{act.label}</Text>
          <Text size={fitSize(act.note, 30, 22, 56)} weight={600} color={C.ink}>{act.note}</Text>
        </Card>
      ) : null}
    </>
  );
};
