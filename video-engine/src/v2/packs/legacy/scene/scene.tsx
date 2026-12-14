// legacy.scene renderer. The older templates draw on a fixed 1920x1080 stage and read their timing from `useScene()`; this wrapper gives them exactly that
// (a synthetic scene whose sentences and beats come from the v2 timeline, shifted to the panel's own start) and scales the stage into the panel.
import React from 'react';
import {Sequence} from 'remotion';
import type {PanelRenderProps} from '../../../types.ts';
import type {SceneManifest} from '../../../../schema.ts';
import {SceneProvider, useScene} from '../../../../components/scene.tsx';
import {SURFACES} from '../../../theme.tsx';
import {useOptionalSceneRuntime} from '../../../runtime/scene-context.tsx';
import {ConceptIntro, EquationWalkthrough, ExperimentDemo, LabeledDiagram, RealLifeExample, AnimatedIllustration} from '../../../../templates/explain.tsx';
import {CauseEffect, Cycle, ProcessFlow, Timeline} from '../../../../templates/flow.tsx';
import {Comparison, MisconceptionFix, ModelSimplification, WhiteboardSort} from '../../../../templates/compare.tsx';
import {GraphTrend, KnowledgeCheck, Recap} from '../../../../templates/check.tsx';
import {MathModel} from '../../../../templates/math-model.tsx';
import type {LegacySceneParams} from './scene.meta.ts';

/** The same table as `src/templates/registry.ts` without `scene_v2` (importing the registry here would make a cycle). A test keeps them equal. */
export const LEGACY_TEMPLATE_COMPONENTS: Record<string, React.FC> = {
  concept_intro: ConceptIntro, process_flow: ProcessFlow, cycle: Cycle, comparison: Comparison, labeled_diagram: LabeledDiagram,
  whiteboard_sort: WhiteboardSort, model_simplification: ModelSimplification, cause_effect: CauseEffect, experiment_demo: ExperimentDemo,
  real_life_example: RealLifeExample, timeline: Timeline, equation_walkthrough: EquationWalkthrough, graph_trend: GraphTrend,
  misconception_fix: MisconceptionFix, knowledge_check: KnowledgeCheck, recap: Recap, animated_illustration: AnimatedIllustration, math_model: MathModel,
};

const STAGE = {w: 1920, h: 1080};
const CROPS = {safe: {x: 48, y: 120, w: 1824, h: 800}, full: {x: 0, y: 0, w: 1920, h: 1080}} as const;

/** Flat backdrop behind the template, following its own light/dark choice (read from the legacy scene context). */
const Backdrop: React.FC<{look: LegacySceneParams['look']; children: React.ReactNode}> = ({look, children}) => {
  const {isDark} = useScene();
  const dark = look === 'dark' || (look !== 'light' && isDark);
  // The legacy "dark" templates use light ink; the paper tone matches the legacy light stage.
  return <div style={{position: 'absolute', inset: 0, background: dark ? SURFACES.dark.bg : SURFACES.paper.bg}}>{children}</div>;
};

export const LegacyScene: React.FC<PanelRenderProps<LegacySceneParams>> = ({params, time, width, height}) => {
  // Outside a v2 scene (the component preview) there is no narration: the template spreads its items over a default length.
  const timeline = useOptionalSceneRuntime()?.timeline ?? {fps: time.fps, durationInFrames: Math.round(time.fps * 9), sentences: [], cues: {}, beats: [], panelEnds: {}};
  const Template = LEGACY_TEMPLATE_COMPONENTS[params.template];
  if (!Template) throw new Error(`unknown catalogue template "${params.template}"`);
  const enter = time.sceneFrame - time.frame;
  const synthetic: SceneManifest = {
    id: 'legacy-panel', title: '', template: params.template, params: params.params ?? {}, onScreenText: params.onScreenText ?? [],
    beats: timeline.beats.map((f) => ({frame: f - enter, action: ''})),
    sentences: timeline.sentences.map((x) => ({text: x.text ?? '', startFrame: x.startFrame - enter, endFrame: x.endFrame - enter})),
    durationInFrames: Math.max(1, timeline.durationInFrames - enter), audio: null, concepts: [],
  };
  const crop = CROPS[params.crop === 'full' ? 'full' : 'safe'];
  const k = Math.min(width / crop.w, height / crop.h);
  const boxW = Math.round(crop.w * k), boxH = Math.round(crop.h * k);
  return (
    <div style={{position: 'absolute', left: Math.round((width - boxW) / 2), top: Math.round((height - boxH) / 2), width: boxW, height: boxH, overflow: 'hidden'}}>
      <div style={{position: 'absolute', left: -crop.x * k, top: -crop.y * k, width: STAGE.w, height: STAGE.h, transformOrigin: '0 0', transform: `scale(${k})`}}>
        <Sequence from={enter} layout="none">
          <SceneProvider scene={synthetic} fps={time.fps}>
            <Backdrop look={params.look}><Template /></Backdrop>
          </SceneProvider>
        </Sequence>
      </div>
    </div>
  );
};
