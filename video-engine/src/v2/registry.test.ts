import assert from 'node:assert/strict';
import test from 'node:test';
import {catalogue, describeComponent, getMeta, listMetas, packMetas, queryComponents} from './registry.ts';
import {registerTestPack} from './runtime/test-fixtures.ts';
import {PACK_METAS} from './meta-index.ts';

registerTestPack();

test('built-in packs are visible from metadata alone, and a registered pack is added', () => {
  assert.ok(packMetas().some((p) => p.id === 'test'));
  for (const m of PACK_METAS) assert.ok(packMetas().some((p) => p.id === m.id), `pack ${m.id}`);
  assert.ok(getMeta('test.box'));
  assert.equal(getMeta('nope.nothing'), undefined);
});

test('queryComponents ranks by intent overlap, then explains itself', () => {
  const r = queryComponents({intents: ['compare', 'partition']});
  const mine = r.filter((m) => m.id.startsWith('test.'));
  assert.equal(mine[0].id, 'test.box');
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].score >= r[i].score, 'sorted by score');
  assert.ok(mine[0].reasons.some((x) => x.includes('compare')) && mine[0].reasons.some((x) => x.includes('covers every requested intent')));
  assert.ok(mine[0].score > 0);
  assert.ok(r.every((m) => m.intents.some((i) => ['compare', 'partition'].includes(i))), 'no unrelated components');
});

test('mode, script and cost are hard limits; `any` script always qualifies', () => {
  assert.deepEqual(queryComponents({mode: '3d', intent: 'represent'}).map((m) => m.id).filter((id) => id.startsWith('test.')), ['test.globe']);
  const guj = queryComponents({script: 'gujarati'}).map((m) => m.id);
  assert.ok(guj.includes('test.label') && guj.includes('test.box'), 'a script-specific and a script-independent component');
  const latinOnly = listMetas().filter((c) => !c.scripts.includes('gujarati') && !c.scripts.includes('any')).map((c) => c.id);
  for (const id of latinOnly) assert.ok(!guj.includes(id), `${id} cannot set Gujarati`);
  assert.ok(!queryComponents({maxCost: 1}).some((m) => m.cost > 1));
  assert.ok(queryComponents({maxCost: 1, intent: 'define'}).every((m) => m.id !== 'test.label'), 'cost 2 excluded');
  assert.ok(queryComponents({maxCost: 2, intent: 'define'}).some((m) => m.id === 'test.label'));
});

test('free text matches title, summary and intent words', () => {
  const r = queryComponents({text: 'compare the parts of a whole'}).filter((m) => m.id.startsWith('test.'));
  assert.equal(r[0].id, 'test.box');
  assert.ok(r[0].reasons.some((x) => x.startsWith('summary mentions')));
  const t = queryComponents({text: 'rotating three dimensional model'}).filter((m) => m.id.startsWith('test.'));
  assert.equal(t[0].id, 'test.globe');
  assert.deepEqual(queryComponents({text: 'zzzqqq'}), []);
});

test('results are deterministic, limited on request, cheapest first without a query', () => {
  assert.deepEqual(queryComponents({intent: 'compare'}), queryComponents({intent: 'compare'}));
  assert.equal(queryComponents({limit: 1}).length, 1);
  const all = queryComponents({});
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].score >= all[i].score, 'no query: cost decides the order');
});

test('describeComponent gives metadata and a JSON schema; unknown ids give null', () => {
  const d = describeComponent('test.box')!;
  assert.equal(d.id, 'test.box');
  assert.equal(d.pack, 'test');
  assert.equal((d.params as any).type, 'object');
  assert.deepEqual((d.params as any).required, ['title']);
  assert.equal(d.hasVerify, true);
  assert.equal(d.naturalMs, 2000);
  assert.equal(d.examples[0].name, 'basic');
  assert.equal(describeComponent('nope'), null);
});

test('the catalogue is plain JSON: no functions, round-trips exactly', () => {
  const c = catalogue();
  const json = JSON.stringify(c);
  assert.deepEqual(JSON.parse(json), c);
  assert.equal(c.packs.find((p) => p.id === 'test')!.components.length, 3);
  assert.ok(c.intents.includes('compare'));
  const noFunctions = (v: unknown): boolean => typeof v === 'function' ? false : Array.isArray(v) ? v.every(noFunctions) : v && typeof v === 'object' ? Object.values(v).every(noFunctions) : true;
  assert.ok(noFunctions(c), 'no function values anywhere');
});
