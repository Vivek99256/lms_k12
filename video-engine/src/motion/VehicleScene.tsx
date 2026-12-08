// Vehicle demonstrations in the cartoon style: a car that reacts and brakes (reaction, braking and stopping distance measured on the road), and a
// vehicle that covers a distance in a time (milestones, a running timer, a speedometer, steady against uneven pace). The camera follows the vehicle
// smoothly; every step starts on a plan beat. Nothing here knows a chapter: distances, times and names come from the scene.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {Car, COL, Coach, FONT, GROUND, Pill, RoadWorld, TitleChip, Truck} from './kit.tsx';
import {INK} from './figure.tsx';
import {tickStep} from './line.ts';

export type VehicleProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// ---- reaction, braking and stopping distance -------------------------------------------------------------------------------------------------
export const BrakingScene: React.FC<VehicleProps> = ({st, amp, fps, title}) => {
  const frame = useCurrentFrame();
  const SC = 1.5, L = 210 * SC, GY = 800;
  const react = Math.round(fps * 0.8);
  const tCone = st[1], tBrake = tCone + react;
  const D = Math.round(clamp(st[2] + (st[3] - st[2]) * 0.5 - tBrake, fps * 2.5, fps * 7));
  const tStop = tBrake + D;
  const V = 1150 / (react + D / 2); // px per frame: the whole stopping distance spans ~1150 px
  const carX = (f: number) => (f <= tBrake ? V * f : f >= tStop ? V * tBrake + (V * D) / 2 : V * tBrake + V * (f - tBrake) - 0.5 * (V / D) * (f - tBrake) ** 2);
  const x = carX(frame);
  const cueFront = carX(tCone) + L, brakeFront = carX(tBrake) + L, finalFront = carX(tStop) + L, coneX = finalFront + 190;
  const wide = ease.inOutCubic(prog(frame, st[3], 50));
  const camX = mix(x - 600, cueFront - 420, wide);
  const braking = frame >= tBrake && frame < tStop + 36;
  const pitch = 2.6 * prog(frame, tBrake, 10) * (1 - prog(frame, tStop - 24, 24));
  const rot = ((x / 26 / SC) * 180) / Math.PI;
  const coneP = ease.outBack(prog(frame, tCone, 22));
  const br = ease.inOutCubic(prog(frame, st[3], 44));
  const q = ease.outBack(prog(frame, st[4], 20));
  const point = ease.inOutCubic(prog(frame, st[3] - 10, 24)) * (1 - ease.inOutCubic(prog(frame, st[4] + 60, 24)));
  const bx = (wx: number) => wx - camX;
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <RoadWorld camX={camX} frame={frame} />
      <Coach frame={frame} amp={amp} x={170} ground={700} height={270} point={point} />
      {frame > tBrake ? <g stroke={INK} strokeWidth={9} strokeLinecap="round" opacity={0.5 * prog(frame, tBrake, 6)}>
        <line x1={bx(carX(tBrake) + 60)} y1={GY + 8} x2={bx(x + 60)} y2={GY + 8} /><line x1={bx(carX(tBrake) + 190)} y1={GY + 30} x2={bx(Math.max(carX(tBrake) + 190, x + 190))} y2={GY + 30} />
      </g> : null}
      <g transform={`translate(${bx(coneX)} ${GY + 6 - (1 - coneP) * 360})`} opacity={prog(frame, tCone, 6)}>
        <rect x={-48} y={-12} width={96} height={14} rx={4} fill={INK} /><polygon points="-36,-12 36,-12 0,-150" fill={COL.amber} stroke={INK} strokeWidth={4} strokeLinejoin="round" /><polygon points="-23,-58 23,-58 15,-86 -15,-86" fill="#FFFFFF" />
      </g>
      {frame < tBrake ? [0, 1, 2].map((k) => { const dx = (frame * 11 + k * 61) % 150; return <line key={k} x1={bx(x) - 30 - dx} y1={GY - 60 - k * 34} x2={bx(x) - 120 - dx} y2={GY - 60 - k * 34} stroke="#FFFFFF" strokeWidth={6} strokeLinecap="round" opacity={0.6 * (1 - dx / 150)} />; }) : null}
      <Car x={bx(x)} y={GY} scale={SC} wheelRot={rot} braking={braking} pitch={pitch} frame={frame} />
      {frame >= tCone && frame < tBrake + 12 ? (
        <g transform={`translate(${bx(x) + 250} ${GY - 270 - (1 - ease.outBack(prog(frame, tCone, 14))) * 30})`} opacity={1 - prog(frame, tBrake, 14)}>
          <circle r={34} fill={COL.red} stroke={INK} strokeWidth={4} /><text y={14} textAnchor="middle" fontFamily={FONT} fontSize={44} fontWeight={800} fill="#FFFFFF">!</text>
        </g>
      ) : null}
      {br > 0 ? (
        <g opacity={Math.min(1, br * 3)}>
          {[cueFront, brakeFront, finalFront].map((wx, i) => <line key={i} x1={bx(wx)} y1={i === 2 ? 190 : 300} x2={bx(wx)} y2={GY - 6} stroke={INK} strokeWidth={4} strokeDasharray="5 11" opacity={0.5} />)}
          <Dim x1={bx(cueFront)} x2={mix(bx(cueFront), bx(brakeFront), br)} y={300} color={COL.amber} text="Reaction distance" show={br} />
          <Dim x1={bx(brakeFront)} x2={mix(bx(brakeFront), bx(finalFront), br)} y={300} color={COL.red} text="Braking distance" show={br} />
          <Dim x1={bx(cueFront)} x2={mix(bx(cueFront), bx(finalFront), br)} y={190} color={COL.indigo} text="Stopping distance" show={br} size={38} />
        </g>
      ) : null}
      {q > 0 ? <g transform={`translate(${bx(finalFront) - 150} ${GY - 330}) scale(${q})`}><circle r={48} fill={COL.amber} stroke={INK} strokeWidth={5} /><text y={18} textAnchor="middle" fontFamily={FONT} fontSize={58} fontWeight={800} fill={INK}>?</text></g> : null}
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};

