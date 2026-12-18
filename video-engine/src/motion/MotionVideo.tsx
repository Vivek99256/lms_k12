// Composition for the isolated cartoon style (own Remotion entry, so the chapter video and its styles are untouched): each scene is drawn as the cartoon
// demonstration its own words call for (journey, braking car, trip, graph, free fall, circle, equation; see derive.ts) over the scene's real narration audio, with burned-in captions.
// Fails loudly for a scene no demonstration fits, instead of drawing something wrong.
import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {CartoonRun} from './CartoonRun.tsx';
import {stagesFrom} from './line.ts';
import {deriveMotionPlan} from './derive.ts';
import {StoryScene} from './StoryScene.tsx';
import {GuideScene} from './GuideScene.tsx';
import {phaseStarts} from '../intro/concept.ts';
import {BrakingScene, TripScene} from './VehicleScene.tsx';
import {QuizScene} from './QuizScene.tsx';
import {RecapScene} from './RecapScene.tsx';
import {FallScene} from './FallScene.tsx';
import {CircleScene} from './CircleScene.tsx';
import {EquationScene} from './EquationScene.tsx';
import {LabeledScene} from './LabeledScene.tsx';
import {ComparisonScene} from './ComparisonScene.tsx';
import {NumberLineScene} from './NumberLineScene.tsx';
import {ModelScene} from './ModelScene.tsx';
import {CauseEffectScene} from './CauseEffectScene.tsx';
import {SortScene} from './SortScene.tsx';
import {BuildGraphScene, PositionGraphScene, VelocityGraphScene} from './GraphScene.tsx';

export type MotionScene = {id: string; title: string; template?: string; durationInFrames: number; audio: string | null; params: Record<string, unknown>; onScreenText?: string[]; sentences?: {startFrame: number}[]; beats: {frame: number; action: string}[]; amp: number[]};
export type MotionManifest = {fps: number; width: number; height: number; visualStyle: 'cartoon_motion_experimental'; captions: boolean; transitions?: boolean; cues: {startFrame: number; endFrame: number; text: string}[]; scenes: MotionScene[]};

const Captions: React.FC<{cues: MotionManifest['cues']}> = ({cues}) => {
  const frame = useCurrentFrame();
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  const a = Math.min(prog(frame, cue.startFrame, 4), 1 - prog(frame, cue.endFrame - 4, 4));
  return (
    <div style={{position: 'absolute', left: 140, right: 140, top: 899, display: 'flex', justifyContent: 'center', opacity: a}}>
      <div style={{maxWidth: 1580, padding: '12px 34px', borderRadius: 18, background: 'rgba(16, 20, 51, 0.92)', border: '2px solid rgba(255,255,255,0.18)', boxShadow: '0 10px 26px rgba(0,0,0,0.3)', color: '#FFFFFF', fontFamily: 'Inter, "Segoe UI", Arial, sans-serif', fontWeight: 600, fontSize: 36, lineHeight: 1.28, textAlign: 'center'}}>
        {cue.text}
      </div>
    </div>
  );
};

