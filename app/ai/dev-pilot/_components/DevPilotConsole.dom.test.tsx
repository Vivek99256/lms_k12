import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import { createElement } from 'react';

/** The real console in jsdom against a stubbed backend: start -> approval wait -> approve -> resume -> finished. */
let hasJsdom = true;
try { createRequire(`${process.cwd()}/package.json`).resolve('jsdom'); } catch { hasJsdom = false; }
const domTest = (name: string, fn: () => Promise<void>) => test(name, { skip: hasJsdom ? false : 'jsdom is not installed' }, fn);

let dom: { window: Window & typeof globalThis };
let env: { createRoot: typeof import('react-dom/client').createRoot; act: (fn: () => unknown) => Promise<void>; Console: () => React.JSX.Element };
const calls: Array<{ method: string; url: string; body: Record<string, unknown> | null }> = [];

const ID = 'commit-0123456789abcdef';
const WAIT = `Awaiting human approval [${ID}] (commit): Commit 1 file to dev-pilot/ws`;
const task = (task_id: string, agent_key: string, status: string, error: string | null = null) => ({ task_id, agent_key, status, error, attempts: 1, depends_on: [], result: null });
const TASKS = [task('analyse', 'dev_requirement_analysis', 'completed'), task('github', 'dev_github_integration', 'failed', WAIT)];
const RUN_PAUSED = { run_reference: 'RUN1', status: 'partial', tasks: TASKS, waves: [], handoffs: [] };
const RUN_DONE = { run_reference: 'RUN1', status: 'completed', tasks: [TASKS[0], task('github', 'dev_github_integration', 'completed')], waves: [], handoffs: [] };
const pending = { id: ID, kind: 'commit', summary: 'Commit 1 file to dev-pilot/ws', details: { files: ['src/Calculator.php'] }, status: 'pending', requested_at: null, decided_by: null, decided_at: null, note: null };

let approvalStatus = 'pending';
let runNow: unknown = RUN_PAUSED;

function reply(method: string, url: string, body: Record<string, unknown> | null): unknown {
  if (method === 'POST' && url.endsWith('/dev-pilot/start')) return { workspace: 'ws-12345678', run: RUN_PAUSED, approvals: [pending] };
  if (method === 'POST' && url.includes('/approvals/')) { approvalStatus = body?.decision === 'approve' ? 'approved' : 'rejected'; return { approval: { ...pending, status: approvalStatus } }; }
  if (method === 'GET' && url.includes('/dev-pilot/ws-12345678')) return { workspace: 'ws-12345678', files: [], approvals: [{ ...pending, status: approvalStatus }], audit: [] };
  if (method === 'POST' && url.endsWith('/resume')) { runNow = RUN_DONE; return { run: RUN_DONE }; }
  if (method === 'GET' && url.includes('/orchestration/runs/RUN1')) return { run: runNow, usage: null };

  return {};
}

before(async () => {
  if (!hasJsdom) return;
  const { JSDOM } = (await import('jsdom' as string)) as { JSDOM: new (html: string, options: object) => typeof dom };
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window as unknown as Record<string, unknown>;
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Event', 'MouseEvent', 'localStorage', 'sessionStorage', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame']) {
    Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : w[key], configurable: true, writable: true });
  }
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('token', 'tok');
  Object.defineProperty(globalThis, 'fetch', {
    value: async (url: string, init: RequestInit = {}) => {
      const method = (init.method ?? 'GET').toUpperCase();
      const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      calls.push({ method, url: String(url), body });

      return new Response(JSON.stringify({ success: true, data: reply(method, String(url), body) }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
    configurable: true, writable: true,
  });
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { DevPilotConsole } = await import('./DevPilotConsole');
  env = { createRoot, act: React.act as never, Console: DevPilotConsole };
});

after(() => dom?.window.close());

const text = (host: HTMLElement) => host.textContent ?? '';
const button = (host: HTMLElement, label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

domTest('start pauses at the approval; approving it offers to continue; continuing finishes the run', async () => {
  const host = dom.window.document.createElement('div') as HTMLElement;
  dom.window.document.body.appendChild(host);
  const root = env.createRoot(host);
  await env.act(async () => { root.render(createElement(env.Console)); });

  // Nothing is drawn as a run before one exists, and Start is disabled with no requirement.
  assert.equal(button(host, 'Start in sandbox')?.disabled, true);
  assert.equal(host.querySelector('[aria-label="Run status"]'), null);

  const area = host.querySelector('textarea') as HTMLTextAreaElement;
  await env.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(area, 'Add multiply and divide to the Calculator class.');
    area.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await env.act(async () => { button(host, 'Start in sandbox')!.click(); });

  const start = calls.find((c) => c.url.endsWith('/dev-pilot/start'));
  assert.ok(start, 'the real start endpoint was called');
  assert.equal(start.body?.requirement, 'Add multiply and divide to the Calculator class.');

  // Paused on a person, not "failed": the approval card shows, with approve/reject, and no resume yet.
  assert.match(text(host), /Waiting for your decision/);
  assert.match(text(host), /Commit to the sandbox branch/);
  assert.ok(button(host, 'Approve') && button(host, 'Reject'));
  assert.ok(!button(host, 'Continue the run'), 'no continue button');

  await env.act(async () => { button(host, 'Approve')!.click(); });
  const decide = calls.find((c) => c.url.includes(`/dev-pilot/ws-12345678/approvals/${ID}`));
  assert.ok(decide, 'the decision went to the real approvals endpoint');
  assert.equal(decide.body?.decision, 'approve');

  assert.match(text(host), /Decision recorded: continue the run/);
  assert.ok(!button(host, 'Approve'), 'no approve button');

  await env.act(async () => { button(host, 'Continue the run')!.click(); });
  assert.ok(calls.some((c) => c.method === 'POST' && c.url.endsWith('/orchestration/runs/RUN1/resume')));
  assert.match(text(host), /Finished/);
  assert.ok(!button(host, 'Continue the run'), 'no continue button');

  await env.act(async () => root.unmount());
});
