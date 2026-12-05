import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import { createElement } from 'react';

import { applyOrchestrationEvent, emptyOrchestration, type OrchestrationEvent, type OrchestrationView } from '@/lib/intelligence/orchestration';

/** The real component in jsdom, fed by the real reducer. `fetch` is stubbed: no network, no backend. */
let hasJsdom = true;
try { createRequire(`${process.cwd()}/package.json`).resolve('jsdom'); } catch { hasJsdom = false; }
const domTest = (name: string, fn: () => Promise<void>) => test(name, { skip: hasJsdom ? false : 'jsdom is not installed' }, fn);

let env: { createRoot: typeof import('react-dom/client').createRoot; act: (fn: () => unknown) => Promise<void>; Component: typeof import('./OrchestrationProgress').default };
let dom: { window: Window & typeof globalThis };
const calls: Array<{ url: string; init: RequestInit }> = [];
let fetchReply: (url: string) => unknown = () => ({});

before(async () => {
  if (!hasJsdom) return;
  const { JSDOM } = (await import('jsdom' as string)) as { JSDOM: new (html: string, options: object) => typeof dom };
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window as unknown as Record<string, unknown>;
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node', 'Event', 'MouseEvent', 'localStorage', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame']) {
    Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : w[key], configurable: true, writable: true });
  }
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, 'fetch', {
    value: async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });

      return new Response(JSON.stringify({ success: true, data: fetchReply(String(url)) }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
    configurable: true, writable: true,
  });
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const Component = (await import('./OrchestrationProgress')).default;
  env = { createRoot, act: React.act as never, Component };
});

after(() => dom?.window.close());

const fold = (events: OrchestrationEvent[]): OrchestrationView => events.reduce((v, e) => applyOrchestrationEvent(v, e, 1000), emptyOrchestration());

async function mount(view: OrchestrationView, live = false) {
  const host = dom.window.document.createElement('div') as HTMLElement;
  dom.window.document.body.appendChild(host);
  const root = env.createRoot(host);

  await env.act(async () => {
    root.render(createElement(env.Component, { view, live, context: { token: 'tok', baseUrl: 'http://api.test', instituteId: '259' } }));
  });

  return { host, root };
}

const PARTIAL: OrchestrationEvent[] = [
  { event: 'orchestration.goal.planned', run_reference: 'R1', intent: 'fees and attendance', tasks: [{ task_id: 't1', agent_key: 'fees', depends_on: [] }, { task_id: 't2', agent_key: 'attendance', depends_on: ['t1'] }] },
  { event: 'orchestration.wave.started', wave: 1, task_ids: ['t1'], parallel: false },
  { event: 'orchestration.task.started', task_id: 't1', agent_key: 'fees', wave: 1 },
  { event: 'orchestration.task.attempt_failed', task_id: 't1', attempt: 1, status: 'failed', error: 'db down' },
  { event: 'orchestration.task.completed', task_id: 't1', agent_key: 'fees', status: 'completed', summary: '3 defaulters' },
  { event: 'orchestration.wave.completed', wave: 1, task_ids: ['t1'] },
  { event: 'orchestration.handoff', from_task_id: 't1', to_task_id: 't2', summary: '3 defaulters' },
  { event: 'orchestration.task.failed', task_id: 't2', agent_key: 'attendance', status: 'failed', error: 'boom' },
  { event: 'orchestration.completed', run_reference: 'R1', status: 'partial', summary: 's', duration_ms: 900 },
];

domTest('draws the agents, retries, handoff and failure the backend reported', async () => {
  const { host } = await mount(fold(PARTIAL));
  const text = host.textContent ?? '';

  assert.match(text, /Partly finished/);
  assert.match(text, /1\/2 done/);
  assert.match(text, /fees/);
  assert.match(text, /3 defaulters/);
  assert.match(text, /Attempt 1 failed: db down/);
  assert.match(text, /boom/);
  assert.match(text, /after t1/);
  assert.equal(host.querySelectorAll('[data-status="failed"]').length, 1);
  assert.equal(host.querySelectorAll('[data-status="completed"]').length, 1);
});

domTest('a live run is open and offers no resume while it is still running', async () => {
  const { host } = await mount(fold(PARTIAL.slice(0, 3)), true);

  assert.match(host.textContent ?? '', /Running/);
  assert.equal(host.querySelectorAll('[data-status="running"]').length, 1);
  assert.ok(!/Resume/.test(host.textContent ?? ''));
});

domTest('Resume calls the real endpoint with the caller token and shows the settled run', async () => {
  calls.length = 0;
  fetchReply = (url) => url.endsWith('/resume')
    ? { run: { run_reference: 'R1', status: 'completed', duration_ms: 50, tasks: [
        { task_id: 't1', agent_key: 'fees', status: 'completed', attempts: 1, summary: 'ok' },
        { task_id: 't2', agent_key: 'attendance', status: 'completed', attempts: 2, summary: 'recovered' },
      ] } }
    : { run: {}, usage: { calls: 3, input_tokens: 10, output_tokens: 5, estimated_cost_usd: null } };

  const { host } = await mount(fold(PARTIAL));
  const button = Array.from(host.querySelectorAll('button')).find((b) => /Resume/.test(b.textContent ?? ''))!;

  assert.ok(button, 'a partial run offers resume');
  await env.act(async () => { button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await env.act(async () => { await new Promise((r) => setTimeout(r, 20)); });

  const resume = calls.find((c) => c.url.endsWith('/api/ai/orchestration/runs/R1/resume'));

  assert.ok(resume, 'the resume endpoint was called');
  assert.equal(resume!.init.method, 'POST');
  assert.equal((resume!.init.headers as Record<string, string>).Authorization, 'Bearer tok');
  assert.equal((resume!.init.headers as Record<string, string>)['X-MCP-Institute-Id'], '259');
  assert.match(host.textContent ?? '', /Completed/);
  assert.match(host.textContent ?? '', /recovered/);
  assert.ok(!/Resume — rerun/.test(host.textContent ?? ''), 'no resume once it completed');
});

domTest('a failed resume shows the backend refusal instead of pretending it worked', async () => {
  (globalThis as unknown as { fetch: unknown }).fetch = async () =>
    new Response(JSON.stringify({ success: false, message: 'No resumable run with that reference in your scope.' }), { status: 404, headers: { 'content-type': 'application/json' } });

  const { host } = await mount(fold(PARTIAL));
  const button = Array.from(host.querySelectorAll('button')).find((b) => /Resume/.test(b.textContent ?? ''))!;

  await env.act(async () => { button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await env.act(async () => { await new Promise((r) => setTimeout(r, 20)); });

  assert.match(host.querySelector('[role="alert"]')?.textContent ?? '', /No resumable run/);
  assert.match(host.textContent ?? '', /Partly finished/);
});

domTest('a run waiting on a person shows the question and can be continued', async () => {
  const view = fold([
    ...PARTIAL.slice(0, 2),
    { event: 'orchestration.goal.finished', run_reference: 'R1', goal_status: 'awaiting_input', answer: 'x', question: 'Which class should I check?' },
  ]);
  const { host } = await mount(view);

  assert.match(host.textContent ?? '', /Waiting for you/);
  assert.match(host.textContent ?? '', /Which class should I check\?/);
  assert.ok(Array.from(host.querySelectorAll('button')).some((b) => /Resume/.test(b.textContent ?? '')));
});
