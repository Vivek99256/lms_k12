// Reusable environments and props (SVG). Environments are drawn in scene coordinates (1920x1080 frame plus margin for camera moves)
// and use depth < 1 so a camera move gives real parallax. Props are small objects placed with an actor.
import React from 'react';
import {clamp, mulberry32} from '../../../lib/anim';
import type {AssetCtx, AssetDef} from '../../engine/types';

const str = (c: AssetCtx, k: string, d: string) => (typeof c.props[k] === 'string' ? (c.props[k] as string) : d);

// ---------- environments ----------

const Interior: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const wall = str(ctx, 'wall', '#EFE3CE'), floor = str(ctx, 'floor', '#C9A27A'), decor = str(ctx, 'decor', 'classroom');
  const f = ctx.frame;
  return (
    <g>
      <rect x={-700} y={-400} width={3320} height={1330} fill={wall} />
      <rect x={-700} y={560} width={3320} height={22} fill="rgba(0,0,0,0.07)" />
      <rect x={-700} y={582} width={3320} height={360} fill="rgba(0,0,0,0.035)" />
      <rect x={-700} y={930} width={3320} height={700} fill={floor} />
      <rect x={-700} y={930} width={3320} height={16} fill="rgba(0,0,0,0.18)" />
      {Array.from({length: 9}).map((_, i) => <line key={i} x1={-700 + i * 480} y1={946} x2={-980 + i * 600} y2={1500} stroke="rgba(0,0,0,0.08)" strokeWidth={3} />)}
      {/* window with light shaft */}
      <g>
        <rect x={1240} y={90} width={420} height={380} rx={8} fill="#cfe9fb" stroke="#f7f2e8" strokeWidth={16} />
        <path d="M 1240 90 L 1660 90 L 1660 470 L 1240 470 Z" fill="url(#sky)" opacity={0.0} />
        <line x1={1450} y1={90} x2={1450} y2={470} stroke="#f7f2e8" strokeWidth={10} />
        <line x1={1240} y1={280} x2={1660} y2={280} stroke="#f7f2e8" strokeWidth={10} />
        <circle cx={1360 + Math.sin(f / 90) * 6} cy={170} r={26} fill="#fff6c9" opacity={0.9} />
        <polygon points="1240,470 1660,470 1500,1000 900,1000" fill="rgba(255,244,200,0.16)" />
      </g>
      {decor === 'classroom' ? (
        <g>
          <rect x={180} y={150} width={700} height={330} rx={10} fill="#2b5a4b" stroke="#a6794a" strokeWidth={16} />
          <path d="M 240 260 q 60 -30 120 0 t 120 0" stroke="rgba(255,255,255,0.35)" strokeWidth={6} fill="none" strokeLinecap="round" />
          <path d="M 240 340 h 220 M 240 390 h 330" stroke="rgba(255,255,255,0.28)" strokeWidth={6} strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <rect x={120} y={140} width={780} height={26} rx={6} fill="#a6794a" />
          <rect x={120} y={310} width={780} height={26} rx={6} fill="#a6794a" />
          {[0, 1, 2, 3, 4].map((i) => <g key={i}><rect x={170 + i * 150} y={70} width={60} height={70} rx={10} fill={['#7cc4a8', '#e9a14b', '#7aa5e0', '#d9717d', '#9d8ad6'][i]} opacity={0.85} /><rect x={178 + i * 150} y={48} width={44} height={26} rx={6} fill="#d8cfbf" /></g>)}
          {[0, 1, 2, 3].map((i) => <g key={i}><path d={`M ${190 + i * 180} 240 h 56 l 14 70 h -84 z`} fill={['#cfe9fb', '#e8f6d8', '#fbe3cf', '#e3dcf7'][i]} stroke="#b9c3cf" strokeWidth={3} opacity={0.9} /></g>)}
        </g>
      )}
    </g>
  );
};

