import type {PackMeta} from '../../types.ts';
import {meta as scene} from './scene/scene.meta.ts';

const meta: PackMeta = {
  id: 'legacy',
  title: 'Legacy templates',
  summary: 'Wraps the existing catalogue templates so an older scene can sit inside a v2 scene unchanged.',
  guidance: 'Use legacy.scene when an established catalogue visual (process flow, cycle, comparison, labelled diagram, graph trend, quiz, recap and the other catalogue templates) already says what the narration needs, especially next to a new component in a split or stack layout. Give it the same template id and parameters the plan would give that template. It sets Latin text only, so for Gujarati or Hindi use a v2 component that supports the script. Prefer a native v2 component when one fits the concept: the embedded template is scaled down to the panel and keeps its own look.',
  components: [scene],
};
export default meta;