const Dim: React.FC<{x1: number; x2: number; y: number; color: string; text: string; show: number; size?: number}> = ({x1, x2, y, color, text, show, size = 34}) => (
  <g>
    <line x1={x1} y1={y} x2={x2} y2={y} stroke={INK} strokeWidth={14} strokeLinecap="round" /><line x1={x1} y1={y} x2={x2} y2={y} stroke={color} strokeWidth={8} strokeLinecap="round" />
    <line x1={x1} y1={y - 16} x2={x1} y2={y + 16} stroke={color} strokeWidth={8} strokeLinecap="round" /><line x1={x2} y1={y - 16} x2={x2} y2={y + 16} stroke={color} strokeWidth={8} strokeLinecap="round" />
    {show > 0.9 ? <Pill x={(x1 + x2) / 2} y={y - 48} text={text} stroke={color} color={INK} size={size} opacity={Math.min(1, (show - 0.9) * 10)} /> : null}
  </g>
);

// ---- a vehicle covering a distance in a time ----------------------------------------------------------------------------------------------------
export type TripProps = VehicleProps & {vehicle: string; distance: number; unit: string; hours: number; timeText: string};

export const Gauge: React.FC<{cx: number; cy: number; r: number; value: number; max: number; unit: string; suffix?: string; decimals?: number}> = ({cx, cy, r, value, max, unit, suffix = '/h', decimals = 0}) => {
  const a = -Math.PI + clamp(value / max, 0, 1) * Math.PI; // -180deg (left) .. 0deg (right)
  return (
    <g>
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="#FFFFFF" stroke={INK} strokeWidth={6} />
      {Array.from({length: 9}, (_, i) => { const t = -Math.PI + (i / 8) * Math.PI; return <line key={i} x1={cx + Math.cos(t) * (r - 8)} y1={cy + Math.sin(t) * (r - 8)} x2={cx + Math.cos(t) * (r - 24)} y2={cy + Math.sin(t) * (r - 24)} stroke={INK} strokeWidth={4} />; })}
      <line x1={cx} y1={cy} x2={cx + Math.cos(a) * (r - 30)} y2={cy + Math.sin(a) * (r - 30)} stroke={COL.red} strokeWidth={9} strokeLinecap="round" /><circle cx={cx} cy={cy} r={12} fill={INK} />
      <text x={cx} y={cy + 52} textAnchor="middle" fontFamily={FONT} fontSize={34} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{value.toFixed(decimals)} {unit}{suffix}</text>
    </g>
  );
};

