import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { createElement, type ComponentType } from 'react';
import { abilities, OFFLINE_ABILITIES, type OfflineCan } from './api';

/**
 * The real scene builder mounted in jsdom with `fetch` stubbed: open a draft, edit and save it, see a refused save in the server's words,
 * and offer each action only to someone who may do it. Skips without jsdom.
 */

let hasJsdom = true;
try { createRequire(`${process.cwd()}/package.json`).resolve('jsdom'); } catch { hasJsdom = false; }
const domTest = (name: string, fn: () => Promise<void>) => test(name, { skip: hasJsdom ? false : 'jsdom is not installed' }, fn);

const summary = (change: object = {}) => ({
  id: 3, chapter_id: 10, title: 'Leaves', origin: 'blank', language: 'en', status: 'draft', revision: 1, version: 1, approved_version: null, scene_count: 1,
  duration_seconds: 4, created_by: { id: 5, name: 'Asha Tester' }, updated_by: null, created_at: '2026-12-26 10:00:00', updated_at: '2026-12-26 10:00:00', archived: false, ...change,
});

const scene = {
  id: 't1', title: 'Stomata', description: '', narration: 'Tiny openings on a leaf.', subtitle: '', teacher_notes: '', source_note: '', kind: 'explanation', enabled: true,
  duration_seconds: null, visual: { template: 'key_points', params: { heading: 'Stomata', points: ['Openings'] } }, concept_ids: [], asset: null, narration_parts: [], origin: 'teacher',
};

const issue = (change: object) => ({
  key: 'k'.repeat(32), code: 'coverage.concept_missing', severity: 'warning', category: 'coverage', scene_id: null, scene_number: null, field: null,
  concept: { id: 201, name: 'Photosynthesis' }, message: 'No enabled scene explains this concept.', detail: null, recommendation: 'Write a scene for it.',
  source: null, evidence: null, acknowledgeable: true, human_review: false, acknowledgement: null, ...change,
});

const validation = (issues: ReturnType<typeof issue>[]) => ({
  id: 9, version: 1, at: '2026-12-26 10:05:00', validator_version: '1.0.0+abc', status: issues.some((i) => i.severity === 'error') ? 'failed' : 'passed', stale: null,
  counts: { error: issues.filter((i) => i.severity === 'error').length, warning: issues.filter((i) => i.severity === 'warning').length, info: 0, passed: 30 },
  truncated: false, issues, fixed: [],
  coverage: [{ key: 'concepts', label: 'Concepts', note: null, items: [{ id: 201, name: 'Photosynthesis', status: 'missing', scene_ids: [], stored_definition: null }] }],
  summary: { scenes: { total: 1, enabled: 1 }, estimated_seconds: 4, concepts: { total: 1, explained: 0 }, source_data: { class: 'PARTIAL', missing: [] } },
});

let acknowledged = false;
let extraIssues: ReturnType<typeof issue>[] = [];
let contributed = false;

const detail = (change: object = {}, scenes = [scene]) => ({
  draft: summary(change), scenes, confirmed_concept_ids: [], reviews: [], you_contributed: contributed, self_approval_allowed: false,
  duration: { estimated_seconds: 4, scene_count: scenes.length, enabled_count: scenes.length },
  validation: validation([issue({ acknowledgement: acknowledged ? { reason: 'Covered next lesson.', user_id: 6, at: '2026-12-26 10:06:00' } : null }), ...extraIssues]),
});

const options = {
  animations: [{ key: 'key_points', label: 'Key points', group: 'Text', support: 'template', preview: 'layout', params: { heading: 'string', points: 'list' } }],
  kinds: ['explanation'], concepts: [{ id: 201, name: 'Photosynthesis' }], pictures: [], words_per_second: { en: 2.8 },
};

let status = 'draft';
let refuseSave = false;
const posts: { url: string; body: Record<string, unknown> }[] = [];
let env: {
  act: typeof import('react').act;
  createRoot: typeof import('react-dom/client').createRoot;
  Builder: ComponentType<{ chapterId: string; can: OfflineCan; installed: boolean }>;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let dom: any;

before(async () => {
  if (!hasJsdom) return;
  const { JSDOM } = (await import('jsdom' as string)) as { JSDOM: new (html: string, o: object) => unknown };
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:3000/course-master/1/chapters', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'localStorage', 'sessionStorage', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true, writable: true });
  }
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('userData', JSON.stringify({ token: 't', sub_institute_id: '1', syear: '2025' }));

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true, writable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const json = (code: number, body: object) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json' } });
      const ok = (data: unknown) => json(200, { status_code: 1, data });
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        posts.push({ url, body });
        if (url.endsWith('/acknowledge')) acknowledged = true;
        if (refuseSave) return json(409, { status_code: 0, message: 'Someone else changed this draft. Reload it to see their changes before saving yours.' });
        return ok(detail({ revision: 2, version: 2, title: String(body.title ?? 'Leaves'), status }, (body.scenes as typeof scene[] | undefined) ?? [scene]));
      }
      if (url.endsWith('/builder')) return ok(options);
      if (url.endsWith('/chapters/10/drafts')) return ok([summary({ status })]);
      return ok(detail({ status }));
    },
  });

  const react = await import('react');
  const client = await import('react-dom/client');
  const { SceneBuilder } = await import('../../../components/videoGeneration/offline/studio/scene-builder');
  env = { act: react.act, createRoot: client.createRoot, Builder: SceneBuilder };
});

