// The concept introduction (scene 1 of a chapter video): reads the chapter's own words, picks the picture family that can teach the concept, and
// draws that picture as the main element of the scene. No chapter, project or subject is named here; see concept.ts for how a family is chosen.
import React, {useMemo} from 'react';
import {C, FONT_SANS} from '../lib/theme';
import {fitSize, list, str, useScene} from '../components/scene';
import {SH, SW, type HeroProps} from './common';
import {deriveIntroConcept, phaseStarts, toneName, type IntroFamily, type IntroInput} from './concept';
import {CircularHero, FallingHero, ProjectileHero, VehicleHero} from './heroes-motion';
import {CellHero, TissueHero} from './heroes-life';
import {ConceptMapHero, MixtureHero} from './heroes-matter';

const STAGE = {x: 96, y: 172, w: SW, h: 640};
const HEROES: Record<Exclude<IntroFamily, 'concept_map'>, React.FC<HeroProps>> = {
  vehicle: VehicleHero, projectile: ProjectileHero, falling: FallingHero, circular: CircularHero, tissue: TissueHero, cell: CellHero, mixture: MixtureHero,
};

export const ConceptIntroScene: React.FC = () => {
  const {scene, frame, fps, dur, params, meta, appear, beat} = useScene();
  const question = str(params.question) || scene.title;
  const hook = str(params.hook);
  const input: IntroInput = useMemo(() => ({
    subject: meta?.subject, standard: meta?.standard, chapter: meta?.chapter, title: scene.title, question, hook, texts: scene.onScreenText ?? [],
    beats: scene.beats.map((b) => b.action), sentences: scene.sentences.map((s) => s.text), concepts: [...(scene.concepts ?? []), ...(meta?.concepts ?? [])], objectives: meta?.objectives,
  }), [scene, meta, question, hook]);
  const concept = useMemo(() => deriveIntroConcept(input), [input]);
  const st = useMemo(() => phaseStarts(scene.beats.map((b) => b.frame), scene.sentences.map((s) => s.startFrame), dur), [scene, dur]);
  const tone = toneName(meta?.subject);
  const main = C[tone], soft = C[`${tone}Soft` as 'tealSoft'];
  const heroProps: HeroProps = {frame, fps, dur, st};
  const qp = appear(beat(0) + 4, Math.round(fps * 0.6)), hp = appear(beat(1));
  const nodes = list(scene.onScreenText).length > 0 ? list(scene.onScreenText) : scene.beats.map((b) => b.action);
  return (
    <div style={{position: 'absolute', left: STAGE.x, top: STAGE.y, width: STAGE.w, height: STAGE.h, borderRadius: 28, overflow: 'hidden', border: `3px solid ${C.ink}22`, background: C.white}}>
      <svg width={SW} height={SH} viewBox={`0 0 ${SW} ${SH}`} style={{position: 'absolute', left: 0, top: 0}}>
        {concept.family === 'concept_map'
          ? <ConceptMapHero {...heroProps} title={meta?.chapter || scene.title} nodes={nodes} main={main} soft={soft} />
          : React.createElement(HEROES[concept.family], heroProps)}
      </svg>
      <div style={{position: 'absolute', left: 0, top: SH, width: SW, height: STAGE.h - SH, background: C.white, borderTop: `3px solid ${C.ink}22`, boxSizing: 'border-box', padding: '12px 44px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4}}>
        <div style={{fontFamily: FONT_SANS, fontWeight: 800, fontSize: fitSize(question, 40, 28, 70), color: C.ink, lineHeight: 1.15, opacity: qp, transform: `translateY(${(1 - qp) * 14}px)`}}>{question}</div>
        {hook ? <div style={{fontFamily: FONT_SANS, fontWeight: 600, fontSize: fitSize(hook, 26, 20, 100), color: C.inkSoft, lineHeight: 1.2, opacity: hp}}>{hook}</div> : null}
      </div>
    </div>
  );
};
