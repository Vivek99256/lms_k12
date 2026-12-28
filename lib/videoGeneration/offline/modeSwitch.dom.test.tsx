import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { createElement, useState, type ComponentType, type ReactNode } from 'react';

/**
 * The real offline mode switch and source data screen mounted in jsdom with `fetch` stubbed: with the mode off the AI screen is alone; with it on
 * the source data view opens beside it, the AI screen keeps its state, and a server error is shown in the server's words. Skips without jsdom.
 */

let hasJsdom = true;
try { createRequire(`${process.cwd()}/package.json`).resolve('jsdom'); } catch { hasJsdom = false; }
const domTest = (name: string, fn: () => Promise<void>) => test(name, { skip: hasJsdom ? false : 'jsdom is not installed' }, fn);

const payload = {
  schema_version: '1.0', generated_at: '2026-12-25T00:00:00Z',
  chapter: { id: 10, name: 'Life processes', description: null, standard: { id: 5, name: '10' }, subject: { id: 7, name: 'Science' } },
  section_catalogue: [{ key: 'knowledge', label: 'Knowledge' }, { key: 'dok', label: 'DOK' }],
  topics: [{ id: 1, name: 'Nutrition', description: null, parent_id: null }],
  concepts: [{
    id: 201, name: 'Photosynthesis', definition: 'Plants prepare food.', description: null, topic_id: 1, review_status: 'flagged', source: { table: 'lms_concept', id: 201 },
    intelligence: { matched: true, sections: { knowledge: { items: [{ knowledge: 'Light is needed' }], source: { id: 1, llm_model: 'hand-authored' } } } }, linked_outcomes: [],
  }],
  unmatched_intelligence: [], curriculum: { goals: [], competencies: [], learning_outcomes: [], framework_links: [] },
  textbook: { status: 'present', reason: 'Chapter text is stored.', page_reference: 'per_block', page_range: null, truncated: false, passages: [{ page: 1, kind: 'paragraph', text: 'Leaves are green.' }], pdf: { recorded: false, url: null, file_name: null, note: 'No PDF is recorded for this chapter.' } },
  lesson_plans: { periods: [], chapter_plans: [] },
  images: { library: [], teacher_uploads: [], generated_slides: { count: 0, note: '', references: [] }, textbook_figures: [] },
  section_coverage: [], availability: [{ key: 'concepts', label: 'Concepts', status: 'available', count: 1, total: null, detail: null }],
  gaps: [{ code: 'no_learning_outcomes', severity: 'warning', message: 'No learning outcomes are stored for this chapter.', items: [] }],
};

const planPayload = (confirmed: number[]) => ({
  chapter_id: 10, title: 'Life processes', language: 'en', stored_language: 'en',
  readiness: { class: 'PARTIAL', missing: [{ rule: 'confirmed', message: 'No concept may be flagged for review.' }] },
  duration: { min_seconds: 600, max_seconds: 960, estimated_seconds: 120, status: 'short' },
  scenes: [{
    id: 's01', kind: 'definition', priority: 'must', title: 'Photosynthesis', on_screen_text: ['Photosynthesis'], visual: { template: 'definition_card' }, estimated_seconds: 9,
    narration_parts: [{ text: 'Plants prepare food.', origin: 'copied', refs: [{ table: 'lms_concept', id: 201, field: 'definition' }] }],
  }],
  parts: [], omitted: [{ what: 'concept', reason: 'needs_review', message: 'The concept is marked for review.', concept: 'Stomata', count: 1 }],
  warnings: confirmed.length ? [] : [{ code: 'concepts_need_review', message: '1 concepts are marked for review and were left out.', needs_acknowledgement: true, concepts: [{ id: 202, name: 'Stomata' }] }],
  confirmed_concept_ids: confirmed,
});

interface SwitchProps { chapterId: string; canCreate: boolean; children: ReactNode }

let offlineEnabled: boolean | 'missing' = true;
let sourceFails: boolean | 'unreachable' = false;
const calls: string[] = [];
let env: {
  act: typeof import('react').act;
  createRoot: typeof import('react-dom/client').createRoot;
  Switch: ComponentType<SwitchProps>;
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
    value: async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      const json = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (url.endsWith('/offline/status')) {
        return offlineEnabled === 'missing' ? json(404, {}) : json(200, { status_code: 1, data: { enabled: offlineEnabled, can: { viewSource: true, viewPlans: true } } });
      }
      if (url.includes('/plan?')) {
        const included = new URL(url, 'http://localhost').searchParams.getAll('confirm[]');
        return json(200, { status_code: 1, data: planPayload(included.map(Number)) });
      }
      if (sourceFails === 'unreachable') throw new TypeError('Failed to fetch');
      return sourceFails ? json(404, { status_code: 0, message: 'Chapter not found.' }) : json(200, { status_code: 1, data: payload });
    },
  });

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { OfflineModeSwitch } = await import('@/components/videoGeneration/offline/offline-mode-switch');
  env = { act: React.act, createRoot, Switch: OfflineModeSwitch };
});

