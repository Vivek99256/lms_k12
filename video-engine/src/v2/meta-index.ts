// Metadata of every built-in pack, without any React or Remotion import: used by the catalogue generator and by tests under plain Node.
import type {PackMeta} from './types.ts';
import legacy from './packs/legacy/meta.ts';
import maths from './packs/maths/meta.ts';
import board from './packs/board/meta.ts';
import diagrams from './packs/diagrams/meta.ts';
import three from './packs/three/meta.ts';

export const PACK_METAS: PackMeta[] = [legacy, maths, board, diagrams, three];
