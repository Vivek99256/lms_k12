// Generic media assets: a licensed picture card (with the credit line its licence requires) and a small counter chip.
import React from 'react';
import {Img, staticFile} from 'remotion';
import type {AssetCtx, AssetDef} from '../../engine/types';

const s = (c: AssetCtx, k: string, d: string) => (typeof c.props[k] === 'string' ? (c.props[k] as string) : d);

/** A picture from the Image Library (or any licensed file) on a white card. The credit is always drawn when given. */
export const ImageCard: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const w = Number(ctx.props.width ?? 560), h = Number(ctx.props.height ?? 560);
  const credit = s(ctx, 'credit', '');
  const src = s(ctx, 'src', '');
  const sc = 1 - 0.06 * (1 - ctx.p('show'));
  return (
    <g transform={`scale(${sc})`}>
      <rect x={-w / 2 - 16} y={-h / 2 - 16} width={w + 32} height={h + 32 + (credit ? 34 : 0)} rx={22} fill="#fff" opacity={0.97} />
      <foreignObject x={-w / 2} y={-h / 2} width={w} height={h}>
        <div style={{width: w, height: h, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          {src ? <Img src={staticFile(src)} style={{maxWidth: w, maxHeight: h, objectFit: 'contain'}} /> : null}
        </div>
      </foreignObject>
      {credit ? <text x={0} y={h / 2 + 22} textAnchor="middle" fontFamily="Inter, sans-serif" fontSize={17} fill="#5b6075">{credit}</text> : null}
    </g>
  );
};

export const Counter: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const v = Math.round(ctx.num('set', 'value', Number(ctx.props.start ?? 0)));
  const prefix = s(ctx, 'prefix', 'Day');
  return (
    <g>
      <rect x={-92} y={-34} width={184} height={68} rx={34} fill="rgba(255,255,255,0.94)" stroke="#3b4a9c" strokeWidth={5} />
      <text x={0} y={2} textAnchor="middle" dominantBaseline="central" fontFamily="Inter, sans-serif" fontWeight={800} fontSize={38} fill="#2a3475">{prefix} {v}</text>
    </g>
  );
};

export const mediaAssets: AssetDef[] = [
  {id: 'common.image-card', kind: 'image', subject: 'common', title: 'Licensed picture card', concepts: ['image', 'picture', 'diagram', 'micrograph', 'photo'], description: 'A picture file on a white card, with the credit its licence requires drawn underneath. Use only Image Library assets whose licence allows video.', props: {src: {kind: 'string'}, credit: {kind: 'string'}, width: {kind: 'number'}, height: {kind: 'number'}}, actions: {show: {description: 'Pop the card in.', params: {}}}, renderer: 'svg', licence: {type: 'other', credit: 'per picture, from the Image Library licence record'}, component: ImageCard},
  {id: 'common.counter', kind: 'prop', subject: 'common', title: 'Counter chip (e.g. Day 3)', concepts: ['day', 'time', 'counter', 'step'], description: 'Small pill showing a prefix and a whole number; set.value changes the number.', props: {prefix: {kind: 'string'}, start: {kind: 'number'}}, actions: {set: {description: 'Set the shown number (interpolates, rounded).', params: {value: {kind: 'number', min: 0, max: 999}}}}, renderer: 'svg', licence: {type: 'own'}, size: {w: 184, h: 68}, component: Counter},
];
