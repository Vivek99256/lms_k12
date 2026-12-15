// Motion introductions: a car braking, a ball struck and flying, objects falling, an object on a circular track. All frame-driven SVG.
import React from 'react';
import {C, FONT_SANS} from '../lib/theme';
import {ease, prog} from '../lib/anim';
import {Cloud, HeroProps, Label, SH, SW, Span, at, hash, mix} from './common';

const Hills: React.FC<{camX: number; tint?: string}> = ({camX, tint = C.tealSoft}) => {
  const pts: string[] = [];
  for (let x = -40; x <= SW + 40; x += 40) pts.push(`${x},${300 - 70 * Math.sin((x + camX * 0.22) / 210) - 36 * Math.sin((x + camX * 0.22) / 97)}`);
  return <polygon points={`-40,440 ${pts.join(' ')} ${SW + 40},440`} fill={tint} />;
};

// ---- Braking car -------------------------------------------------------------------------------------------------------------------------
export const VehicleHero: React.FC<HeroProps> = ({frame, fps, st}) => {
  const react = Math.round(fps * 0.8);
  const tCone = st[1], tBrake = tCone + react;
  const D = Math.round(Math.max(fps * 2.5, Math.min(fps * 7, st[2] + (st[3] - st[2]) * 0.5 - tBrake)));
  const tStop = tBrake + D;
  const V = 900 / (react + D / 2); // px per frame: chosen so the whole stopping distance (~900 px) fits on the stage
  const carX = (f: number) => (f <= tBrake ? V * f : f >= tStop ? V * tBrake + (V * D) / 2 : V * tBrake + V * (f - tBrake) - 0.5 * (V / D) * (f - tBrake) ** 2);
  const L = 210; // car length
  const x = carX(frame);
  const cueFront = carX(tCone) + L, brakeFront = carX(tBrake) + L, finalFront = carX(tStop) + L;
  const coneX = finalFront + 150;
  const wide = at(frame, st[3], 50);
  const camX = mix(x - 420, cueFront - 230, wide);
  const braking = frame >= tBrake && frame < tStop + 36;
  const pitch = 2.6 * prog(frame, tBrake, 10) * (1 - prog(frame, tStop - 24, 24));
  const rot = ((x / 26) * 180) / Math.PI;
  const coneP = ease.outBack(prog(frame, tCone, 22));
  const GY = 478;
  const brackets = at(frame, st[3], 44);
  const q = ease.outBack(prog(frame, st[4], 20));
  const trees: number[] = [];
  for (let i = Math.floor((camX * 0.5) / 330) - 1; i < Math.floor((camX * 0.5 + SW) / 330) + 2; i++) trees.push(i);
  const dashes: number[] = [];
  for (let i = Math.floor(camX / 150) - 1; i < Math.floor((camX + SW) / 150) + 2; i++) dashes.push(i);
  const skidFrom = carX(tBrake) + 40, skidTo = x + 40;
  return (
    <g>
      <rect width={SW} height={SH} fill={C.indigoSoft} />
      <circle cx={1500} cy={96} r={46} fill={C.amber} opacity={0.9} />
      <Cloud x={((300 - camX * 0.08) % 2000 + 2000) % 2000 - 120} y={90} s={1.1} />
      <Cloud x={((1050 - camX * 0.05) % 2000 + 2000) % 2000 - 120} y={150} s={0.8} />
      <Hills camX={camX} />
      {trees.map((i) => {
        const tx = i * 330 + hash(i) * 140 - camX * 0.5, h = 90 + hash(i + 9) * 60;
        return <g key={i} transform={`translate(${tx} 420)`}><rect x={-7} y={-h * 0.45} width={14} height={h * 0.45} fill={C.inkSoft} opacity={0.6} /><circle cx={0} cy={-h * 0.7} r={h * 0.42} fill={C.green} opacity={0.75} /></g>;
      })}
      <rect y={400} width={SW} height={SH - 400} fill={C.greenSoft} />
      <rect y={424} width={SW} height={SH - 424} fill={C.inkSoft} />
      <rect y={424} width={SW} height={6} fill={C.ink} opacity={0.35} />
      {dashes.map((i) => <rect key={i} x={i * 150 - camX} y={512} width={80} height={9} rx={4} fill={C.paper} opacity={0.9} />)}
      <g transform={`translate(${-camX} 0)`}>
        {frame > tBrake ? <g stroke={C.ink} strokeWidth={7} strokeLinecap="round" opacity={0.5 * prog(frame, tBrake, 6)}>
          <line x1={skidFrom} y1={GY + 4} x2={skidTo} y2={GY + 4} /><line x1={skidFrom + 130} y1={GY + 18} x2={Math.max(skidFrom + 130, skidTo + 130)} y2={GY + 18} />
        </g> : null}
        {/* hazard cone drops in, then the driver reacts */}
        <g transform={`translate(${coneX} ${GY - (1 - coneP) * 240})`} opacity={prog(frame, tCone, 6)}>
          <rect x={-36} y={-8} width={72} height={10} rx={3} fill={C.ink} />
          <polygon points="-26,-8 26,-8 0,-110" fill={C.amber} /><polygon points="-17,-42 17,-42 11,-62 -11,-62" fill={C.white} />
        </g>
        {frame >= tCone && frame < tBrake + 10 ? (
          <g transform={`translate(${carX(frame) + 150} ${GY - 150 - (1 - ease.outBack(prog(frame, tCone, 14))) * 20})`} opacity={1 - prog(frame, tBrake, 14)}>
            <circle r={26} fill={C.red} /><text y={11} textAnchor="middle" fontFamily={FONT_SANS} fontSize={34} fontWeight={800} fill={C.white}>!</text>
          </g>
        ) : null}
        {frame < tBrake ? [0, 1, 2].map((k) => {
          const dx = (frame * 9 + k * 57) % 130;
          return <line key={k} x1={x - 30 - dx} y1={GY - 40 - k * 22} x2={x - 90 - dx} y2={GY - 40 - k * 22} stroke={C.white} strokeWidth={5} strokeLinecap="round" opacity={0.55 * (1 - dx / 130)} />;
        }) : null}
        <g transform={`translate(${x} ${GY}) rotate(${pitch} ${L / 2} 0)`}>
          <ellipse cx={L / 2} cy={4} rx={L / 2 + 10} ry={9} fill={C.ink} opacity={0.18} />
          <rect x={0} y={-66} width={L} height={46} rx={16} fill={C.indigo} />
          <path d="M42,-66 L72,-108 L142,-108 L174,-66 Z" fill={C.indigo} />
          <path d="M54,-70 L78,-100 L104,-100 L104,-70 Z M112,-70 L112,-100 L138,-100 L160,-70 Z" fill={C.indigoSoft} />
          <rect x={-2} y={-56} width={12} height={20} rx={4} fill={braking ? C.red : C.redSoft} />
          {braking ? <circle cx={-6} cy={-46} r={26} fill={C.red} opacity={0.22 + 0.12 * Math.sin(frame / 3)} /> : null}
          <rect x={L - 10} y={-56} width={12} height={16} rx={4} fill={C.amberSoft} />
          {[46, 164].map((wx) => (
            <g key={wx} transform={`translate(${wx} -26) rotate(${rot})`}>
              <circle r={27} fill={C.ink} /><circle r={13} fill={C.paper} />
              {[0, 1, 2, 3].map((k) => <line key={k} x1={0} y1={0} x2={0} y2={-12} stroke={C.inkSoft} strokeWidth={4} transform={`rotate(${k * 90})`} />)}
            </g>
          ))}
        </g>
        {/* measured after the stop: where the cone appeared, where the brake was pressed, where the car came to rest */}
        <g opacity={brackets}>
          {[cueFront, brakeFront, finalFront].map((bx, i) => <line key={i} x1={bx} y1={210} x2={bx} y2={GY - 4} stroke={C.ink} strokeWidth={3} strokeDasharray="4 9" opacity={0.5} />)}
          <Span x1={cueFront} x2={brakeFront} y={230} p={brackets} color={C.amber} label="Reaction distance" size={26} />
          <Span x1={brakeFront} x2={finalFront} y={230} p={brackets} color={C.red} label="Braking distance" size={26} />
          <Span x1={cueFront} x2={finalFront} y={150} p={brackets} color={C.indigo} label="Stopping distance" size={30} />
        </g>
        {q > 0 ? <g transform={`translate(${finalFront - 105} ${GY - 175}) scale(${q})`}><circle r={40} fill={C.amber} stroke={C.ink} strokeWidth={4} /><text y={15} textAnchor="middle" fontFamily={FONT_SANS} fontSize={48} fontWeight={800} fill={C.ink}>?</text></g> : null}
      </g>
    </g>
  );
};

