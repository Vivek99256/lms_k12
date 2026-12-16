// Backdrops and props for story scenes in the cartoon style: a village, a moonlit terrace, a wedding, a holy river town, a temple courtyard and a home.
// Flat colours with ink outlines like the rest of the cartoon kit. Each is a pure function of the frame; none of them names a chapter, a person or a story.
import React from 'react';
import {ease, mulberry32, prog} from '../lib/anim.ts';
import {COL, FONT, wrapLines} from './kit.tsx';
import {INK} from './figure.tsx';

export type StageKind = 'village' | 'terrace' | 'wedding' | 'kashi' | 'courtyard' | 'home';
export const STAGES: StageKind[] = ['village', 'terrace', 'wedding', 'kashi', 'courtyard', 'home'];
/** Feet line of the cast on every stage. */
export const STAGE_GROUND = 880;
export const STAGE_BG: Record<StageKind, string> = {village: '#BFE3FF', terrace: '#171B45', wedding: '#FFE3B0', kashi: '#FFD9B0', courtyard: '#C9E8FF', home: '#F4DDB8'};

const rnd = mulberry32(7);
const STARS = Array.from({length: 70}, () => ({x: rnd() * 1920, y: rnd() * 520, r: 1.5 + rnd() * 3, p: rnd() * 6}));

const House: React.FC<{x: number; y: number; w?: number; h?: number; wall?: string; roof?: string}> = ({x, y, w = 300, h = 190, wall = '#F4C9A0', roof = COL.red}) => (
  <g transform={`translate(${x} ${y})`}>
    <rect x={-w / 2} y={-h} width={w} height={h} fill={wall} stroke={INK} strokeWidth={5} />
    <polygon points={`${-w / 2 - 22},${-h} 0,${-h - 110} ${w / 2 + 22},${-h}`} fill={roof} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    <rect x={-34} y={-112} width={68} height={112} rx={6} fill="#7A5C4A" stroke={INK} strokeWidth={4} />
    <rect x={-w / 2 + 26} y={-150} width={56} height={56} rx={6} fill={COL.indigoSoft} stroke={INK} strokeWidth={4} />
    <rect x={w / 2 - 82} y={-150} width={56} height={56} rx={6} fill={COL.indigoSoft} stroke={INK} strokeWidth={4} />
  </g>
);
const Tree: React.FC<{x: number; y: number; s?: number; leaf?: string}> = ({x, y, s = 1, leaf = '#58B06B'}) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x={-14} y={-150} width={28} height={150} fill="#7A5C4A" stroke={INK} strokeWidth={4} />
    <circle cy={-210} r={96} fill={leaf} stroke={INK} strokeWidth={5} /><circle cx={-70} cy={-170} r={62} fill={leaf} stroke={INK} strokeWidth={5} /><circle cx={72} cy={-176} r={66} fill={leaf} stroke={INK} strokeWidth={5} />
  </g>
);
const Cloud: React.FC<{x: number; y: number; s?: number}> = ({x, y, s = 1}) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill="#FFFFFF" opacity={0.92}><ellipse rx={80} ry={28} /><ellipse cx={-38} cy={-18} rx={38} ry={28} /><ellipse cx={22} cy={-28} rx={46} ry={34} /></g>
);
const Shikhara: React.FC<{x: number; y: number; s?: number; color?: string}> = ({x, y, s = 1, color = '#D58A6E'}) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x={-110} y={-120} width={220} height={120} fill={color} stroke={INK} strokeWidth={5} />
    <path d="M-110,-120 Q-70,-300 0,-420 Q70,-300 110,-120 Z" fill={color} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    {[-250, -190, -130].map((yy, i) => <path key={i} d={`M${-70 + i * 14},${yy} Q0,${yy - 26} ${70 - i * 14},${yy}`} fill="none" stroke={INK} strokeWidth={4} />)}
    <rect x={-6} y={-470} width={6} height={56} fill={INK} /><polygon points="0,-470 56,-452 0,-434" fill={COL.amber} stroke={INK} strokeWidth={3} />
    <path d="M-30,0 L-30,-70 Q0,-100 30,-70 L30,0 Z" fill="#7A3B2A" stroke={INK} strokeWidth={4} />
  </g>
);