const Outdoor: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const f = ctx.frame;
  const clouds = [[200, 160, 1.1], [820, 100, 0.8], [1500, 190, 1.0], [2150, 120, 0.9], [-300, 120, 0.9]];
  return (
    <g>
      <defs>
        <linearGradient id="oSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5fb1ee" /><stop offset="1" stopColor="#d6efff" /></linearGradient>
      </defs>
      <rect x={-900} y={-700} width={3700} height={1500} fill="url(#oSky)" />
      <circle cx={1650} cy={170} r={70} fill="#fff3b0" opacity={0.95} />
      <circle cx={1650} cy={170} r={120} fill="#fff3b0" opacity={0.25} />
      {clouds.map(([x, y, s], i) => <g key={i} transform={`translate(${x + ((f * (0.2 + i * 0.05)) % 2600)} ${y}) scale(${s})`} opacity={0.92}><ellipse cx={0} cy={0} rx={110} ry={34} fill="#fff" /><ellipse cx={-50} cy={-22} rx={56} ry={34} fill="#fff" /><ellipse cx={34} cy={-30} rx={64} ry={40} fill="#fff" /></g>)}
      <path d="M -900 760 Q -300 560 300 700 T 1500 660 T 2800 720 L 2800 1400 L -900 1400 Z" fill="#8fcf86" />
      <path d="M -900 860 Q -200 720 500 830 T 1700 800 T 2800 840 L 2800 1400 L -900 1400 Z" fill="#6cb866" />
    </g>
  );
};

const Micro: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const f = ctx.frame;
  const dots = React.useMemo(() => { const r = mulberry32(11); return Array.from({length: 46}, () => ({x: r() * 2800 - 440, y: r() * 1500 - 200, s: 4 + r() * 20, sp: 0.15 + r() * 0.5, ph: r() * 6.28})); }, []);
  return (
    <g>
      <defs><radialGradient id="mBg" cx="0.5" cy="0.45" r="0.8"><stop offset="0" stopColor="#1f5f73" /><stop offset="0.6" stopColor="#123a52" /><stop offset="1" stopColor="#0a1f33" /></radialGradient></defs>
      <rect x={-900} y={-700} width={3700} height={2500} fill="url(#mBg)" />
      {dots.map((d, i) => <circle key={i} cx={d.x + Math.sin(f / (60 / d.sp) + d.ph) * 22} cy={((d.y - f * d.sp * 0.7) % 1500 + 1500) % 1500 - 200} r={d.s} fill="#9be2e8" opacity={0.07 + (d.s / 24) * 0.12} />)}
    </g>
  );
};

const environments: AssetDef[] = [
  {id: 'common.env.interior', kind: 'environment', subject: 'common', title: 'Room / lab / classroom interior', concepts: ['classroom', 'lab', 'laboratory', 'room', 'experiment', 'indoor', 'school'], description: 'Indoor backdrop with window light; decor "classroom" (board) or "lab" (shelves and flasks).', props: {wall: {kind: 'string'}, floor: {kind: 'string'}, decor: {kind: 'string', options: ['classroom', 'lab']}}, actions: {}, renderer: 'svg', licence: {type: 'own'}, component: Interior},
  {id: 'common.env.outdoor', kind: 'environment', subject: 'common', title: 'Outdoor daylight', concepts: ['outdoor', 'garden', 'tree', 'sky', 'nature', 'field', 'plant'], description: 'Sky, drifting clouds and hills.', props: {}, actions: {}, renderer: 'svg', licence: {type: 'own'}, component: Outdoor},
  {id: 'common.env.micro', kind: 'environment', subject: 'common', title: 'Microscopic world backdrop', concepts: ['microscope', 'cell', 'tissue', 'microscopic', 'magnified'], description: 'Deep blue-green backdrop with drifting particles for magnified views.', props: {}, actions: {}, renderer: 'svg', licence: {type: 'own'}, component: Micro},
];

// ---------- props ----------