// ---- A ball struck and flying over the boundary, then reduced to the model -----------------------------------------------------------------
export const ProjectileHero: React.FC<HeroProps> = ({frame, fps, st}) => {
  const tHit = st[0] + Math.round(fps * 0.9);
  const x0 = 440, y0 = 392, xLand = 1560, xRope = 1250;
  // The flight is slow motion on purpose: the ball clears the rope just after the narration reaches it (st[1]) and lands as the model appears (st[2]).
  const T = Math.max(90, Math.min(Math.round((st[1] + 25 - tHit) / ((xRope - x0) / (xLand - x0))), st[2] - tHit - 10));
  const land = tHit + T;
  const u = prog(frame, tHit, T);
  const ballAt = (uu: number) => ({x: mix(x0, xLand, uu), y: y0 - 4 * 300 * uu * (1 - uu) + 40 * uu});
  const deliver = prog(frame, 0, tHit);
  const dt = Math.max(0, frame - land);
  const b = frame < tHit ? {x: mix(1060, x0, deliver), y: y0 - 8 + 8 * deliver}
    : frame < land ? ballAt(u)
    : {x: xLand + 46 * (1 - Math.exp(-dt / 18)), y: ballAt(1).y - 40 * Math.abs(Math.sin(dt / 7)) * Math.exp(-dt / 20)};
  const swing = frame < tHit - 12 ? mix(-110, -92, at(frame, 0, tHit - 12)) : mix(-92, 38, at(frame, tHit - 12, 16));
  const model = at(frame, st[2], 40);
  const real = 1 - 0.82 * model;
  const focus = at(frame, st[3], 30);
  const tools = ease.outBack(prog(frame, st[4], 22));
  const loop = 150;
  const uL = Math.min(1, ((((frame - st[2]) % loop) + loop) % loop) / 110);
  const dash = at(frame, st[2], 50);
  const cheer = prog(frame, tHit + T * 0.55, 20) * (1 - model);
  const crowd: {x: number; y: number; c: string; i: number}[] = [];
  for (let i = 0; i < 90; i++) crowd.push({i, x: 30 + (i % 45) * 38 + hash(i) * 10, y: 338 + Math.floor(i / 45) * 30 + hash(i + 5) * 8, c: [C.red, C.amber, C.indigo, C.teal, C.white][Math.floor(hash(i + 20) * 5)]});
  // camera: close on the batsman, then follows the ball, then settles wide for the model
  const wide = at(frame, st[2] - 20, 44);
  const ccx = mix(Math.min(1000, Math.max(790, b.x)), SW / 2, wide), ccy = mix(270 + (b.y - 270) * 0.25, 270, wide), cz = mix(1.12, 1, wide);
  return (
    <g>
      <rect width={SW} height={SH} fill={C.tealSoft} />
      <g transform={`translate(${SW / 2} ${SH / 2}) scale(${cz}) translate(${-ccx} ${-ccy})`}>
        <g opacity={real}>
          <circle cx={220} cy={96} r={44} fill={C.amber} />
          <Cloud x={((900 - frame * 0.25) % 2100 + 2100) % 2100 - 150} y={90} s={1.2} />
          <rect y={318} width={SW} height={112} fill={C.indigoSoft} />
          {crowd.map((d) => <circle key={d.i} cx={d.x} cy={d.y - cheer * 7 * Math.abs(Math.sin(frame / 6 + d.i))} r={9} fill={d.c} opacity={0.8} />)}
          <rect y={426} width={SW} height={SH - 426} fill={C.greenSoft} />
          <polygon points="250,470 1000,470 1110,540 140,540" fill={C.amberSoft} opacity={0.9} />
          {/* boundary rope on poles */}
          <g><line x1={xRope} y1={346} x2={xRope} y2={430} stroke={C.ink} strokeWidth={8} /><line x1={xRope} y1={360} x2={xRope} y2={430} stroke={C.white} strokeWidth={3} />
            <path d={`M${xRope},352 Q1400,372 1700,352`} fill="none" stroke={C.red} strokeWidth={7} /></g>
          {/* batsman */}
          <g transform="translate(360 430)" fill="none" stroke={C.ink} strokeWidth={14} strokeLinecap="round">
            <line x1={-6} y1={-110} x2={-30} y2={0} /><line x1={10} y1={-110} x2={34} y2={0} />
            <line x1={0} y1={-110} x2={-4} y2={-200} stroke={C.indigo} strokeWidth={34} />
            <circle cx={-4} cy={-238} r={24} fill={C.amberSoft} stroke={C.indigo} strokeWidth={9} />
            <g transform={`translate(-2 -168) rotate(${swing})`}><rect x={-9} y={0} width={18} height={150} rx={8} fill={C.amber} stroke={C.ink} strokeWidth={5} /><line x1={0} y1={0} x2={0} y2={-20} stroke={C.ink} strokeWidth={9} /></g>
          </g>
          {/* the path so far, and a fading trail behind the ball */}
          {frame >= tHit && u < 1 ? <polyline points={Array.from({length: 41}, (_, i) => ({i, p: ballAt(Math.min(u, i / 40))})).filter((q) => q.i / 40 <= u + 0.026).map((q) => `${q.p.x},${q.p.y}`).join(' ')} fill="none" stroke={C.white} strokeWidth={5} strokeDasharray="2 14" strokeLinecap="round" opacity={0.9} /> : null}
          {frame >= tHit && frame < land ? Array.from({length: 9}, (_, k) => { const uu = u - (k + 1) * 0.012; if (uu <= 0) return null; const p = ballAt(uu); return <circle key={k} cx={p.x} cy={p.y} r={14 - k} fill={C.red} opacity={0.3 - k * 0.03} />; }) : null}
          {frame >= tHit && frame < tHit + 60 ? <Label x={x0 + 150} y={y0 - 120} text="Hit!" color={C.red} size={34} p={Math.min(1, prog(frame, tHit, 8)) * (1 - prog(frame, tHit + 40, 20))} /> : null}
          {frame >= tHit + T * 0.6 && frame < land ? <Label x={xRope} y={290} text="Over the rope" color={C.teal} size={30} p={Math.min(1, prog(frame, st[1] + 10, 14)) * (1 - prog(frame, land - 30, 20))} /> : null}
        </g>
        {/* the model: only the ball, its path and the velocity arrows */}
        <g opacity={model}>
          <line x1={120} y1={440} x2={1680} y2={440} stroke={C.ink} strokeWidth={4} opacity={0.5} />
          <path d={Array.from({length: 41}, (_, i) => { const p = ballAt(i / 40); return `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`; }).join(' ')} fill="none" stroke={C.indigo} strokeWidth={6} strokeDasharray="14 12" pathLength={1} strokeDashoffset={1 - dash} opacity={0.9} />
          {[0.12, 0.5, 0.88].map((uu, i) => {
            const p = ballAt(uu), q2 = ballAt(uu + 0.01), len = Math.hypot(q2.x - p.x, q2.y - p.y) || 1;
            const dx = ((q2.x - p.x) / len) * 100, dy = ((q2.y - p.y) / len) * 100;
            return <g key={i} opacity={prog(frame, st[2] + 20 + i * 12, 16)}><line x1={p.x} y1={p.y} x2={p.x + dx} y2={p.y + dy} stroke={C.teal} strokeWidth={6} strokeLinecap="round" /><polygon points="0,-11 24,0 0,11" fill={C.teal} transform={`translate(${p.x + dx} ${p.y + dy}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`} /></g>;
          })}
          {model > 0.5 ? <circle cx={ballAt(uL).x} cy={ballAt(uL).y} r={16} fill={C.red} /> : null}
          <g opacity={focus}>
            {[{x: x0 - 6, y: y0 - 6, r: 34, ly: 78, t: 'Ball'}, {x: 316, y: 330, r: 64, ly: -96, t: 'Bat'}, {x: xRope, y: 392, r: 46, ly: 84, t: 'Boundary rope'}].map((r, i) => {
              const pulse = 1 + 0.08 * Math.sin(frame / 5 + i);
              return <g key={i}><circle cx={r.x} cy={r.y} r={r.r * pulse} fill="none" stroke={C.amber} strokeWidth={6} /><Label x={r.x} y={r.y + r.ly} text={r.t} color={C.ink} size={26} p={focus} /></g>;
            })}
          </g>
        </g>
        <g transform={`translate(${b.x} ${b.y}) rotate(${frame * 6})`} opacity={model > 0.5 ? 0 : 1}>
          <circle r={18} fill={C.red} stroke={C.ink} strokeWidth={3} /><path d="M-14,-6 Q0,-14 14,-6 M-14,6 Q0,14 14,6" fill="none" stroke={C.white} strokeWidth={3} />
        </g>
        <g transform={`translate(1500 130) scale(${tools})`}><circle r={44} fill={C.white} stroke={C.ink} strokeWidth={9} /><line x1={32} y1={32} x2={78} y2={78} stroke={C.ink} strokeWidth={14} strokeLinecap="round" /></g>
        <g transform={`translate(1620 150) scale(${tools})`}><circle r={44} fill={C.white} stroke={C.ink} strokeWidth={7} /><polygon points="0,-34 11,0 0,34 -11,0" fill={C.red} transform={`rotate(${40 * Math.sin(frame / 14)})`} /><circle r={5} fill={C.ink} /></g>
      </g>
    </g>
  );
};

