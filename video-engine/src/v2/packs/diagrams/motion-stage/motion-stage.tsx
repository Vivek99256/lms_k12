import React from 'react';
import type {At, PanelRenderProps} from '../../../types.ts';
import type {MActor, MotionStageParams} from './motion-stage.meta.ts';
import {ShapeView} from '../labeled-diagram/labeled-diagram.tsx';
import {Canvas, Title, Txt, accentOf, clamp01, readable, reveal, titleHeight, useBase} from '../lib/kit.tsx';
import {pathPoint, resolveKeys, sampleTrack, squashFromVelocity, type Key, type PathSpec} from '../lib/track.ts';
import {safePath} from '../lib/svg-path.ts';
import type {PanelTime} from '../../../panel-time.ts';

type Pose = {x: number; y: number; rot: number; heading: number; scale: number; opacity: number};

function poseAt(a: MActor, keys: Key[], frame: number, smooth = true): Pose {
  const st = sampleTrack(keys, frame, {x: 0, y: 0});
  if (a.path) {
    const pt = pathPoint(a.path as PathSpec, st.p, smooth);
    return {x: pt.x, y: pt.y, rot: st.rotate + (a.orient ? pt.heading : 0), heading: pt.heading, scale: st.scale, opacity: st.opacity};
  }
  return {x: st.x, y: st.y, rot: st.rotate, heading: 0, scale: st.scale, opacity: st.opacity};
}

const Sprite: React.FC<{a: MActor; fill: string; stroke: string; sw: number}> = ({a, fill, stroke, sw}) => {
  const r = a.size / 2;
  const common = {fill, stroke, strokeWidth: sw, strokeLinejoin: 'round' as const, vectorEffect: 'non-scaling-stroke' as const};
  switch (a.sprite) {
    case 'square': return <rect x={-r} y={-r} width={a.size} height={a.size} rx={r * 0.14} {...common} />;
    case 'triangle': return <polygon points={`${r},0 ${-r * 0.8},${-r * 0.85} ${-r * 0.8},${r * 0.85}`} {...common} />;
    case 'arrow': return <polygon points={`${r},0 ${r * 0.1},${-r * 0.75} ${r * 0.1},${-r * 0.3} ${-r},${-r * 0.3} ${-r},${r * 0.3} ${r * 0.1},${r * 0.3} ${r * 0.1},${r * 0.75}`} {...common} />;
    case 'path': { const d = safePath(a.d); return d ? <path d={d} transform={`scale(${a.size / 100})`} {...common} /> : null; }
    default: return <circle r={r} {...common} />;
  }
};

const keyResolver = (time: PanelTime) => (at: unknown) => time.at(at as At);

export const MotionStage: React.FC<PanelRenderProps<MotionStageParams>> = ({params, time, width, height}) => {
  const base = useBase(width, height);
  const {fs, u, s} = base;
  const top = titleHeight(params.title, fs);
  const pad = fs * 0.5;
  const [vbW, vbH] = params.viewBox;
  const box = {x: pad, y: top + pad, w: width - 2 * pad, h: height - top - 2 * pad};
  const scale = Math.min(box.w / vbW, box.h / vbH);
  const ox = box.x + (box.w - vbW * scale) / 2, oy = box.y + (box.h - vbH * scale) / 2;
  const frame = time.frame;
  const gap = time.dur(900);
  const tracks = params.actors.map((a) => resolveKeys(a.keys, keyResolver(time), gap, 0));

  return (
    <Canvas width={width} height={height}>
      <Title title={params.title} base={base} opacity={clamp01(time.progress(undefined, 500) * 2)} />
      <g transform={`translate(${ox} ${oy}) scale(${scale})`}>
        {(params.scenery ?? []).map((sh, i) => <ShapeView key={'s' + i} sh={sh} i={i} base={base} p={reveal(time, sh.at, i, {baseMs: 100, gapMs: 100, ms: 400})} />)}
        {params.actors.map((a, i) => {
          const keys = tracks[i];
          const col = accentOf(s, a.color ?? i);
          const pose = poseAt(a, keys, frame);
          const prev = poseAt(a, keys, frame - 1);
          const speed = Math.hypot(pose.x - prev.x, pose.y - prev.y);
          const sq = a.squash ? squashFromVelocity(speed, a.size * 0.5, a.squash) : {sx: 1, sy: 1};
          const travel = speed > 1e-6 ? (Math.atan2(pose.y - prev.y, pose.x - prev.x) * 180) / Math.PI : 0;
          const trail: React.ReactNode[] = [];
          if (a.trail) for (let k = 1; k <= 14; k++) {
            const q = poseAt(a, keys, frame - k * 3);
            trail.push(<circle key={k} cx={q.x} cy={q.y} r={(a.size / 2) * (1 - k / 18) * 0.7} fill={col.solid} opacity={0.35 * (1 - k / 15) * pose.opacity} />);
          }
          let pathNode: React.ReactNode = null;
          if (a.showPath && a.path) {
            const pts: [number, number][] = [];
            for (let k = 0; k <= 60; k++) { const q = pathPoint(a.path as PathSpec, k / 60); pts.push([q.x, q.y]); }
            pathNode = <polyline points={pts.map((q) => q.join(',')).join(' ')} fill="none" stroke={s.inkSoft} strokeWidth={2.5 * u} strokeDasharray={`${7 * u} ${7 * u}`} opacity={0.55} vectorEffect="non-scaling-stroke" />;
          }
          return (
            <g key={a.id}>
              {pathNode}
              {trail}
              <g transform={`translate(${pose.x} ${pose.y}) rotate(${travel}) scale(${sq.sx} ${sq.sy}) rotate(${-travel}) rotate(${pose.rot}) scale(${pose.scale})`} opacity={pose.opacity}>
                <Sprite a={a} fill={col.solid} stroke={s.bg} sw={2.5 * u} />
              </g>
            </g>
          );
        })}
      </g>
      {params.actors.map((a, i) => {
        if (!a.label) return null;
        const pose = poseAt(a, tracks[i], frame);
        const col = accentOf(s, a.color ?? i);
        return <Txt key={'l' + a.id} x={ox + pose.x * scale} y={oy + (pose.y - (a.size / 2) * pose.scale) * scale - fs * 0.7} text={a.label} fs={fs} fill={readable(s, col.solid)} halo={s.bg} weight={700} opacity={pose.opacity} />;
      })}
    </Canvas>
  );
};
