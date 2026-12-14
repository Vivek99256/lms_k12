// Registers every built-in pack. Each pack lives in packs/<id>/ with `index.ts` (the pack with its React renderers) and `meta.ts` (metadata only,
// importable by plain Node for the catalogue). Adding a pack = add a folder and one line here (or call registerPack from your own module).
import {registerPack} from './registry.ts';
import legacy from './packs/legacy/index.ts';
import maths from './packs/maths/index.ts';
import board from './packs/board/index.ts';
import diagrams from './packs/diagrams/index.ts';
import three from './packs/three/index.ts';

let done = false;
export function registerBuiltins() {
  if (done) return;
  done = true;
  for (const p of [legacy, maths, board, diagrams, three]) registerPack(p);
}