// ---- Objects falling together ---------------------------------------------------------------------------------------------------------------
export const FallingHero: React.FC<HeroProps> = ({frame, fps, st}) => {
  const top = 96, floor = 446;
  const t0 = st[1], tf = Math.max(50, st[2] - st[1] + Math.round(fps * 0.5));
  const k = (floor - top) / (tf * tf); // y = top + k t^2 : the same acceleration for both
  const t = Math.max(0, frame - t0);
  const yOf = (tt: number) => (tt >= tf ? floor : top + k * tt * tt);
  const objs = [{x: 760, r: 34, c: C.red}, {x: 960, r: 22, c: C.indigo}];
  const rise = at(frame, 0, 24);
  const ghosts: number[] = [];
  for (let g = 0; g * 7 <= Math.min(t, tf); g++) ghosts.push(g * 7);
  const vel = at(frame, st[2], 30), ruler = at(frame, st[3], 30), same = ease.outBack(prog(frame, st[4], 22));
  return (
    <g>
      <rect width={SW} height={SH} fill={C.tealSoft} />
      <Cloud x={300} y={110} s={1.2} /><Cloud x={1450} y={150} s={0.9} />
      <rect y={floor + 36} width={SW} height={SH} fill={C.greenSoft} /><rect y={floor + 36} width={SW} height={6} fill={C.green} opacity={0.6} />
      <rect x={470} y={top - 34} width={780} height={14} rx={7} fill={C.ink} opacity={rise} />
      {objs.map((o, i) => <g key={i}>
        {ghosts.map((g) => <circle key={g} cx={o.x} cy={yOf(g)} r={o.r} fill={o.c} opacity={0.14} />)}
        <circle cx={o.x} cy={yOf(t)} r={o.r} fill={o.c} stroke={C.ink} strokeWidth={4} opacity={rise} />
      </g>)}
      {objs.map((o, i) => <g key={`v${i}`} opacity={vel * (t > 4 && t < tf ? 1 : 0.0)}><line x1={o.x + o.r + 22} y1={yOf(t)} x2={o.x + o.r + 22} y2={yOf(t) + Math.min(150, t * k * 2 * 3.2)} stroke={C.teal} strokeWidth={7} strokeLinecap="round" /></g>)}
      <g opacity={ruler}>
        <line x1={420} y1={top} x2={420} y2={floor} stroke={C.ink} strokeWidth={5} />
        {Array.from({length: 8}, (_, i) => <line key={i} x1={402} y1={top + ((floor - top) / 7) * i} x2={438} y2={top + ((floor - top) / 7) * i} stroke={C.ink} strokeWidth={4} />)}
        <Label x={420} y={floor + 90} text="Height" size={26} p={ruler} />
      </g>
      <g transform={`translate(1360 ${(top + floor) / 2}) scale(${same})`}><Label x={0} y={0} text="Land together" color={C.teal} size={32} /></g>
    </g>
  );
};

