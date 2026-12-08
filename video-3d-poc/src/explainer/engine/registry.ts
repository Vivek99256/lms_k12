// Asset registry: every reusable visual (character, model, environment, prop, image, 3D model) registers itself here, per subject library.
// The core engine only ever talks to this registry, so chapter content lives in libraries, never in the engine.
import type {AssetDef} from './types';

export class AssetRegistry {
  private defs = new Map<string, AssetDef>();
  register(...defs: AssetDef[]) {
    for (const d of defs) {
      if (this.defs.has(d.id)) throw new Error(`Asset ${d.id} registered twice`);
      this.defs.set(d.id, d);
    }
    return this;
  }
  get(id: string) { return this.defs.get(id); }
  list() { return [...this.defs.values()]; }
  bySubject(subject: string) { return this.list().filter((d) => d.subject === subject); }
  /** Concept lookup for planners: assets whose concept words match any of the given words (case-insensitive, substring both ways). */
  find(words: string[]) {
    const w = words.map((x) => x.toLowerCase());
    return this.list().filter((d) => d.concepts.some((c) => w.some((x) => c.toLowerCase().includes(x) || x.includes(c.toLowerCase()))));
  }
}
