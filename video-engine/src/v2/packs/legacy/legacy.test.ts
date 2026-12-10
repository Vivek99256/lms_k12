import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {LEGACY_TEMPLATE_IDS, meta} from './scene/scene.meta.ts';
import {validateParams} from '../../params.ts';

const read = (rel: string) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
// the same pattern scripts/render.mjs uses to learn the supported templates
const registryIds = [...read('../../../templates/registry.ts').matchAll(/^\s{2}([a-z][a-z0-9_]*):\s/gm)].map((m) => m[1]).filter((id) => id !== 'scene_v2').sort();

test('legacy.scene offers exactly the catalogue templates of src/templates/registry.ts', () => {
  assert.deepEqual([...LEGACY_TEMPLATE_IDS].sort(), registryIds);
});

test('the renderer table in scene.tsx lists the same templates', () => {
  const src = read('./scene/scene.tsx');
  const block = src.slice(src.indexOf('LEGACY_TEMPLATE_COMPONENTS'), src.indexOf('const STAGE'));
  const ids = [...block.matchAll(/\b([a-z][a-z0-9_]*):\s[A-Z]/g)].map((m) => m[1]).sort();
  assert.deepEqual(ids, registryIds);
});

test('the legacy.scene examples satisfy their own schema', () => {
  assert.ok(meta.examples.length >= 1);
  for (const e of meta.examples) assert.deepEqual(validateParams(meta.params, e.params), [], e.name);
  assert.ok(validateParams(meta.params, {template: 'not_a_template', params: {}}).length > 0);
  assert.deepEqual(validateParams(meta.params, {template: 'recap', params: {anything: [1, 2]}}), []);
});