// ---- An object on a circular track ------------------------------------------------------------------------------------------------------------
export const CircularHero: React.FC<HeroProps> = ({frame, fps, st}) => {
  const cx = SW / 2, cy = 262, R = 190;
  const w = (Math.PI * 2) / (fps * 3.4);
  const a = (f: number) => -Math.PI / 2 + w * f;
  const at0 = (f: number) => ({x: cx + R * Math.cos(a(f)), y: cy + R * Math.sin(a(f))});
  const p = at0(frame);
  const intro = at(frame, 0, 30);
  const vP = at(frame, st[1], 26), cP = at(frame, st[2], 26), rP = at(frame, st[3], 26), lab = ease.outBack(prog(frame, st[4], 22));
  const tx = -Math.sin(a(frame)), ty = Math.cos(a(frame));
  return (
    <g>
      <rect width={SW} height={SH} fill={C.amberSoft} />
      <circle cx={cx} cy={cy} r={R} fill="none" stroke={C.white} strokeWidth={46} /><circle cx={cx} cy={cy} r={R} fill="none" stroke={C.ink} strokeWidth={3} strokeDasharray="10 14" opacity={0.5} />
      <circle cx={cx} cy={cy} r={11} fill={C.ink} />
      {Array.from({length: 22}, (_, i) => { const q = at0(frame - (i + 1) * 2.4); return <circle key={i} cx={q.x} cy={q.y} r={Math.max(2, 17 - i * 0.7)} fill={C.red} opacity={Math.max(0, 0.34 - i * 0.015) * intro} />; })}
      <g opacity={rP}><line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={C.indigo} strokeWidth={5} strokeDasharray="12 10" /><Label x={cx + (p.x - cx) * 0.45} y={cy + (p.y - cy) * 0.45 - 6} text="radius" color={C.indigo} size={24} p={rP} /></g>
      <g opacity={vP}><line x1={p.x} y1={p.y} x2={p.x + tx * 140 * vP} y2={p.y + ty * 140 * vP} stroke={C.teal} strokeWidth={8} strokeLinecap="round" /><polygon points="0,-13 28,0 0,13" fill={C.teal} transform={`translate(${p.x + tx * 140 * vP} ${p.y + ty * 140 * vP}) rotate(${(Math.atan2(ty, tx) * 180) / Math.PI})`} /></g>
      <g opacity={cP}><line x1={p.x} y1={p.y} x2={p.x + (cx - p.x) * 0.36 * cP} y2={p.y + (cy - p.y) * 0.36 * cP} stroke={C.red} strokeWidth={8} strokeLinecap="round" /></g>
      <circle cx={p.x} cy={p.y} r={26 * intro} fill={C.red} stroke={C.ink} strokeWidth={5} />
      <g transform={`translate(${cx + 330} ${cy - 120}) scale(${lab})`}><Label x={0} y={0} text="Speed steady, direction changes" color={C.teal} size={28} /></g>
      <g transform={`translate(${cx - 330} ${cy + 130}) scale(${lab})`}><Label x={0} y={0} text="Pulled toward the centre" color={C.red} size={28} /></g>
    </g>
  );
};
