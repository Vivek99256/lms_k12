// Template registry: the plan's visual `template` name -> component. A new chapter reuses these by naming them in its approved plan; there is
// nothing chapter-specific in any of them. config/video_visuals.php (Laravel) lists the same names, and a test keeps the two in step.
import type React from 'react';
import {CauseEffect, Cycle, ProcessFlow, Timeline} from './flow';
import {Comparison, MisconceptionFix, ModelSimplification, WhiteboardSort} from './compare';
import {AnimatedIllustration, ConceptIntro, EquationWalkthrough, ExperimentDemo, LabeledDiagram, RealLifeExample} from './explain';
import {GraphTrend, KnowledgeCheck, Recap} from './check';
import {SceneV2Template} from '../v2/runtime/SceneV2.tsx';
import {MathModel} from './math-model';

export const TEMPLATES: Record<string, React.FC> = {
  concept_intro: ConceptIntro,
  process_flow: ProcessFlow,
  cycle: Cycle,
  comparison: Comparison,
  labeled_diagram: LabeledDiagram,
  whiteboard_sort: WhiteboardSort,
  model_simplification: ModelSimplification,
  cause_effect: CauseEffect,
  experiment_demo: ExperimentDemo,
  real_life_example: RealLifeExample,
  timeline: Timeline,
  equation_walkthrough: EquationWalkthrough,
  graph_trend: GraphTrend,
  misconception_fix: MisconceptionFix,
  knowledge_check: KnowledgeCheck,
  recap: Recap,
  animated_illustration: AnimatedIllustration,
  // Universal visual engine (v2): composed from registry components; scripts/render.mjs only accepts it when params.version === 2.
  scene_v2: SceneV2Template,
  math_model: MathModel,
};
