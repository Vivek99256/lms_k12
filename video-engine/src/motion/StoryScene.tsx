// A story told as a cartoon scene: a stage (village, terrace, wedding ...), a cast of characters who walk, gesture, bow and speak, props that pop in, speech and
// thought bubbles and a slow camera, all placed on the sentences of the narration (the story spec says "at sentence N, this happens"). Everything is a pure function
// of the frame. The spec is plain data (derive.ts validates it); nothing here names a chapter, a person or a plot.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {Figure, LOOKS} from './figure.tsx';
import {TitleChip, speechAt, talkAt} from './kit.tsx';
import {camTransform, rig, type CamKey} from './rig.ts';
import {PropArt, SpeechBubble, Stage, STAGE_BG, STAGE_GROUND, type PropSpec, type StageKind} from './story.tsx';

export type CastSpec = {id: string; look: string; x: number; face?: number; height?: number};
export type PoseKeys = Partial<{x: number; face: number; point: number; think: number; cheer: number; explain: number; bow: number; smile: number; brow: number}>;
export type Moment = {at: number; cam?: {x?: number; y?: number; z?: number}; show?: string[]; hide?: string[]; say?: string; bubble?: {who: string; text: string; kind?: 'say' | 'think'} | null; pose?: Record<string, PoseKeys>};
export type StorySpec = {stage: StageKind; cast: CastSpec[]; props?: PropSpec[]; moments: Moment[]};
export type StoryProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; sf: number[]; story: StorySpec};

type Key = {f: number; v: number; len: number};
const value = (keys: Key[], init: number, frame: number): number => {
  let cur = init;
  for (const k of keys) {
    if (frame < k.f) break;
    const t = ease.inOutCubic(prog(frame, k.f, k.len));
    cur = cur + (k.v - cur) * t;
    if (t < 1) break;
  }
  return cur;
};

export const StoryScene: React.FC<StoryProps> = ({amp, title, sf, story}) => {
  const frame = useCurrentFrame();
  const moments = [...story.moments].sort((a, b) => a.at - b.at);
  const at = (m: Moment) => sf[Math.max(0, m.at - 1)] ?? 0;

  // per-character animation tracks
  const tracks: Record<string, Record<string, Key[]>> = {};
  const last: Record<string, Record<string, number>> = {};
  for (const c of story.cast) { tracks[c.id] = {}; last[c.id] = {x: c.x, face: c.face ?? 1}; }
  for (const m of moments) {
    for (const [who, p] of Object.entries(m.pose ?? {})) {
      if (!tracks[who]) continue;
      for (const [param, v] of Object.entries(p)) {
        if (typeof v !== 'number') continue;
        const prev = last[who][param] ?? 0;
        const len = param === 'x' ? Math.max(30, Math.abs(v - prev) / 5) : param === 'face' ? 10 : 22;
        (tracks[who][param] ??= []).push({f: at(m), v, len});
        last[who][param] = v;
      }
    }
  }
  const stateOf = (c: CastSpec, f: number) => {
    const tr = tracks[c.id], get = (k: string, d: number) => value(tr[k] ?? [], d, f);
    return {x: get('x', c.x), face: get('face', c.face ?? 1), point: get('point', 0), think: get('think', 0), cheer: get('cheer', 0), explain: get('explain', 0), bow: get('bow', 0), smile: get('smile', 0.3), brow: get('brow', 0)};
  };

  const doneMoments = moments.filter((m) => at(m) <= frame);
  const speaker = [...doneMoments].reverse().find((m) => m.say)?.say ?? story.cast[0]?.id;
  const bubbleM = [...doneMoments].reverse().find((m) => m.bubble !== undefined);
  const camKeys: CamKey[] = moments.filter((m) => m.cam).map((m) => ({f: at(m), ...m.cam}));
  const cam = rig(frame, camKeys, 44);

  const pos = (c: CastSpec) => stateOf(c, frame);
  const figs = story.cast.map((c) => {
    const s = pos(c), prev = stateOf(c, Math.max(0, frame - 1)), height = c.height ?? 330;
    const speed = Math.abs(s.x - prev.x), run = Math.min(1, speed / 5) * 0.55;
    const talking = c.id === speaker;
    const mood = {explain: Math.max(s.explain, talking ? speechAt(amp, frame) * 0.85 : 0), think: s.think, brow: s.brow, smile: s.smile};
    return {c, s, height, node: <Figure key={c.id} x={s.x} ground={STAGE_GROUND} height={height} face={s.face} frame={frame} look={LOOKS[c.look] ?? LOOKS.coach} mouth={talking ? talkAt(amp, frame) : 0.12} point={s.point} cheer={s.cheer} bow={s.bow} run={run} phase={s.x / (height * 0.36)} lean={0.05} lively {...mood} />};
  });

  const propLayer = (back: boolean) => (story.props ?? []).filter((p) => !!p.back === back).map((p) => {
    const shown = moments.find((m) => m.show?.includes(p.id));
    if (!shown || at(shown) > frame) return null;
    const hidden = moments.find((m) => m.hide?.includes(p.id) && at(m) > at(shown));
    const t = frame - at(shown), hideF = hidden ? at(hidden) : null;
    if (hideF !== null && frame > hideF + 12) return null;
    const o = hideF !== null ? 1 - prog(frame, hideF, 12) : 1;
    const k = Math.max(0.001, ease.outBack(prog(t, 0, 16)));
    let x = p.x, y = p.y;
    if (p.follow) {
      const f = figs.find((g) => g.c.id === p.follow);
      if (f) { x = f.s.x + p.x; y = STAGE_GROUND - f.height + p.y; }
    }
    const slide = (p.slideFrom ?? 0) * (1 - ease.outCubic(prog(t, 0, 80)));
    return <g key={p.id} opacity={o} transform={`translate(${x + slide} ${y}) scale(${(p.scale ?? 1) * (p.slideFrom ? 1 : k)})`}><PropArt kind={p.kind} text={p.text} t={t} frame={frame} /></g>;
  });

  const bubble = bubbleM?.bubble ?? null;
  const bubbleFig = bubble ? figs.find((g) => g.c.id === bubble.who) : null;
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <g transform={camTransform(cam)}>
        <rect x={-1200} y={-800} width={4320} height={2680} fill={STAGE_BG[story.stage]} />
        <Stage kind={story.stage} frame={frame} />
        {propLayer(true)}
        {figs.map((f) => f.node)}
        {propLayer(false)}
        {bubble && bubbleFig && bubbleM ? <SpeechBubble x={Math.min(1700, Math.max(260, bubbleFig.s.x))} y={STAGE_GROUND - bubbleFig.height - 40} text={bubble.text} kind={bubble.kind} t={frame - at(bubbleM)} /> : null}
      </g>
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