const OVERLAP = 16; // frames the next scene fades in over the end of this one: no empty moment between scenes (picture only; the narration does not move)
const SceneView: React.FC<{scene: MotionScene; fps: number; slideIn?: boolean; overlapOut?: boolean}> = ({scene, fps, slideIn = false, overlapOut = false}) => {
  const frame = useCurrentFrame();
  const beatFrames = scene.beats.map((b) => b.frame), dur = scene.durationInFrames;
  const plan = deriveMotionPlan({template: scene.template ?? '', title: scene.title, params: scene.params, beats: scene.beats.map((b) => b.action), texts: scene.onScreenText ?? []}, {guideFallback: scene.params.guideFallback === true});
  if (!plan) throw new Error(`Scene ${scene.id} (${scene.template ?? 'no template'}) has no cartoon demonstration, so the cartoon style cannot draw it.`);
  const sentenceFrames = (scene.sentences ?? []).map((s) => s.startFrame);
  const nPhases = plan.kind === 'numberline' || plan.kind === 'model' || plan.kind === 'cause' ? 6 : 5; // these families show six beats
  const st = phaseStarts(beatFrames, sentenceFrames, dur, nPhases);
  const common = {st, amp: scene.amp, fps, dur, title: scene.title};
  const out = overlapOut ? 1 - ease.inOutCubic(prog(frame, dur, OVERLAP)) : 1 - prog(frame, dur - 12, 12);
  const inn = ease.outCubic(prog(frame, 0, OVERLAP));
  const outShift = overlapOut ? -40 * ease.inOutCubic(prog(frame, dur, OVERLAP)) : 0;
  const stepStarts = plan.kind === 'recap' ? phaseStarts(beatFrames, sentenceFrames, dur, plan.points.length) : [];
  return (
    <AbsoluteFill style={{opacity: out * (slideIn ? inn : 1), transform: slideIn || overlapOut ? `translateX(${(slideIn ? (1 - inn) * 60 : 0) + outShift}px)` : undefined}}>
      {plan.kind === 'journey' ? <CartoonRun motion={plan.motion} stages={stagesFrom(beatFrames, dur)} amp={scene.amp} fps={fps} title={scene.title} />
        : plan.kind === 'braking' ? <BrakingScene {...common} />
        : plan.kind === 'quiz' ? <QuizScene {...common} question={plan.question} options={plan.options} answerIndex={plan.answerIndex} mini={plan.mini} />
        : plan.kind === 'recap' ? <RecapScene {...common} points={plan.points} pointStarts={stepStarts} minis={plan.minis} />
        : plan.kind === 'falling' ? <FallScene {...common} g={plan.g} items={plan.items} />
        : plan.kind === 'circle' ? <CircleScene {...common} radius={plan.radius} unit={plan.unit} />
        : plan.kind === 'equation' ? <EquationScene {...common} rows={plan.rows} terms={plan.terms} demo={plan.demo} />
        : plan.kind === 'labeled' ? <LabeledScene {...common} subject={plan.subject} parts={plan.parts} direction={plan.direction} distance={plan.distance} unit={plan.unit} />
        : plan.kind === 'comparison' ? <ComparisonScene {...common} left={plan.left} right={plan.right} />
        : plan.kind === 'numberline' ? <NumberLineScene {...common} items={plan.items} clock={plan.clock} marker={plan.marker} />
        : plan.kind === 'model' ? <ModelScene {...common} real={plan.real} removed={plan.removed} kept={plan.kept} overlay={plan.overlay} jet={plan.jet} formula={plan.formula} unit={plan.unit} note={plan.note} />
        : plan.kind === 'cause' ? <CauseEffectScene {...common} cause={plan.cause} effects={plan.effects} overlay={plan.overlay} graphNote={plan.graphNote} />
        : plan.kind === 'story' ? <StoryScene {...common} sf={sentenceFrames} story={plan.story} />
        : plan.kind === 'guide' ? <GuideScene {...common} layout={plan.layout} cards={plan.cards} starts={phaseStarts(beatFrames, sentenceFrames, dur, plan.cards.length)} headings={plan.headings} formula={plan.formula} numbered={plan.numbered} />
        : plan.kind === 'sort' ? <SortScene {...common} question={plan.question} keep={plan.keep} ignore={plan.ignore} equation={plan.equation} proportion={plan.proportion} stopLabel={plan.stopLabel} />
        : plan.kind === 'trip' ? <TripScene {...common} vehicle={plan.vehicle} distance={plan.distance} unit={plan.unit} hours={plan.hours} timeText={plan.timeText} />
        : plan.graph.mode === 'velocity' ? <VelocityGraphScene {...common} graph={plan.graph} stepStarts={[]} beats={scene.beats.map((b) => b.action)} />
        : plan.graph.mode === 'position' ? <PositionGraphScene {...common} graph={plan.graph} stepStarts={[]} beats={scene.beats.map((b) => b.action)} />
        : <BuildGraphScene {...common} graph={plan.graph} stepStarts={phaseStarts(beatFrames, sentenceFrames, dur, plan.graph.steps.length)} beats={scene.beats.map((b) => b.action)} />}
    </AbsoluteFill>
  );
};

export const MotionVideo: React.FC<{manifest: MotionManifest}> = ({manifest}) => {
  let start = 0;
  return (
    <AbsoluteFill style={{background: '#BFE3FF'}}>
      {manifest.scenes.map((scene, idx) => {
        const from = start, tail = manifest.transitions === true && idx < manifest.scenes.length - 1 ? OVERLAP : 0;
        start += scene.durationInFrames;
        return (
          <Sequence key={scene.id} from={from} durationInFrames={scene.durationInFrames + tail} name={scene.id}>
            <SceneView scene={scene} fps={manifest.fps} slideIn={manifest.transitions === true && idx > 0} overlapOut={tail > 0} />
            {scene.audio ? <Audio src={staticFile(scene.audio)} /> : null}
          </Sequence>
        );
      })}
      {manifest.captions ? <Captions cues={manifest.cues} /> : null}
    </AbsoluteFill>
  );
};