const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));

export const TripScene: React.FC<TripProps> = ({st, amp, fps, dur, title, distance, unit, hours, timeText}) => {
  const frame = useCurrentFrame();
  const PX = 1300, O0 = 560, SC = 1.2, LEN = 314 * SC, GY = 806;
  const avg = distance / hours;
  const r1a = st[0] + 10, r1b = Math.max(r1a + 120, st[2] - 16);
  const r2a = st[3] + 14, r2b = Math.max(r2a + 120, st[4] - 14);
  const r3a = st[4] + 14, r3b = Math.max(r3a + 120, dur - 60);
  const lin = (f: number, a: number, b: number) => clamp((f - a) / Math.max(1, b - a), 0, 1);
  // unevenly paced run: monotonic (rate never below 0.2 of the average) and ends exactly at the finish at the same time
  const uneven = (u: number) => u + (0.8 * Math.sin(6 * Math.PI * u)) / (6 * Math.PI);
  const rate = (u: number) => 1 + 0.8 * Math.cos(6 * Math.PI * u);
  const p1 = lin(frame, r1a, r1b), p2 = lin(frame, r2a, r2b), u3 = lin(frame, r3a, r3b), p3 = uneven(u3);
  const px1 = O0 + p1 * PX - LEN, px2 = O0 + p2 * PX - LEN, px3 = O0 + p3 * PX - LEN;
  const switchA = ease.inOutCubic(prog(frame, st[3] - 6, 50)), switchB = ease.inOutCubic(prog(frame, st[4] - 6, 50));
  const camX = mix(mix(px1, px2, switchA), px3, switchB) - 520;
  const active = frame < st[3] ? 1 : frame < st[4] ? 2 : 3;
  const p = active === 1 ? p1 : active === 2 ? p2 : p3;
  const speed = active === 3 ? (u3 > 0 && u3 < 1 ? avg * rate(u3) : 0) : (p > 0 && p < 1 ? avg : 0);
  const steps = tickStep(distance, 10);
  const marks: number[] = [];
  for (let v = 0; v <= distance + 1e-9; v += steps) marks.push(v);
  const wheel = (px: number) => (px / 28 / SC) * (180 / Math.PI);
  const point = ease.inOutCubic(prog(frame, st[2] - 6, 24)) * (1 - ease.inOutCubic(prog(frame, st[2] + 120, 24)));
  const calc = (i: number) => ease.outBack(prog(frame, st[2] + i * 14, 18));
  const hud = ease.outCubic(prog(frame, st[1], 16));
  const wy = (px: number, o: number) => <Truck key={o} x={px - camX} y={GY} scale={SC} wheelRot={wheel(px)} bounce={o} frame={frame} />;
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <RoadWorld camX={camX} frame={frame} />
      {/* boards sit above the truck roof (GY-180) and the coach stands on the grass so nothing overlaps */}
      <Coach frame={frame} amp={amp} x={150} ground={1030} height={230} point={point} />
      {marks.map((v) => {
        const wx = O0 + (v / distance) * PX - camX;
        return (
          <g key={v} opacity={v === 0 || v === distance ? 1 : 0.9}>
            <rect x={wx - 5} y={GY - 256} width={10} height={256} fill={INK} /><rect x={wx - 62} y={GY - 340} width={124} height={84} rx={14} fill={v === distance ? COL.amber : '#FFFFFF'} stroke={INK} strokeWidth={5} />
            <text x={wx} y={GY - 286} textAnchor="middle" fontFamily={FONT} fontSize={38} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{fmt(v)}</text>
            <text x={wx} y={GY - 262} textAnchor="middle" fontFamily={FONT} fontSize={22} fontWeight={700} fill={INK}>{unit}</text>
          </g>
        );
      })}
      <g opacity={active === 1 ? 1 - prog(frame, st[3], 16) : 0}>{wy(px1, active === 1 && p1 > 0 && p1 < 1 ? Math.abs(Math.sin(frame / 4)) * 2 : 0)}</g>
      <g opacity={Math.min(prog(frame, r2a - 22, 16), active === 2 ? 1 : 1 - prog(frame, st[4], 16))}>{wy(px2, active === 2 && p2 > 0 && p2 < 1 ? Math.abs(Math.sin(frame / 4)) * 2 : 0)}</g>
      <g opacity={prog(frame, r3a - 22, 16)}>{wy(px3, active === 3 && u3 > 0 && u3 < 1 ? Math.abs(Math.sin(frame / 3)) * 3 : 0)}</g>
      {/* live readouts */}
      <g opacity={hud} transform={`translate(60 ${150 + (1 - hud) * -20})`}>
        <rect width={300} height={96} rx={22} fill={COL.amberSoft} stroke={COL.amber} strokeWidth={4} /><text x={22} y={36} fontFamily={FONT} fontSize={22} fontWeight={700} fill="#8A5A00">Distance covered</text>
        <text x={22} y={80} fontFamily={FONT} fontSize={42} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{fmt(p * distance)} {unit}</text>
        <g transform="translate(324 0)"><rect width={260} height={96} rx={22} fill={COL.indigoSoft} stroke={COL.indigo} strokeWidth={4} /><text x={22} y={36} fontFamily={FONT} fontSize={22} fontWeight={700} fill={COL.indigo}>Time taken</text>
          <text x={22} y={80} fontFamily={FONT} fontSize={42} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{(p * hours).toFixed(1)} h</text></g>
      </g>
      <g opacity={hud} transform={`translate(1560 ${70})`}><rect x={-30} y={-20} width={330} height={250} rx={26} fill="#FFFFFF" opacity={0.9} stroke={INK} strokeWidth={4} /><Gauge cx={135} cy={150} r={118} value={speed} max={avg * 2} unit={unit} /></g>
      {frame >= st[2] ? (
        <g transform="translate(960 300)">
          {([{t: `${fmt(distance)} ${unit}`, w: 230, f: COL.amberSoft, s: COL.amber}, {t: '÷', w: 60, f: 'none', s: 'none'}, {t: timeText, w: 150, f: COL.indigoSoft, s: COL.indigo}, {t: '=', w: 60, f: 'none', s: 'none'}, {t: `${fmt(avg)} ${unit}/h`, w: 260, f: COL.tealSoft, s: COL.teal}] as {t: string; w: number; f: string; s: string}[]).map((c, i, arr) => {
            const x0 = -380 + arr.slice(0, i).reduce((a, b) => a + b.w + 14, 0), k = Math.max(0.001, calc(i));
            return (
              <g key={i} transform={`translate(${x0 + c.w / 2} 0) scale(${k})`} opacity={Math.min(1, k)}>
                {c.f !== 'none' ? <rect x={-c.w / 2} y={-40} width={c.w} height={80} rx={26} fill={c.f} stroke={c.s} strokeWidth={5} /> : null}
                <text y={14} textAnchor="middle" fontFamily={FONT} fontSize={c.f === 'none' ? 52 : 38} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{c.t}</text>
              </g>
            );
          })}
        </g>
      ) : null}
      {active >= 2 && frame < r2b + 40 || active === 3 ? <Pill x={960} y={392} text={active === 2 ? 'Steady pace' : 'Uneven pace, same average'} fill={active === 2 ? COL.tealSoft : COL.redSoft} stroke={active === 2 ? COL.teal : COL.red} size={36} opacity={Math.min(prog(frame, active === 2 ? st[3] : st[4], 14), 1)} /> : null}
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
