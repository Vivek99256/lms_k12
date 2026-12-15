// legacy.scene: embeds one of the existing catalogue templates (by template id + the same params the plan gives it) as a panel of a v2 scene, so a
// composite scene can combine an established visual with new components. Metadata only (no React).
import type {ComponentMeta} from '../../../types.ts';
import {p} from '../../../params.ts';

/** The catalogue templates a scene can embed. A test keeps this list equal to `src/templates/registry.ts` (minus `scene_v2`) and to the renderer's table. */
export const LEGACY_TEMPLATE_IDS = [
  'concept_intro', 'process_flow', 'cycle', 'comparison', 'labeled_diagram', 'whiteboard_sort', 'model_simplification', 'cause_effect', 'experiment_demo',
  'real_life_example', 'timeline', 'equation_walkthrough', 'graph_trend', 'misconception_fix', 'knowledge_check', 'recap', 'animated_illustration', 'math_model',
] as const;

export type LegacySceneParams = {
  template: string;
  params: Record<string, unknown>;
  onScreenText?: string[];
  /** `auto` follows the template's own look (some are drawn on the dark stage). */
  look?: 'auto' | 'light' | 'dark';
  /** `safe` crops to the template's art area (default); `full` shows the whole 1920x1080 stage. */
  crop?: 'safe' | 'full';
};

export const meta: ComponentMeta<LegacySceneParams> = {
  id: 'legacy.scene',
  version: 1,
  title: 'Catalogue template',
  summary: 'Embeds an existing catalogue template (flow, comparison, cycle, labelled diagram, graph, quiz and more) with its usual parameters, scaled into a panel so it can sit beside new components.',
  intents: ['define', 'represent', 'sequence', 'compare', 'classify', 'relate', 'practice', 'transform'],
  modes: ['2d'],
  scripts: ['latin'],
  cost: 2,
  params: p.obj({
    template: p.str({oneOf: [...LEGACY_TEMPLATE_IDS], description: 'Catalogue template id'}),
    params: p.obj({}, {allowExtra: true, description: 'The parameters that template takes in a plan'}),
    onScreenText: p.optional(p.arr(p.str())),
    look: p.optional(p.str({oneOf: ['auto', 'light', 'dark']})),
    crop: p.optional(p.str({oneOf: ['safe', 'full']})),
  }),
  examples: [
    {name: 'sort', params: {template: 'whiteboard_sort', params: {question: 'Which details help us find the way?', keep: ['Roads', 'Rivers', 'Landmarks'], ignore: ['Colour of roofs', 'Number of windows']}}, ms: 9000},
    {name: 'check', params: {template: 'knowledge_check', params: {question: 'Which source of energy do plants use to make food?', options: ['Sunlight', 'Moonlight', 'Wind', 'Soil'], answer_index: 0}}, ms: 9000},
  ],
  naturalMs: () => 6000,
};