export const Stage: React.FC<{kind: StageKind; frame: number}> = ({kind, frame}) => {
  if (kind === 'village') {
    const drift = (i: number, x: number) => ((((x - frame * 0.25) % 2300) + 2300) % 2300) - 200;
    return (
      <g>
        <circle cx={1650} cy={130} r={58} fill={COL.amber} opacity={0.92} />
        {[[300, 150, 1], [1000, 90, 0.8], [1500, 230, 1.1]].map(([x, y, s], i) => <Cloud key={i} x={drift(i, x)} y={y} s={s} />)}
        <polygon points={`-60,720 ${Array.from({length: 35}, (_, i) => `${i * 60 - 60},${560 - 70 * Math.sin(i / 4.2) - 30 * Math.sin(i / 1.7)}`).join(' ')} 1980,720`} fill="#9ED9C6" />
        <House x={300} y={730} /><House x={820} y={730} w={260} h={170} wall="#F7DDB0" roof="#B5364A" /><House x={1560} y={730} w={330} h={200} wall="#EFC4A4" roof="#3B4CCA" />
        <Tree x={560} y={740} s={0.9} /><Tree x={1200} y={740} s={1.1} /><Tree x={1820} y={740} s={0.9} />
        <rect y={720} width={1920} height={360} fill="#8ED18F" />
        <rect y={790} width={1920} height={150} fill="#D9B98A" /><rect y={790} width={1920} height={6} fill={INK} opacity={0.4} /><rect y={934} width={1920} height={6} fill={INK} opacity={0.35} />
      </g>
    );
  }
  if (kind === 'terrace') {
    return (
      <g>
        {STARS.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#FFF3C4" opacity={0.55 + 0.4 * Math.sin(frame / 22 + s.p)} />)}
        <circle cx={1470} cy={230} r={170} fill="#FFF3C4" opacity={0.12} /><circle cx={1470} cy={230} r={128} fill="#FFF3C4" opacity={0.2} />
        <circle cx={1470} cy={230} r={96} fill="#FFF3C4" stroke="#F2E2A0" strokeWidth={5} /><circle cx={1440} cy={210} r={14} fill="#F2E2A0" /><circle cx={1500} cy={262} r={20} fill="#F2E2A0" />
        <polygon points="0,700 0,600 140,600 140,540 300,540 300,620 520,620 520,560 680,560 680,640 900,640 900,580 1100,580 1100,650 1300,650 1300,590 1500,590 1500,640 1920,640 1920,700" fill="#0F1233" />
        {[[200, 480], [760, 580], [1190, 610]].map(([x, y], i) => <rect key={i} x={x} y={y} width={26} height={30} fill="#FFD98A" opacity={0.85} />)}
        <rect y={730} width={1920} height={350} fill="#4A4F8A" /><rect y={730} width={1920} height={10} fill={INK} opacity={0.6} />
        <rect y={690} width={1920} height={50} fill="#5B6099" stroke={INK} strokeWidth={4} />
        {Array.from({length: 12}, (_, i) => <rect key={i} x={i * 170 + 30} y={696} width={110} height={34} rx={4} fill="#656BAA" />)}
        <rect x={420} y={850} width={1080} height={70} rx={14} fill="#B5364A" stroke={INK} strokeWidth={5} opacity={0.95} /><rect x={420} y={850} width={1080} height={18} rx={9} fill="#E8618C" />
      </g>
    );
  }
  if (kind === 'wedding') {
    const flags = ['#E8618C', '#F2A33A', '#3B4CCA', '#1F9D8F', '#D6453D'];
    const string = (y0: number, sag: number) => Array.from({length: 22}, (_, i) => {
      const x = 40 + i * 88, y = y0 + sag * Math.sin((i / 21) * Math.PI);
      return <polygon key={i} points={`${x - 26},${y} ${x + 26},${y} ${x},${y + 56 + Math.sin(frame / 10 + i) * 3}`} fill={flags[i % 5]} stroke={INK} strokeWidth={3} />;
    });
    return (
      <g>
        <rect y={0} width={1920} height={760} fill="#F6C98C" opacity={0.55} />
        <path d="M0,90 Q960,200 1920,90" fill="none" stroke={INK} strokeWidth={4} />{string(100, 60)}
        <path d="M0,250 Q960,330 1920,250" fill="none" stroke={INK} strokeWidth={4} />{string(250, 40)}
        <g transform="translate(1330 760)">
          {[-300, 300].map((px) => <rect key={px} x={px - 24} y={-440} width={48} height={440} fill="#F2A33A" stroke={INK} strokeWidth={5} />)}
          <rect x={-360} y={-500} width={720} height={70} rx={14} fill="#D6453D" stroke={INK} strokeWidth={5} />
          <polygon points="-380,-500 0,-640 380,-500" fill="#E8618C" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          {Array.from({length: 11}, (_, i) => <circle key={i} cx={-300 + i * 60} cy={-420 + 12 * Math.sin(i)} r={20} fill={i % 2 ? '#F2A33A' : '#FFD35A'} stroke={INK} strokeWidth={3} />)}
        </g>
        <rect y={760} width={1920} height={320} fill="#E8B66B" /><rect y={760} width={1920} height={8} fill={INK} opacity={0.5} />
        {[160, 560, 960].map((x, i) => <g key={i} transform={`translate(${x} 930)`}><ellipse rx={60} ry={14} fill={INK} opacity={0.18} /><path d="M-26,-4 Q0,-28 26,-4 Z" fill="#D58A1F" stroke={INK} strokeWidth={4} /><path d={`M0,-26 Q${5 + Math.sin(frame / 4 + i) * 3},-56 0,-70 Q-6,-52 0,-26`} fill="#FFB43A" stroke={INK} strokeWidth={2} /></g>)}
      </g>
    );
  }
  if (kind === 'kashi') {
    return (
      <g>
        <circle cx={960} cy={560} r={260} fill="#FFC889" opacity={0.5} /><circle cx={960} cy={560} r={170} fill="#FFB36B" />
        <Shikhara x={420} y={640} s={0.9} color="#C97A5E" /><Shikhara x={960} y={650} s={1.25} color="#D58A6E" /><Shikhara x={1500} y={640} s={0.9} color="#C97A5E" />
        <rect y={640} width={1920} height={440} fill="#7FB7E0" /><rect y={640} width={1920} height={8} fill={INK} opacity={0.5} />
        {Array.from({length: 9}, (_, i) => <path key={i} d={`M${i * 230 - 40 + Math.sin(frame / 16 + i) * 24},${700 + (i % 3) * 44} q40,-18 80,0 q40,18 80,0`} fill="none" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" opacity={0.7} />)}
        {Array.from({length: 7}, (_, i) => <rect key={i} x={-20} y={770 + i * 34} width={1960} height={34} fill={i % 2 ? '#E0C7A0' : '#D8BC92'} stroke={INK} strokeWidth={3} opacity={i < 2 ? 0 : 1} />)}
      </g>
    );
  }
  if (kind === 'courtyard') {
    return (
      <g>
        <Cloud x={420} y={150} s={1.1} /><Cloud x={1300} y={110} s={0.9} />
        <Tree x={330} y={780} s={1.2} leaf="#4FA66A" />
        <g transform="translate(1500 780)">
          <rect x={-190} y={-40} width={380} height={40} fill="#D8BC92" stroke={INK} strokeWidth={5} /><rect x={-160} y={-80} width={320} height={40} fill="#E0C7A0" stroke={INK} strokeWidth={5} />
          <rect x={-120} y={-250} width={240} height={170} fill="#F4C9A0" stroke={INK} strokeWidth={5} /><polygon points="-150,-250 0,-360 150,-250" fill={COL.red} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <path d="M-36,-80 L-36,-170 Q0,-210 36,-170 L36,-80 Z" fill="#7A3B2A" stroke={INK} strokeWidth={4} />
          <g transform={`translate(0 -300) rotate(${Math.sin(frame / 18) * 8} 0 -40)`}><path d="M-22,0 Q0,-44 22,0 Z" fill={COL.amber} stroke={INK} strokeWidth={4} /><circle cy={4} r={6} fill={INK} /></g>
        </g>
        <rect y={780} width={1920} height={300} fill="#E6D3AE" /><rect y={780} width={1920} height={8} fill={INK} opacity={0.45} />
      </g>
    );
  }
  return (
    <g>
      <rect width={1920} height={790} fill="#F4DDB8" /><rect y={742} width={1920} height={50} fill="#B58A5C" stroke={INK} strokeWidth={4} />
      <rect x={1180} y={120} width={380} height={400} rx={14} fill="#CFEAFF" stroke={INK} strokeWidth={8} /><line x1={1370} y1={120} x2={1370} y2={520} stroke={INK} strokeWidth={6} /><line x1={1180} y1={320} x2={1560} y2={320} stroke={INK} strokeWidth={6} />
      <polygon points="1180,520 1560,520 1700,790 1080,790" fill="#FFF3C4" opacity={0.45} />
      <g transform="translate(250 560)"><rect width={430} height={14} fill="#7A5C4A" stroke={INK} strokeWidth={4} /><rect y={-150} width={430} height={14} fill="#7A5C4A" stroke={INK} strokeWidth={4} />
        {['#3B4CCA', '#D6453D', '#1F9D8F', '#F2A33A', '#8A5A9E', '#58B06B', '#E8618C'].map((c, i) => <rect key={i} x={20 + i * 56} y={-134 - (i % 2) * 8} width={44} height={134 + (i % 2) * 8} fill={c} stroke={INK} strokeWidth={3} />)}</g>
      <rect y={790} width={1920} height={290} fill="#C69C6D" /><rect y={790} width={1920} height={8} fill={INK} opacity={0.5} />
      <rect x={420} y={860} width={1080} height={60} rx={12} fill="#58B06B" stroke={INK} strokeWidth={5} opacity={0.9} />
    </g>
  );
};

// ---- props ----------------------------------------------------------------------------------------------------------------------------

export type PropKind = 'bus' | 'magazine' | 'book' | 'diya' | 'gift' | 'calendar' | 'slate' | 'coins' | 'banner' | 'sparkle' | 'tears' | 'letters' | 'heart' | 'bag' | 'text';
export type PropSpec = {id: string; kind: PropKind; x: number; y: number; scale?: number; text?: string; follow?: string; back?: boolean; slideFrom?: number};

/** One prop at its own origin: bottom centre on (0,0) (the banner and the text are centred on their own middle). `t` is frames since it appeared. */
export const PropArt: React.FC<{kind: PropKind; text?: string; t: number; frame: number}> = ({kind, text = '', t, frame}) => {
  switch (kind) {
    case 'bus':
      return (
        <g>
          <ellipse cx={0} cy={4} rx={250} ry={12} fill={INK} opacity={0.2} />
          <rect x={-230} y={-210} width={460} height={160} rx={26} fill={COL.teal} stroke={INK} strokeWidth={6} />
          <rect x={-230} y={-96} width={460} height={20} fill={COL.amber} />
          {[-190, -110, -30, 50].map((wx) => <rect key={wx} x={wx} y={-186} width={64} height={62} rx={10} fill={COL.indigoSoft} stroke={INK} strokeWidth={4} />)}
          <rect x={136} y={-186} width={74} height={104} rx={10} fill={COL.indigoSoft} stroke={INK} strokeWidth={4} />
          <rect x={-250} y={-240} width={420} height={36} rx={10} fill="#C98F5E" stroke={INK} strokeWidth={4} /><rect x={-180} y={-278} width={110} height={44} rx={8} fill="#F6F1E7" stroke={INK} strokeWidth={4} /><rect x={-50} y={-270} width={80} height={36} rx={8} fill={COL.redSoft} stroke={INK} strokeWidth={4} />
          {[-150, 110].map((wx) => <g key={wx} transform={`translate(${wx} -48) rotate(${frame * 9})`}><circle r={40} fill={INK} /><circle r={18} fill={COL.paper} />{[0, 1, 2, 3].map((k) => <line key={k} y2={-16} stroke="#4A4F73" strokeWidth={5} transform={`rotate(${k * 90})`} />)}</g>)}
        </g>
      );
    case 'magazine':
      return (
        <g transform={`rotate(${Math.sin(frame / 20) * 2})`}>
          <rect x={-78} y={-210} width={156} height={210} rx={8} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
          <rect x={-78} y={-210} width={156} height={52} rx={8} fill={COL.red} stroke={INK} strokeWidth={5} />
          <text y={-174} textAnchor="middle" fontFamily={FONT} fontSize={22} fontWeight={800} fill="#FFFFFF">{text || 'Weekly'}</text>
          <rect x={-56} y={-142} width={112} height={76} rx={6} fill={COL.amberSoft} stroke={INK} strokeWidth={3} /><circle cx={-18} cy={-110} r={14} fill="#F6CFA3" stroke={INK} strokeWidth={3} /><path d="M-30,-86 Q-18,-100 -6,-86 Z" fill={COL.indigo} />
          {[-48, -32, -16].map((yy) => <rect key={yy} x={-56} y={yy} width={112} height={7} rx={3} fill="#C9C4B5" />)}
        </g>
      );
    case 'book':
      return (
        <g>
          <path d="M-130,0 L-130,-120 Q-60,-140 0,-110 Q60,-140 130,-120 L130,0 Q60,-22 0,8 Q-60,-22 -130,0 Z" fill="#FFFFFF" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <line x1={0} y1={-108} x2={0} y2={6} stroke={INK} strokeWidth={4} />
          {[-92, -70, -48, -26].map((yy) => <g key={yy}><rect x={-108} y={yy} width={92} height={7} rx={3} fill="#C9C4B5" /><rect x={16} y={yy} width={92} height={7} rx={3} fill="#C9C4B5" /></g>)}
          {text ? <text x={-62} y={-96} textAnchor="middle" fontFamily={FONT} fontSize={34} fontWeight={800} fill={COL.indigo}>{text}</text> : null}
        </g>
      );
    case 'diya':
      return (
        <g>
          <ellipse cy={2} rx={44} ry={9} fill={INK} opacity={0.18} /><path d="M-34,-20 Q0,16 34,-20 Z" fill="#D58A1F" stroke={INK} strokeWidth={4} />
          <path d={`M0,-22 Q${12 + Math.sin(frame / 3) * 4},-62 0,-84 Q-14,-60 0,-22`} fill="#FFB43A" stroke={INK} strokeWidth={3} /><path d="M0,-24 Q6,-46 0,-60 Q-6,-44 0,-24" fill="#FFF3C4" />
        </g>
      );
    case 'gift':
      return (
        <g>
          <rect x={-70} y={-100} width={140} height={100} rx={8} fill={COL.red} stroke={INK} strokeWidth={5} />
          <rect x={-70} y={-120} width={140} height={32} rx={8} fill="#E8618C" stroke={INK} strokeWidth={5} /><rect x={-12} y={-120} width={24} height={120} fill={COL.amber} stroke={INK} strokeWidth={4} />
          <path d="M0,-122 Q-46,-170 -36,-130 M0,-122 Q46,-170 36,-130" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
        </g>
      );
    case 'calendar': {
      const days = Math.min(7, Math.floor(t / 12) + 1);
      return (
        <g>
          <rect x={-180} y={-230} width={360} height={230} rx={22} fill="#FFFFFF" stroke={INK} strokeWidth={6} /><rect x={-180} y={-230} width={360} height={58} rx={22} fill={COL.red} stroke={INK} strokeWidth={6} />
          <text y={-188} textAnchor="middle" fontFamily={FONT} fontSize={34} fontWeight={800} fill="#FFFFFF">{text || 'A week'}</text>
          {Array.from({length: 7}, (_, i) => <g key={i}><rect x={-156 + i * 46} y={-142} width={40} height={64} rx={8} fill={i < days ? COL.amberSoft : '#F1EEE6'} stroke={INK} strokeWidth={3} /><text x={-136 + i * 46} y={-98} textAnchor="middle" fontFamily={FONT} fontSize={26} fontWeight={800} fill={INK}>{i + 1}</text>{i < days - 1 ? <path d={`M${-150 + i * 46},-136 L${-122 + i * 46},-84 M${-122 + i * 46},-136 L${-150 + i * 46},-84`} stroke={COL.red} strokeWidth={4} strokeLinecap="round" /> : null}</g>)}
        </g>
      );
    }
    case 'slate':
      return (
        <g>
          <rect x={-120} y={-170} width={240} height={170} rx={14} fill="#2F4A38" stroke="#7A5C4A" strokeWidth={10} />
          <text y={-62} textAnchor="middle" fontFamily={FONT} fontSize={96} fontWeight={800} fill="#FFFFFF">{text}</text>
        </g>
      );
    case 'coins':
      return (
        <g>
          <path d="M-60,0 Q-90,-70 -30,-110 L30,-110 Q90,-70 60,0 Z" fill="#B5364A" stroke={INK} strokeWidth={5} /><rect x={-34} y={-124} width={68} height={22} rx={8} fill={COL.amber} stroke={INK} strokeWidth={4} />
          {[0, 1, 2].map((i) => <g key={i} transform={`translate(${70 + i * 44} ${-16 - (i % 2) * 18})`}><ellipse rx={24} ry={24} fill="#FFD35A" stroke={INK} strokeWidth={4} /><text y={9} textAnchor="middle" fontFamily={FONT} fontSize={26} fontWeight={800} fill="#8A5A00">₹</text></g>)}
        </g>
      );
    case 'banner': {
      const lines = wrapLines(text, 26, 2), k = ease.outBack(prog(t, 0, 24));
      return (
        <g transform={`scale(${k})`}>
          <rect x={-620} y={-110} width={1240} height={lines.length > 1 ? 230 : 160} rx={34} fill="#FFFFFF" stroke={INK} strokeWidth={8} />
          <rect x={-620} y={-110} width={1240} height={lines.length > 1 ? 230 : 160} rx={34} fill={COL.amberSoft} opacity={0.9} />
          {lines.map((l, i) => <text key={i} y={(lines.length > 1 ? -8 : 20) + i * 96} textAnchor="middle" fontFamily={FONT} fontSize={lines.length > 1 ? 84 : 76} fontWeight={800} fill={INK}>{l}</text>)}
        </g>
      );
    }
    case 'sparkle':
      return (
        <g>
          {Array.from({length: 8}, (_, i) => { const a = (i / 8) * Math.PI * 2, r = 30 + ((t * 2 + i * 9) % 60), o = 1 - ((t * 2 + i * 9) % 60) / 60; return <g key={i} opacity={o}><line x1={Math.cos(a) * 24} y1={Math.sin(a) * 24} x2={Math.cos(a) * r} y2={Math.sin(a) * r} stroke={i % 2 ? COL.amber : '#FFD35A'} strokeWidth={9} strokeLinecap="round" /></g>; })}
        </g>
      );
    case 'tears':
      return (
        <g>
          {[0, 1, 2].map((i) => { const p = ((t * 2.2 + i * 22) % 66) / 66; return <path key={i} transform={`translate(${i * 16 - 16} ${p * 150})`} d="M0,-18 Q12,0 0,12 Q-12,0 0,-18" fill="#6FB6F2" stroke={INK} strokeWidth={3} opacity={Math.min(1, 1.6 - p * 1.6)} />; })}
        </g>
      );
    case 'letters':
      return (
        <g>
          {text.split(' ').filter(Boolean).slice(0, 5).map((ch, i) => <g key={i} transform={`translate(${(i - 2) * 92} ${Math.sin(frame / 12 + i * 1.3) * 12})`} opacity={Math.min(1, prog(t, i * 7, 14))}><rect x={-38} y={-64} width={76} height={84} rx={16} fill="#FFFFFF" stroke={COL.indigo} strokeWidth={5} /><text y={2} textAnchor="middle" fontFamily={FONT} fontSize={56} fontWeight={800} fill={INK}>{ch}</text></g>)}
        </g>
      );
    case 'heart':
      return <g transform={`scale(${1 + Math.sin(frame / 7) * 0.08})`}><path d="M0,0 C-70,-50 -60,-110 0,-84 C60,-110 70,-50 0,0 Z" fill="#E8618C" stroke={INK} strokeWidth={5} strokeLinejoin="round" /></g>;
    case 'bag':
      return <g><path d="M-50,0 L-60,-110 Q0,-140 60,-110 L50,0 Z" fill="#C98F5E" stroke={INK} strokeWidth={5} /><text y={-50} textAnchor="middle" fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK}>{text || 'POST'}</text></g>;
    default:
      return <text textAnchor="middle" fontFamily={FONT} fontSize={64} fontWeight={800} fill={INK} stroke="#FFFFFF" strokeWidth={10} paintOrder="stroke">{text}</text>;
  }
};

/** A speech or thought bubble above (x, y), its tail pointing down to the speaker; text wraps to at most three lines. */
export const SpeechBubble: React.FC<{x: number; y: number; text: string; kind?: 'say' | 'think'; t: number}> = ({x, y, text, kind = 'say', t}) => {
  const k = ease.outBack(prog(t, 0, 16));
  if (k <= 0.01) return null;
  const lines = wrapLines(text, 24, 3), w = Math.max(...lines.map((l) => l.length)) * 25 + 60, h = lines.length * 46 + 36;
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} opacity={Math.min(1, k)}>
      {kind === 'think'
        ? <><circle cx={0} cy={26} r={10} fill="#FFFFFF" stroke={INK} strokeWidth={4} /><circle cx={-22} cy={4} r={16} fill="#FFFFFF" stroke={INK} strokeWidth={4} /></>
        : <polygon points="-22,-4 22,-4 0,34" fill="#FFFFFF" stroke={INK} strokeWidth={5} strokeLinejoin="round" />}
      <rect x={-w / 2} y={-h - 2} width={w} height={h} rx={kind === 'think' ? h / 2.4 : 26} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
      {kind === 'say' ? <rect x={-20} y={-8} width={40} height={10} fill="#FFFFFF" /> : null}
      {lines.map((l, i) => <text key={i} y={-h + 36 + i * 46} textAnchor="middle" fontFamily={FONT} fontSize={34} fontWeight={700} fill={INK}>{l}</text>)}
    </g>
  );
};