const Table: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const w = Number(ctx.props.width ?? 900), color = str(ctx, 'color', '#B98652');
  return (
    <g>
      <rect x={-w / 2} y={0} width={w} height={26} rx={6} fill={color} />
      <rect x={-w / 2} y={22} width={w} height={8} fill="rgba(0,0,0,0.18)" />
      <rect x={-w / 2 + 40} y={26} width={26} height={Number(ctx.props.legs ?? 210)} fill="#8d6238" />
      <rect x={w / 2 - 66} y={26} width={26} height={Number(ctx.props.legs ?? 210)} fill="#8d6238" />
    </g>
  );
};

const Glass: React.FC<{ctx: AssetCtx}> = ({ctx}) => (
  <g>
    <path d="M -17 -52 L 17 -52 L 13 0 Q 0 6 -13 0 Z" fill="rgba(190,225,245,0.55)" stroke="#9bc3dc" strokeWidth={3} />
    <path d="M -14.5 -30 L 14.5 -30 L 12.5 -2 Q 0 3 -12.5 -2 Z" fill="rgba(74,160,214,0.65)" />
    <ellipse cx={0} cy={-52} rx={17} ry={4} fill="rgba(255,255,255,0.45)" />
  </g>
);

/** A hot electric plate with a pan: glow pulses and steam rises (continuous, frame-driven). `heat` raises the glow. */
const HotPlate: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const f = ctx.frame, heat = 0.55 + 0.45 * ctx.p('heat') + Math.sin(f / 7) * 0.04;
  return (
    <g>
      <rect x={-130} y={0} width={260} height={34} rx={10} fill="#3b3f4a" />
      <ellipse cx={0} cy={0} rx={110} ry={16} fill={`rgba(255,${Math.round(90 - heat * 40)},40,${0.4 + heat * 0.55})`} />
      <ellipse cx={0} cy={-6} rx={98} ry={12} fill="none" stroke={`rgba(255,200,120,${heat})`} strokeWidth={5} />
      <path d="M -92 -14 L 92 -14 L 84 -64 L -84 -64 Z" fill="#8c93a3" stroke="#5e6574" strokeWidth={4} />
      <rect x={90} y={-52} width={92} height={14} rx={6} fill="#5e6574" />
      {[0, 1, 2, 3].map((i) => {
        const t = ((f / 38 + i * 0.25) % 1);
        return <path key={i} d={`M ${-50 + i * 34 + Math.sin(t * 9 + i) * 8} ${-70 - t * 120} q 10 -18 0 -34`} stroke={`rgba(255,255,255,${0.5 * (1 - t)})`} strokeWidth={9} fill="none" strokeLinecap="round" />;
      })}
    </g>
  );
};

const props: AssetDef[] = [
  {id: 'common.table', kind: 'prop', subject: 'common', title: 'Table', concepts: ['table', 'desk', 'bench'], description: 'Simple table; origin at the middle of the table top.', props: {width: {kind: 'number'}, color: {kind: 'string'}, legs: {kind: 'number'}}, actions: {}, renderer: 'svg', licence: {type: 'own'}, size: {w: 900, h: 240}, component: Table},
  {id: 'common.glass', kind: 'prop', subject: 'common', title: 'Glass of water', concepts: ['glass', 'water', 'cup', 'lift'], description: 'Glass of water; origin at its base.', props: {}, actions: {}, renderer: 'svg', licence: {type: 'own'}, size: {w: 40, h: 56}, component: Glass},
  {id: 'common.hot-plate', kind: 'prop', subject: 'common', title: 'Hot plate with pan', concepts: ['hot', 'heat', 'burn', 'stimulus', 'danger', 'stove'], description: 'Hot electric plate with a steaming pan; origin at the plate top.', props: {}, actions: {heat: {description: 'Raise the glow of the plate.', params: {}}}, renderer: 'svg', licence: {type: 'own'}, size: {w: 300, h: 230}, component: HotPlate},
];

export const sceneryAssets: AssetDef[] = [...environments, ...props];
export {clamp};