after(() => dom?.window.close());

const settle = () => env.act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const click = (el: Element) => env.act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
const text = () => (dom.window.document.body.textContent ?? '').replace(/\s+/g, ' ');
const control = (label: string) => [...dom.window.document.querySelectorAll('button')].find((b) => (b as HTMLElement).textContent?.includes(label)) as HTMLButtonElement | undefined;

/** Stands in for the AI screen: a counter shows whether it kept its state. */
function AiScreen() {
  const [count, setCount] = useState(0);
  return createElement('button', { type: 'button', onClick: () => setCount(count + 1) }, `AI screen ${count}`);
}

async function mount() {
  calls.length = 0;
  dom.window.document.body.innerHTML = '<div id="root"></div>';
  const root = env.createRoot(dom.window.document.getElementById('root'));
  await env.act(async () => {
    // The children are passed as createElement's third argument, so the props object is cast to the component's full shape.
    root.render(createElement(env.Switch, { chapterId: '10', canCreate: true } as SwitchProps, createElement(AiScreen)));
  });
  await settle();
  return root;
}

domTest('with offline mode off, or not deployed, only the AI screen is shown and no source data is asked for', async () => {
  for (const state of [false, 'missing'] as const) {
    offlineEnabled = state;
    const root = await mount();
    assert.match(text(), /^AI screen 0$/);
    assert.deepEqual(calls.map((url) => url.split('/offline/')[1]), ['status']);
    root.unmount();
  }
});

domTest('with offline mode on, the source data opens beside the AI screen, which keeps its state', async () => {
  offlineEnabled = true;
  sourceFails = false;
  const root = await mount();
  await click(control('AI screen')!);
  await click(control('Source data (offline)')!);
  await settle();
  assert.match(text(), /No AI is used/);
  assert.match(text(), /No learning outcomes are stored for this chapter\./);
  assert.ok(control('Download JSON'));
  assert.equal((control('AI screen 1') as HTMLButtonElement).closest('[hidden]') !== null, true, 'the AI screen is hidden, not removed');

  await click(control('Concepts (1)')!);
  await settle();
  assert.match(text(), /Plants prepare food\./);
  assert.match(text(), /Marked for review/);
  assert.match(text(), /Not stored: DOK\./);

  await click(control('AI video')!);
  assert.ok(control('AI screen 1'));
  assert.equal((control('AI screen 1') as HTMLButtonElement).closest('[hidden]'), null);
  root.unmount();
});

domTest('a server that cannot be reached is reported in plain words, not the browser’s', async () => {
  offlineEnabled = true;
  sourceFails = 'unreachable';
  const root = await mount();
  await click(control('Source data (offline)')!);
  await settle();
  assert.equal(dom.window.document.querySelector('[role="alert"]')?.textContent, "Couldn't reach the server. Check your connection and try again.");
  assert.equal(control('Refresh')?.disabled, false);
  root.unmount();
});

domTest('a refused source request shows the server’s message', async () => {
  offlineEnabled = true;
  sourceFails = true;
  const root = await mount();
  await click(control('Source data (offline)')!);
  await settle();
  assert.equal(dom.window.document.querySelector('[role="alert"]')?.textContent, 'Chapter not found.');
  assert.equal(control('Download JSON')?.disabled, true);
  root.unmount();
});

domTest('the plan preview shows each sentence with its source, and includes a held-back concept when asked', async () => {
  offlineEnabled = true;
  const root = await mount();
  await click(control('Plan preview (offline)')!);
  await settle();
  assert.match(text(), /Partial: a draft with gaps/);
  assert.match(text(), /Plants prepare food\.lms_concept #201 definition/);
  assert.match(text(), /Concept: Stomata/);
  assert.ok(calls.some((url) => url.includes('/chapters/10/plan?language=auto&length=standard')));

  await click(control('Include all 1 held back')!);
  await settle();
  assert.ok(calls.at(-1)!.includes('confirm%5B%5D=202'));
  assert.ok(control('Leave them out again') === undefined, 'with no warning left there is no warning panel');
  root.unmount();
});
