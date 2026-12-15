// Real anatomical diagram (Image Library asset 241, CC BY 4.0, DBCLS) with a signal animated along the drawn motor nerve to the muscle.
// The picture itself is shown unmodified; the pulse and the muscle flash are overlays.
import React from 'react';
import {Img, staticFile} from 'remotion';
import {clamp, lerp} from '../../../lib/anim';
import type {AssetCtx, AssetDef} from '../../engine/types';

// Image-space (1920 x 1920) points following the dark motor-neuron line, from its cell body in the spinal cord to the muscle.
const PATH: [number, number][] = [[916, 1086], [930, 1132], [962, 1176], [1010, 1190], [1090, 1182], [1170, 1166], [1250, 1182], [1322, 1220], [1362, 1268], [1364, 1330], [1330, 1396], [1262, 1458], [1176, 1506], [1090, 1560], [1034, 1622], [1008, 1690], [1002, 1742]];
const MUSCLE: [number, number] = [892, 1706];

function along(t: number): [number, number] {
  const seg = PATH.length - 1, x = clamp(t) * seg, i = Math.min(seg - 1, Math.floor(x)), f = x - i;
  return [lerp(PATH[i][0], PATH[i + 1][0], f), lerp(PATH[i][1], PATH[i + 1][1], f)];
}

export const NerveDiagram: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const size = Number(ctx.props.size ?? 760);
  const k = size / 1920;
  const credit = typeof ctx.props.credit === 'string' ? (ctx.props.credit as string) : '';
  const sig = ctx.p('signal'), mus = ctx.p('muscle');
  const show = ctx.p('show');
  const sc = 1 - 0.05 * (1 - show);
  const trail = Array.from({length: 9}, (_, i) => along(sig - i * 0.022));
  const head = along(sig);
  const flash = mus > 0 ? 0.5 + 0.5 * Math.sin(ctx.frame / 2.4) : 0;
  return (
    <g transform={`scale(${sc})`}>
      <rect x={-size / 2 - 18} y={-size / 2 - 18} width={size + 36} height={size + 36 + (credit ? 36 : 0)} rx={22} fill="#fff" opacity={0.98} />
      <foreignObject x={-size / 2} y={-size / 2} width={size} height={size}>
        <Img src={staticFile('explainer/assets/image-library-241.png')} style={{width: size, height: size}} />
      </foreignObject>
      <g transform={`translate(${-size / 2} ${-size / 2}) scale(${k})`}>
        {sig > 0 ? trail.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={Math.max(6, 22 - i * 2)} fill="#FFC83D" opacity={(1 - i / 9) * 0.65 * (sig < 1 ? 1 : 0.4)} />) : null}
        {sig > 0 ? <circle cx={head[0]} cy={head[1]} r={26} fill="#FFE27A" stroke="#F29F05" strokeWidth={6} opacity={sig < 1 ? 1 : 0.5} /> : null}
        {mus > 0 ? <ellipse cx={MUSCLE[0]} cy={MUSCLE[1]} rx={330 - 40 * mus} ry={92 + 14 * mus} fill={`rgba(255,200,60,${0.12 + 0.28 * flash * mus})`} stroke={`rgba(255,160,0,${0.55 * mus})`} strokeWidth={8} /> : null}
      </g>
      {credit ? <text x={0} y={size / 2 + 26} textAnchor="middle" fontFamily="Inter, sans-serif" fontSize={17} fill="#5b6075">{credit}</text> : null}
    </g>
  );
};

export const nerveDiagramAsset: AssetDef = {
  id: 'biology.motor-pathway-diagram',
  kind: 'image',
  subject: 'biology',
  title: 'Motor nerve from the spinal cord to a muscle (picture)',
  concepts: ['nerve', 'neuron', 'motor neuron', 'nervous tissue', 'muscle', 'signal', 'spinal cord', 'brain', 'body response', 'coordination'],
  description: 'Image Library asset 241 (CC BY 4.0, credit required) with an animated signal along the motor neuron to the muscle. Signal travels with signal; muscle flashes with muscle.',
  props: {size: {kind: 'number', default: 760}, credit: {kind: 'string'}},
  actions: {
    show: {description: 'Pop the picture in.', params: {}},
    signal: {description: 'Send the pulse along the nerve (0..1 progress is the action itself).', params: {}},
    muscle: {description: 'Flash the muscle when the signal arrives.', params: {}},
  },
  renderer: 'svg',
  licence: {type: 'cc-by', credit: '"202210 Brain spinal-cord anterior-horn-cells motor-nerves muscles" by DBCLS, CC BY 4.0'},
  size: {w: 800, h: 836},
  component: NerveDiagram,
};
