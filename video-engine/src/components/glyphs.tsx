// A small library of flat educational glyphs (100x100) so illustrations can be built from the plan's own words for any subject.
// A label is matched to a glyph by keyword; when nothing matches the item gets a neutral shape with its initial, never a wrong picture.
import React from 'react';
import {C, FONT_SANS} from '../lib/theme';

type G = (c: string, c2: string) => React.ReactNode;

const stroke = {fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round'} as const;

export const GLYPHS: Record<string, G> = {
  sun: (c) => (
    <g>
      <circle cx={50} cy={50} r={18} fill={c} />
      {Array.from({length: 8}).map((_, i) => {
        const a = (i * Math.PI) / 4;
        return <line key={i} x1={50 + Math.cos(a) * 28} y1={50 + Math.sin(a) * 28} x2={50 + Math.cos(a) * 40} y2={50 + Math.sin(a) * 40} stroke={c} strokeWidth={6} strokeLinecap="round" />;
      })}
    </g>
  ),
  drop: (c) => <path d="M50 12 C 70 38 78 52 78 62 A 28 28 0 0 1 22 62 C 22 52 30 38 50 12 Z" fill={c} />,
  leaf: (c, c2) => (
    <g>
      <path d="M20 78 C 18 40 44 18 82 20 C 84 58 60 82 20 78 Z" fill={c} />
      <path d="M22 78 C 40 58 58 42 74 28" stroke={c2} strokeWidth={4} {...stroke} />
    </g>
  ),
  atom: (c, c2) => (
    <g>
      <circle cx={50} cy={50} r={8} fill={c} />
      {[0, 60, 120].map((r) => (
        <ellipse key={r} cx={50} cy={50} rx={40} ry={15} transform={`rotate(${r} 50 50)`} stroke={c2} strokeWidth={4} fill="none" />
      ))}
    </g>
  ),
  magnet: (c, c2) => (
    <g>
      <path d="M22 20 L 22 56 A 28 28 0 0 0 78 56 L 78 20" stroke={c} strokeWidth={16} fill="none" strokeLinecap="butt" />
      <rect x={14} y={14} width={16} height={16} fill={c2} />
      <rect x={70} y={14} width={16} height={16} fill={c2} />
    </g>
  ),
  thermometer: (c) => (
    <g>
      <rect x={42} y={10} width={16} height={56} rx={8} fill="none" stroke={c} strokeWidth={5} />
      <circle cx={50} cy={74} r={15} fill={c} />
      <rect x={46} y={30} width={8} height={40} fill={c} />
    </g>
  ),
  bulb: (c, c2) => (
    <g>
      <path d="M50 12 C 72 12 80 34 68 50 C 62 58 62 62 62 68 L 38 68 C 38 62 38 58 32 50 C 20 34 28 12 50 12 Z" fill={c} />
      <rect x={38} y={72} width={24} height={8} rx={3} fill={c2} />
      <rect x={42} y={83} width={16} height={6} rx={3} fill={c2} />
    </g>
  ),
  gear: (c, c2) => (
    <g>
      {Array.from({length: 8}).map((_, i) => (
        <rect key={i} x={45} y={8} width={10} height={20} rx={2} fill={c} transform={`rotate(${i * 45} 50 50)`} />
      ))}
      <circle cx={50} cy={50} r={30} fill={c} />
      <circle cx={50} cy={50} r={12} fill={c2} />
    </g>
  ),
  person: (c) => (
    <g>
      <circle cx={50} cy={28} r={14} fill={c} />
      <path d="M22 86 C 22 58 36 48 50 48 C 64 48 78 58 78 86 Z" fill={c} />
    </g>
  ),
  book: (c, c2) => (
    <g>
      <path d="M12 22 L 48 28 L 48 82 L 12 76 Z" fill={c} />
      <path d="M88 22 L 52 28 L 52 82 L 88 76 Z" fill={c2} />
    </g>
  ),
  globe: (c, c2) => (
    <g>
      <circle cx={50} cy={50} r={36} fill={c} />
      <path d="M50 14 C 30 34 30 66 50 86 M50 14 C 70 34 70 66 50 86 M14 50 L 86 50" stroke={c2} strokeWidth={3.5} fill="none" />
    </g>
  ),
  cell: (c, c2) => (
    <g>
      <ellipse cx={50} cy={50} rx={40} ry={32} fill={c} />
      <circle cx={46} cy={48} r={12} fill={c2} />
      <circle cx={70} cy={60} r={5} fill={c2} />
      <circle cx={28} cy={62} r={4} fill={c2} />
    </g>
  ),
  flask: (c, c2) => (
    <g>
      <path d="M40 10 L 60 10 L 60 36 L 82 80 A 6 6 0 0 1 76 88 L 24 88 A 6 6 0 0 1 18 80 L 40 36 Z" fill="none" stroke={c} strokeWidth={5} strokeLinejoin="round" />
      <path d="M30 66 L 70 66 L 79 82 L 21 82 Z" fill={c2} />
    </g>
  ),
  wave: (c) => <path d="M8 52 C 20 24 32 24 44 52 C 56 80 68 80 80 52 C 86 40 92 36 96 38" stroke={c} strokeWidth={8} {...stroke} />,
  arrow: (c) => (
    <g>
      <line x1={14} y1={50} x2={78} y2={50} stroke={c} strokeWidth={10} strokeLinecap="round" />
      <path d="M62 28 L 90 50 L 62 72" stroke={c} strokeWidth={10} {...stroke} />
    </g>
  ),
  star: (c) => <path d="M50 10 L 61 38 L 91 40 L 68 59 L 76 88 L 50 72 L 24 88 L 32 59 L 9 40 L 39 38 Z" fill={c} />,
  house: (c, c2) => (
    <g>
      <path d="M12 50 L 50 16 L 88 50 Z" fill={c2} />
      <rect x={22} y={50} width={56} height={36} fill={c} />
      <rect x={43} y={62} width={14} height={24} fill={c2} />
    </g>
  ),
  car: (c, c2) => (
    <g>
      <path d="M10 64 L 14 46 C 16 40 20 38 26 38 L 64 38 C 70 38 74 40 78 46 L 90 56 L 90 70 L 10 70 Z" fill={c} />
      <circle cx={28} cy={72} r={10} fill={c2} />
      <circle cx={72} cy={72} r={10} fill={c2} />
    </g>
  ),
  ball: (c, c2) => (
    <g>
      <circle cx={50} cy={50} r={34} fill={c} />
      <path d="M20 40 Q 50 56 80 40" stroke={c2} strokeWidth={4} fill="none" />
    </g>
  ),
  scale: (c, c2) => (
    <g>
      <line x1={50} y1={16} x2={50} y2={84} stroke={c} strokeWidth={6} />
      <line x1={18} y1={30} x2={82} y2={30} stroke={c} strokeWidth={6} strokeLinecap="round" />
      <path d="M10 56 L 26 56 L 18 34 Z M74 56 L 90 56 L 82 34 Z" fill={c2} />
      <rect x={32} y={82} width={36} height={6} rx={3} fill={c} />
    </g>
  ),
  lens: (c, c2) => (
    <g>
      <circle cx={42} cy={42} r={26} fill="none" stroke={c} strokeWidth={8} />
      <line x1={62} y1={62} x2={88} y2={88} stroke={c2} strokeWidth={12} strokeLinecap="round" />
    </g>
  ),
  compass: (c, c2) => (
    <g>
      <circle cx={50} cy={50} r={36} fill="none" stroke={c} strokeWidth={6} />
      <path d="M50 22 L 60 50 L 50 78 L 40 50 Z" fill={c2} />
    </g>
  ),
  ruler: (c, c2) => (
    <g>
      <rect x={8} y={36} width={84} height={28} rx={4} fill={c} />
      {Array.from({length: 9}).map((_, i) => (
        <line key={i} x1={16 + i * 8.5} y1={36} x2={16 + i * 8.5} y2={i % 2 ? 48 : 54} stroke={c2} strokeWidth={3} />
      ))}
    </g>
  ),
  clock: (c, c2) => (
    <g>
      <circle cx={50} cy={50} r={36} fill="none" stroke={c} strokeWidth={7} />
      <path d="M50 28 L 50 50 L 66 60" stroke={c2} strokeWidth={6} {...stroke} />
    </g>
  ),
  cloud: (c) => <path d="M28 72 C 12 72 8 50 28 48 C 28 28 56 22 64 42 C 84 36 92 66 74 72 Z" fill={c} />,
  question: (c, c2) => (
    <g>
      <circle cx={50} cy={50} r={40} fill={c} opacity={0.16} />
      <path d="M34 38 C 34 22 66 22 66 40 C 66 52 50 52 50 66" stroke={c} strokeWidth={9} {...stroke} />
      <circle cx={50} cy={80} r={6} fill={c2} />
    </g>
  ),
  seed: (c, c2) => (
    <g>
      <path d="M50 88 L 50 52" stroke={c2} strokeWidth={6} {...stroke} />
      <path d="M50 56 C 30 56 22 40 24 26 C 42 26 52 36 50 56 Z M50 50 C 66 50 76 38 76 24 C 60 24 50 32 50 50 Z" fill={c} />
    </g>
  ),
};

const KEYWORDS: [RegExp, string][] = [
  [/sun|light|solar|day/i, 'sun'], [/water|rain|drop|liquid|river/i, 'drop'], [/plant|leaf|tree|grow|photosyn|green/i, 'leaf'],
  [/atom|molecul|particle|electron|nucle/i, 'atom'], [/magnet/i, 'magnet'], [/heat|temperature|thermo|hot|cold/i, 'thermometer'],
  [/idea|energy|electric|bulb|think|power/i, 'bulb'], [/machine|gear|mechanism|engine|tool|process/i, 'gear'],
  [/person|people|student|scientist|human|child|farmer|teacher|doctor/i, 'person'], [/book|textbook|read|record|law|theory|knowledge/i, 'book'],
  [/earth|world|planet|globe|map|global/i, 'globe'], [/cell|organ|biolog|body|living|life/i, 'cell'], [/chemic|lab|experiment|reaction|beaker|test/i, 'flask'],
  [/wave|sound|signal|vibrat|frequency|vapou?r|steam|evaporat/i, 'wave'], [/star|space|night|galaxy/i, 'star'], [/house|home|building|city|school/i, 'house'],
  [/car|vehicle|motion|speed|travel|bike|train/i, 'car'], [/ball|throw|bounce|cricket|sport|game/i, 'ball'], [/mass|weigh|balance|measure|compare/i, 'scale'],
  [/observ|look|notice|inspect|microscope|magnif|examine/i, 'lens'], [/direction|compass|navigate|guide|purpose/i, 'compass'],
  [/unit|length|distance|ruler|scale|size|metre|meter/i, 'ruler'], [/time|clock|history|duration|period|age/i, 'clock'], [/weather|cloud|air|wind|atmos/i, 'cloud'],
  [/seed|begin|start|sprout|germin/i, 'seed'], [/cause|effect|then|result|lead|arrow|flow/i, 'arrow'],
];

/** The glyph name for a label, or null when no keyword fits. */
export const glyphName = (label: string): string | null => {
  for (const [re, name] of KEYWORDS) if (re.test(label)) return name;
  return null;
};

export const Glyph: React.FC<{name?: string | null; label?: string; size?: number; color?: string; color2?: string}> = ({name, label = '', size = 120, color = C.indigo, color2 = C.amber}) => {
  const n = name ?? glyphName(label);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      {n && GLYPHS[n] ? (
        GLYPHS[n](color, color2)
      ) : (
        <g>
          <circle cx={50} cy={50} r={38} fill={color} opacity={0.16} />
          <circle cx={50} cy={50} r={38} fill="none" stroke={color} strokeWidth={5} />
          <text x={50} y={64} textAnchor="middle" fontFamily={FONT_SANS} fontWeight={800} fontSize={42} fill={color}>
            {(label.trim()[0] ?? '•').toUpperCase()}
          </text>
        </g>
      )}
    </svg>
  );
};
