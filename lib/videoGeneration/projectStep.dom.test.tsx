import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { createElement, type ComponentType } from 'react';
import type { VideoProjectStepProps } from '@/components/videoGeneration/VideoProjectStep';

/**
 * The real Video Generation project screen (VideoProjectStep) mounted in jsdom with `fetch` stubbed: voice shown, revised-narration markers, the
 * approved state with the Generate video button (enabled/disabled by engine readiness), progress, a failed voice stage with retry from that stage,
 * "Edit narration" (reopen) and state restoration when the screen is mounted again (a page refresh). Skips where jsdom is not installed.
 */

let hasJsdom = true;
try { createRequire(`${process.cwd()}/package.json`).resolve('jsdom'); } catch { hasJsdom = false; }
const domTest = (name: string, fn: () => Promise<void>) => test(name, { skip: hasJsdom ? false : 'jsdom is not installed' }, fn);

const scene = (id: string, title: string, narration: string, extra: Record<string, unknown> = {}) => ({
  id, title, narration, key_points: ['A', 'B'], layout: 'process_flow', seconds: 30, sentences: narration.split('. '),
  concept_ids: [1], outcome_codes: ['C1'], source_refs: [{ quote: 'A textbook sentence.' }],
  visual: { template: 'process_flow', description: 'Steps appear one by one', animation_sequence: [{ at_sentence: 1, action: 'first step' }], params: { steps: ['a', 'b'] } },
  on_screen_text: ['A', 'B'], voice_direction: { pace: 'steady', tone: 'warm', emphasis: ['science'], pauses: [] }, ...extra,
});

const base = {
  id: 1, chapterId: 8592, versionNumber: 1, title: 'Exploration', durationSeconds: null, sceneCount: 2, progressPercent: null, progressStage: null, errorMessage: null,
  failedStage: null, contentMasterId: null, createdAt: '2026-12-02T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z', publishedAt: null,
  config: { videoType: 'full_chapter', language: 'en-IN', durationMode: 'auto', visualStyle: 'animated_visual_explanation', voice: 'en-IN-female', narrationTone: 'dynamic', subtitlesEnabled: true, realLifeExamplesEnabled: true },
  plan: { title: 'Exploration', concepts: { '1': 'Models' }, scenes: [scene('s1', 'Hook', 'Have you ever wondered how it works? Or how a star forms? Let us find out.'), scene('s2', 'Models', 'A model is a simple picture of something real. It keeps only what matters.')] },
  media: { video: null, subtitles: null, srt: null, poster: null },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let state: any;
const calls: Array<{ url: string; method: string }> = [];
let env: {
  act: typeof import('react').act;
  createRoot: typeof import('react-dom/client').createRoot;
  VideoProjectStep: ComponentType<VideoProjectStepProps>;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let dom: any;

before(async () => {
  if (!hasJsdom) return;
  const { JSDOM } = (await import('jsdom' as string)) as { JSDOM: new (html: string, o: object) => unknown };
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:3000/course-master/1/chapters', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node', 'Event', 'MouseEvent', 'localStorage', 'sessionStorage', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame']) {
    Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true, writable: true });
  }
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  dom.window.confirm = () => true;
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('userData', JSON.stringify({ token: 't', sub_institute_id: '1', syear: '2025' }));

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true, writable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method });
      const json = (data: unknown) => new Response(JSON.stringify({ status_code: 1, data }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (method === 'POST' && url.endsWith('/reopen-plan')) {
        state = { ...state, status: 'plan_ready', failedStage: null, errorMessage: null };
        return json(state);
      }
      if (method === 'POST' && url.endsWith('/render')) {
        state = { ...state, status: 'render_queued', progressPercent: 1, progressStage: 'Queued', failedStage: null, errorMessage: null };
        return json(state);
      }
      return json(state); // GET projects/1
    },
  });

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { VideoProjectStep } = await import('@/components/videoGeneration/VideoProjectStep');
  env = { act: React.act, createRoot, VideoProjectStep };
});

after(() => dom?.window.close());

const settle = () => env.act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const click = (el: Element) => env.act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
const text = () => (dom.window.document.body.textContent ?? '').replace(/\s+/g, ' ');
const button = (label: string) => [...dom.window.document.querySelectorAll('button')].find((b) => (b as HTMLElement).textContent?.includes(label)) as HTMLButtonElement | undefined;

