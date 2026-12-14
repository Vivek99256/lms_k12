// The planner-facing catalogue: every pack with its guidance and every component described (metadata, JSON Schema of the parameters, examples).
// Built from metadata only (meta-index.ts), so plain Node can generate it. `catalogue.generated.json` is the committed copy a backend planner reads;
// regenerate it with `node scripts/v2-catalogue.mjs` whenever a component's metadata changes (catalogue.test.ts fails when it is out of date).
import {catalogue} from './registry.ts';
import type {Catalogue} from './registry.ts';
import {PACK_METAS} from './meta-index.ts';

export type {Catalogue};
export const buildCatalogue = (): Catalogue => catalogue(PACK_METAS);
/** Stable text form of the catalogue (the content of catalogue.generated.json). */
export const serialiseCatalogue = (c: Catalogue = buildCatalogue()): string => JSON.stringify(c, null, 1) + '\n';