after(() => dom?.window.close());

const settle = () => env.act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const button = (host: Element, name: string) => [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === name || item.getAttribute('aria-label') === name);
const click = async (host: Element, name: string) => {
  const found = button(host, name);
  assert.ok(found, `no button "${name}"`);
  await env.act(async () => found.click());
  await settle();
};
const type = async (field: HTMLInputElement, value: string) => {
  await env.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

async function open(can: OfflineCan) {
  const host = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(host);
  const root = env.createRoot(host);
  await env.act(async () => root.render(createElement(env.Builder, { chapterId: '10', can, installed: true })));
  await settle();
  await click(host, 'Open Leaves');
  return { host, unmount: () => env.act(async () => { root.unmount(); host.remove(); }) };
}

const everything = Object.fromEntries(OFFLINE_ABILITIES.map((name) => [name, true])) as OfflineCan;
const all: OfflineCan = { ...everything, configure: false };

domTest('an edit is marked unsaved and saved against the revision it started from', async () => {
  status = 'draft';
  const { host, unmount } = await open(all);
  assert.match(host.textContent ?? '', /Saved · version 1/);
  assert.equal(button(host, 'Save draft')?.disabled, true);

  await type(host.querySelector('#scene-title') as HTMLInputElement, 'Pores');
  assert.match(host.textContent ?? '', /Unsaved changes/);
  assert.equal(button(host, 'Send for review')?.disabled, true);

  await click(host, 'Duplicate scene');
  await click(host, 'Save draft');
  const saved = posts.at(-1)!;
  assert.match(saved.url, /\/drafts\/3$/);
  assert.equal(saved.body.revision, 1);
  assert.deepEqual((saved.body.scenes as { title: string; copied_from?: string }[]).map((item) => [item.title, item.copied_from]), [['Pores', undefined], ['Pores', 't1']]);
  assert.match(host.textContent ?? '', /Saved · version 2/);
  await unmount();
});

domTest('a refused save keeps the edit and shows the server sentence', async () => {
  status = 'draft';
  refuseSave = true;
  const { host, unmount } = await open(all);
  await type(host.querySelector('#scene-title') as HTMLInputElement, 'Pores');
  await click(host, 'Save draft');
  assert.match(host.querySelector('[role=alert]')?.textContent ?? '', /Someone else changed this draft/);
  assert.equal((host.querySelector('#scene-title') as HTMLInputElement).value, 'Pores');
  refuseSave = false;
  await unmount();
});

domTest('approving needs the permission and a reason for every warning', async () => {
  status = 'in_review';
  acknowledged = false;
  const editor = await open({ ...all, approve: false, requestChanges: false });
  assert.equal(button(editor.host, 'Approve draft'), undefined);
  assert.equal(button(editor.host, 'Acknowledge warning'), undefined);
  assert.match(editor.host.textContent ?? '', /Waiting for someone with the approval permission/);
  await editor.unmount();

  const reviewer = await open(all);
  assert.equal(button(reviewer.host, 'Approve draft')?.disabled, true);
  assert.equal(button(reviewer.host, 'Acknowledge warning')?.disabled, true);
  await type(reviewer.host.querySelector(`#reason-${'k'.repeat(32)}`) as HTMLInputElement, 'Covered next lesson.');
  await click(reviewer.host, 'Acknowledge warning');
  assert.deepEqual([posts.at(-1)!.url.endsWith('/drafts/3/acknowledge'), posts.at(-1)!.body.reason, posts.at(-1)!.body.revision], [true, 'Covered next lesson.', 2 - 1]);
  await click(reviewer.host, 'Approve draft');
  assert.equal(posts.at(-1)!.url.endsWith('/drafts/3/approve'), true);
  await reviewer.unmount();
  acknowledged = false;
});

domTest('the author of a draft is not offered approval, and an error cannot be acknowledged', async () => {
  status = 'in_review';
  contributed = true;
  extraIssues = [issue({ key: 'e'.repeat(32), code: 'structure.missing_narration', severity: 'error', category: 'structure', scene_id: 't1', scene_number: 1, field: 'narration', concept: null, acknowledgeable: false })];
  const { host, unmount } = await open(all);
  assert.equal(button(host, 'Approve draft'), undefined);
  assert.equal(button(host, 'Acknowledge warning'), undefined);
  assert.match(host.textContent ?? '', /another reviewer has to approve it/);
  await click(host, 'Show scene 1');
  assert.equal(dom.window.document.activeElement?.id, 'scene-narration');
  contributed = false;
  extraIssues = [];
  await unmount();
});

domTest('a viewer can read and change nothing', async () => {
  status = 'draft';
  const { host, unmount } = await open({ ...abilities(undefined), viewSource: true, viewPlans: true });
  assert.equal((host.querySelector('#scene-title') as HTMLInputElement).disabled, true);
  assert.equal(button(host, 'Save draft')?.disabled, true);
  for (const name of ['Run validation', 'Send for review', 'Archive draft', 'Duplicate draft', 'Allow self-approval']) assert.equal(button(host, name), undefined, name);
  await unmount();
});