async function mount(over: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
  state = { ...base, ...over };
  calls.length = 0;
  dom.window.document.body.innerHTML = '<div id="root"></div>';
  const root = env.createRoot(dom.window.document.getElementById('root'));
  await env.act(async () => {
    root.render(createElement(env.VideoProjectStep, { projectId: 1, renderAvailable: true, canCreate: true, onBack() {}, onChanged() {}, ...props }));
  });
  await settle();
  return root;
}

domTest('shows the chosen voice, and the revised-narration banner and marker after an edit', async () => {
  const revised = { ...base.plan, revision: { scenes: { s1: { from: 'old text', at: 'now' } }, at: 'now' }, scenes: [scene('s1', 'Hook', 'Have you ever wondered how it works? Or how a star forms? Let us find out.', { narration_revised: true }), base.plan.scenes[1]] };
  const root = await mount({ status: 'plan_ready', plan: revised });
  assert.match(text(), /Voice: Indian Female Teacher/);
  assert.match(text(), /Narration revised in 1 scene\(s\)/);
  assert.match(text(), /Revised narration/);
  assert.ok(button('Approve plan'), 'the teacher can approve the revised plan');
  root.unmount();

  const male = await mount({ status: 'plan_ready', config: { ...base.config, voice: 'en-IN-male' } });
  assert.match(text(), /Voice: Indian Male Teacher/);
  assert.doesNotMatch(text(), /Narration revised/);
  male.unmount();
});

domTest('an approved plan offers Generate video when the engines are ready and explains why not when they are not', async () => {
  let root = await mount({ status: 'plan_approved' }, { renderAvailable: true });
  assert.equal(button('Generate video')?.disabled, false);
  assert.ok(button('Edit narration'));
  root.unmount();

  root = await mount({ status: 'plan_approved' }, { renderAvailable: false });
  assert.equal(button('Generate video')?.disabled, true);
  assert.match(text(), /video engine is not ready on this server/);
  root.unmount();
});

domTest('Generate video starts the render and the screen shows progress', async () => {
  const root = await mount({ status: 'plan_approved' });
  await click(button('Generate video')!);
  await settle();
  assert.ok(calls.some((c) => c.method === 'POST' && c.url.endsWith('/projects/1/render')));
  assert.match(text(), /Generating the video/);
  assert.match(text(), /Queued/);
  root.unmount();
});

domTest('a failed voice stage says so and Try again restarts from the voice (cached scenes are kept)', async () => {
  const root = await mount({ status: 'failed', failedStage: 'voice', errorMessage: 'The local voice engine failed: model file missing' });
  assert.match(text(), /The voice-over could not be generated/);
  assert.match(text(), /model file missing/);
  assert.match(text(), /scenes already voiced are kept/);
  await click(button('Try again')!);
  await settle();
  assert.ok(calls.some((c) => c.method === 'POST' && c.url.endsWith('/projects/1/render')), 'a voice retry goes through the render endpoint, which resumes at the voice');
  root.unmount();

  const render = await mount({ status: 'failed', failedStage: 'render', errorMessage: 'The video engine could not render the video' });
  assert.match(text(), /The video could not be generated/);
  assert.match(text(), /the voice-over is kept/);
  render.unmount();
});

domTest('Edit narration takes an approved project back to review', async () => {
  const root = await mount({ status: 'plan_approved' });
  await click(button('Edit narration')!);
  await settle();
  assert.ok(calls.some((c) => c.method === 'POST' && c.url.endsWith('/projects/1/reopen-plan')));
  assert.ok(button('Approve plan'), 'back in review, the plan can be approved again');
  root.unmount();
});

domTest('state is restored from the server when the screen is mounted again (page refresh)', async () => {
  const first = await mount({ status: 'rendering', progressPercent: 42, progressStage: 'Rendering animations (42%)' });
  assert.match(text(), /42%/);
  first.unmount();
  // A refresh mounts the same screen again: everything shown comes from the stored project, not from memory.
  const again = env.createRoot(dom.window.document.getElementById('root'));
  await env.act(async () => { again.render(createElement(env.VideoProjectStep, { projectId: 1, renderAvailable: true, canCreate: true, onBack() {}, onChanged() {} })); });
  await settle();
  assert.match(text(), /Rendering animations \(42%\)/);
  assert.match(text(), /Generating the video/);
  again.unmount();
});
