import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {buildCatalogue, serialiseCatalogue} from './catalogue.ts';
import {PACK_METAS} from './meta-index.ts';

test('catalogue.generated.json matches the components\' metadata (run: node scripts/v2-catalogue.mjs)', () => {
  const file = fs.readFileSync(new URL('./catalogue.generated.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(file, serialiseCatalogue(), 'out of date: run node scripts/v2-catalogue.mjs and commit the result');
});

test('the catalogue lists every built-in pack and component exactly once, as plain JSON', () => {
  const c = buildCatalogue();
  assert.deepEqual(c.packs.map((p) => p.id), PACK_METAS.map((p) => p.id));
  const ids = c.packs.flatMap((p) => p.components.map((x) => x.id));
  assert.equal(new Set(ids).size, ids.length, 'unique component ids');
  for (const p of c.packs) for (const comp of p.components) {
    assert.ok(comp.id.startsWith(p.id + '.'));
    assert.ok(comp.examples.length >= 1, `${comp.id} has an example`);
    assert.equal(typeof comp.summary, 'string');
  }
  assert.deepEqual(JSON.parse(JSON.stringify(c)), c);
});

test('legacy.scene is catalogued and carries the template list', () => {
  const c = buildCatalogue();
  const l = c.packs.find((p) => p.id === 'legacy')!.components.find((x) => x.id === 'legacy.scene')!;
  assert.ok(l);
  assert.ok((l.params as any).properties.template.enum.includes('process_flow'));
});
