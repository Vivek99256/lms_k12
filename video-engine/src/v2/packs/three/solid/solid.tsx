import React from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import {useSurface} from '../../../theme.tsx';
import {cameraFor, type CameraSpec} from '../lib/camera.ts';
import {Chip, fontFor, pick} from '../lib/dom.tsx';
import {textBox} from '../lib/labels.ts';
import {FOV, ThreeStage} from '../lib/stage.tsx';
import {countProgress, planSolid, sectionAt, solidPoints, type SolidParams} from './solid-plan.ts';
import {CurvedBody, EdgeBars, PlaneQuad, PolyBody, SectionFill, VertexDots, makeClip} from './solid-parts.tsx';
import {footprint, heightOf, isPoly} from './solids.ts';

// Words for the counters. Hindi and Gujarati wording is pending native review.
const WORDS = {
  faces: {en: 'Faces', hi: 'फलक', gu: 'ફલક'},
  edges: {en: 'Edges', hi: 'किनारे', gu: 'ધાર'},
  vertices: {en: 'Vertices', hi: 'शीर्ष', gu: 'શિરોબિંદુ'},
};
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

export const Solid: React.FC<PanelRenderProps<SolidParams>> = ({params, time, width, height, lang}) => {
  const s = useSurface();
  const plan = React.useMemo(() => planSolid(params), [params]);
  const d = plan.defaults, c = plan.c, kind = params.shape;
  const lin = {easing: 'linear' as const};
  const enter = time.progress(undefined, d.enter.ms, {fallbackMs: d.enter.at, easing: 'out'});
  const pF = plan.hasCounts && c.faces > 0 ? time.progress(params.counts?.faces as never, d.faces.ms, {fallbackMs: d.faces.at, ...lin}) : 0;
  const pE = plan.hasCounts && c.edges > 0 ? time.progress(params.counts?.edges as never, d.edges.ms, {fallbackMs: d.edges.at, ...lin}) : 0;
  const pV = plan.hasCounts && c.vertices > 0 ? time.progress(params.counts?.vertices as never, d.vertices.ms, {fallbackMs: d.vertices.at, ...lin}) : 0;
  const pS = plan.hasSection ? time.progress(params.section?.at as never, d.section.ms, {fallbackMs: d.section.at, ...lin}) : 0;
  const pN = plan.hasNet ? time.progress(params.net?.at as never, d.net.ms, {fallbackMs: d.net.at, easing: 'inOut'}) : 0;
  const pB = plan.hasNet && params.net?.foldAt !== undefined ? time.progress(params.net.foldAt as never, d.fold.ms, {fallbackMs: d.fold.at, easing: 'inOut'}) : 0;
  const u = pN * (1 - pB);

  // counting highlights
  const f = countProgress(c.faces, pF), e = countProgress(c.edges, pE), v = countProgress(c.vertices, pV);
  const nFaces = c.faces;
  const secP = Math.min(1, Math.max(0, pS)), sweep = smooth(secP / 0.8), lift = smooth((secP - 0.8) / 0.2);
  const secAlpha = plan.hasSection && pS > 0 && pS < 1 ? smooth(secP / 0.06) * (1 - lift) : 0;
  const sec = plan.hasSection ? sectionAt(params, 0) : null;
  const secNow = plan.hasSection && secAlpha > 0 ? sectionAt({...params, section: {...params.section, from: params.section?.from ?? 0.92, to: params.section?.to ?? 0.22}}, sweep) : null;
  const clipN = secNow && secAlpha > 0.01 ? secNow.normal : null;
  const lifted = secNow ? secNow.offset + lift * 1.2 * Math.max(1, heightOf(kind, params.dims)) : 0;
  const clip = makeClip(clipN, lifted);
  const ghostClip = makeClip(clipN, lifted, false);
  void sec;

  const tint: number[] = Array.from({length: nFaces}, (_, i) => {
    const counted = !plan.hasCounts ? 0 : i < f.done ? 1 : i === f.done ? f.pop : 0;
    const base = params.faceColors ? 1 : counted;
    return Math.max(base * (1 - secAlpha), plan.hasNet ? pN : 0);
  });

  // camera: when the solid unfolds the camera rises to look down on the net (unless the planner chose a camera)
  const cam = params.camera;
  const spec: CameraSpec = cam ? {preset: (cam.preset as CameraSpec['preset']) ?? 'iso', to: cam.to as CameraSpec['to'], sweepDeg: cam.sweepDeg} : plan.hasNet ? {preset: 'iso', to: 'top', sweepDeg: 0} : {preset: 'iso'};
  const camProgress = time.progress(undefined, plan.total, lin);
  const blend = spec.to ? time.progress((cam?.at ?? params.net?.at) as never, cam?.ms ?? d.net.ms, {easing: 'inOut', fallbackMs: cam?.at || !plan.hasNet ? plan.total * 0.6 : d.net.at}) : 0;

  // counters (bottom row), reserving room for them
  const fs = fontFor(height, 0.056);
  const words = {faces: params.labels?.faces ?? pick(WORDS.faces, lang), edges: params.labels?.edges ?? pick(WORDS.edges, lang), vertices: params.labels?.vertices ?? pick(WORDS.vertices, lang)};
  const chips = plan.hasCounts ? ([
    c.faces > 0 ? {key: 'f', text: `${words.faces} ${f.done}`, on: pF > 0, accent: 0, show: pF} : null,
    c.edges > 0 ? {key: 'e', text: `${words.edges} ${e.done}`, on: pE > 0, accent: 4, show: pE} : null,
    c.vertices > 0 ? {key: 'v', text: `${words.vertices} ${v.done}`, on: pV > 0, accent: 3, show: pV} : null,
  ].filter(Boolean) as {key: string; text: string; on: boolean; accent: number; show: number}[]) : [];
  const chipW = chips.map((ch) => textBox(`${words.faces} 00`, fs, 0.6).w + 6);
  const total = chipW.reduce((a, b) => a + b + 14, 0);
  const lines = chips.length ? Math.max(1, Math.ceil(total / Math.max(100, width - 32))) : 0;
  const rowH = lines ? lines * Math.round(fs * 1.9) + 6 : 0;
  const labelH = params.section?.label && secAlpha > 0 ? Math.round(fs * 1.9) : 0;
  const pose = cameraFor(spec, camProgress, blend, solidPoints(params, u), FOV, width, height, {left: 40, right: 40, top: 36 + (params.section?.label ? Math.round(fs * 1.9) : 0), bottom: 36 + rowH});
  void labelH;

  const fp = footprint(kind, params.dims), hgt = heightOf(kind, params.dims);
  const radius = Math.max(fp.x, fp.z, hgt / 2, 1.5) * 1.5;
  const drop = (1 - enter) * 1.2;
  const barR = 0.022 * Math.max(1, radius / 2.2), dotR = 0.055 * Math.max(1, radius / 2.2);

  const overlay = (
    <>
      {chips.length ? (
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 10, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10}}>
          {chips.map((ch) => (
            <div key={ch.key} style={{position: 'relative', height: Math.round(fs * 1.7), width: chipW[0], opacity: 0.35 + 0.65 * (ch.on ? 1 : 0)}}>
              <Chip x={chipW[0] / 2} y={Math.round(fs * 0.85)} w={chipW[0]} h={Math.round(fs * 1.7)} size={fs} text={ch.text} mono={false} fg={ch.on ? s.ink : s.inkSoft} border={ch.on ? s.accents[ch.accent].solid : s.line} bg={s.bg} weight={700} />
            </div>
          ))}
        </div>
      ) : null}
      {params.section?.label && secAlpha > 0.01 ? <Chip x={width / 2} y={16 + Math.round(fs * 0.85)} size={fs} text={params.section.label} opacity={secAlpha} border={s.accents[0].solid} weight={700} /> : null}
    </>
  );

  return (
    <ThreeStage width={width} height={height} pose={pose} radius={radius} overlay={overlay}>
      <group position={[0, drop, 0]}>
        {isPoly(kind)
          ? <PolyBody kind={kind} dims={params.dims} s={s} u={u} tint={tint} opacity={enter} clip={clip} ghostClip={ghostClip} />
          : <CurvedBody kind={kind} dims={params.dims} s={s} u={u} tint={tint} opacity={enter} clip={clip} ghostClip={ghostClip} litEdges={e.done + (e.pop > 0.2 ? 1 : 0)} litVertices={v.done + (v.pop > 0.2 ? 1 : 0)} edgeColor={s.accents[4].solid} vertexColor={s.accents[3].solid} dot={dotR} />}
        {isPoly(kind) && u <= 0 && plan.hasCounts ? <EdgeBars kind={kind} dims={params.dims} lit={e.done} pop={e.pop} color={s.accents[4].solid} radius={barR} /> : null}
        {isPoly(kind) && u <= 0 && plan.hasCounts ? <VertexDots kind={kind} dims={params.dims} lit={v.done} pop={v.pop} color={s.accents[3].solid} radius={dotR} /> : null}
        {secNow ? (
          <>
            <SectionFill polygon={secNow.polygon} radius={secNow.radius} at={[0, secNow.offset, 0]} color={s.accents[0].solid} ink={s.ink} opacity={secAlpha} />
            {secNow.plane === 'vertical' && !isPoly(kind) ? null : <PlaneQuad normal={secNow.normal} offset={lifted} size={Math.max(fp.x, fp.z) * 1.9} color={s.accents[0].soft} opacity={0.22 * secAlpha} />}
          </>
        ) : null}
      </group>
    </ThreeStage>
  );
};
