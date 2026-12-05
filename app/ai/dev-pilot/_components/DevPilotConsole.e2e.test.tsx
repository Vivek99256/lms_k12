import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import { createElement } from 'react';

/**
 * END TO END: the real console in jsdom -> the real client -> HTTP -> the real DevPilotController, orchestrator, seven
 * agents, sandbox (real git/php) and approvals, served by next_lms_erp/tests/Support/devpilot-http-harness.php.
 * Skipped unless DEVPILOT_E2E_URL points at a running harness (it never talks to the shared database).
 */
const URL_BASE = process.env.DEVPILOT_E2E_URL ?? '';
let hasJsdom = true;
try { createRequire(`${process.cwd()}/package.json`).resolve('jsdom'); } catch { hasJsdom = false; }
const skip = !URL_BASE ? 'DEVPILOT_E2E_URL is not set' : !hasJsdom ? 'jsdom is not installed' : false;

let dom: { window: Window & typeof globalThis };
let env: { createRoot: typeof import('react-dom/client').createRoot; act: (fn: () => unknown) => Promise<void>; Console: () => React.JSX.Element };

before(async () => {
  if (skip) return;
  process.env.NEXT_PUBLIC_GRAPH_API_BASE_URL = URL_BASE;
  const { JSDOM } = (await import('jsdom' as string)) as { JSDOM: new (html: string, options: object) => typeof dom };
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window as unknown as Record<string, unknown>;
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Event', 'MouseEvent', 'localStorage', 'sessionStorage', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame']) {
    Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : w[key], configurable: true, writable: true });
  }
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('token', 'e2e-token');
  dom.window.localStorage.setItem('sub_institute_id', '259');
  dom.window.localStorage.setItem('host_name', URL_BASE);
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { DevPilotConsole } = await import('./DevPilotConsole');
  env = { createRoot, act: React.act as never, Console: DevPilotConsole };
});

after(() => dom?.window.close());

const text = (host: HTMLElement) => host.textContent ?? '';
const button = (host: HTMLElement, label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;
/** Real HTTP takes real time: poll the rendered text inside act() until it matches. */
async function waitForText(host: HTMLElement, re: RegExp, ms = 150000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (re.test(text(host))) return;
    await env.act(async () => { await new Promise((r) => setTimeout(r, 250)); });
  }
  assert.match(text(host), re);
}
/** A button is only clickable once the page is idle again (buttons are disabled while a request is in flight). */
async function clickWhenReady(host: HTMLElement, label: string, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const b = button(host, label);
    if (b && !b.disabled) { await env.act(async () => { b.click(); }); return; }
    await env.act(async () => { await new Promise((r) => setTimeout(r, 100)); });
  }
  assert.fail(`button "${label}" never became clickable`);
}
async function waitForPhase(host: HTMLElement, re: RegExp, ms = 150000) {
  const phase = () => host.querySelector('[data-testid="pilot-phase"]')?.textContent ?? '';
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (re.test(phase())) return;
    await env.act(async () => { await new Promise((r) => setTimeout(r, 250)); });
  }
  assert.match(phase(), re);
}
const api = (path: string, init: RequestInit = {}, headers: Record<string, string> = {}) =>
  fetch(`${URL_BASE}/api/ai${path}`, { ...init, headers: { Authorization: 'Bearer x', 'X-MCP-Institute-Id': '259', 'Content-Type': 'application/json', ...headers } });

test('the whole workflow through the real UI: fix, three-stage approvals, recorded PR, nothing merged', { skip, timeout: 240000 }, async () => {
  const host = dom.window.document.createElement('div') as HTMLElement;
  dom.window.document.body.appendChild(host);
  const root = env.createRoot(host);
  await env.act(async () => { root.render(createElement(env.Console)); });

  const area = host.querySelector('textarea') as HTMLTextAreaElement;
  await env.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'Add multiply and divide to the Calculator class. Divide by zero must throw.');
    area.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await env.act(async () => { button(host, 'Start in sandbox')!.click(); });

  // Seven agents ran; the broken first draft was fixed; it paused on the COMMIT approval (not "failed").
  await waitForText(host, /Waiting for your decision/);
  assert.match(text(host), /Waiting for your decision/, text(host).slice(0, 400));
  assert.match(text(host), /Commit to the sandbox branch/);
  for (const name of ['dev_requirement_analysis', 'dev_planning', 'dev_code_development', 'dev_testing', 'dev_error_fixing', 'dev_code_review', 'dev_github_integration']) {
    assert.match(text(host), new RegExp(name, 'i'), `${name} is shown`);
  }
  assert.match(text(host), /Waiting for your approval/, 'the GitHub task reads as waiting, not failed');
  assert.doesNotMatch(text(host), /d+ failed|Attempt d+ failed/);
  assert.ok(!button(host, 'Continue the run'), 'no continue button BEFORE decision');

  // What the screen says is what the server stored: a pause, not a failure, at every level.
  await waitForText(host, /Run ORCH-/);
  const ref = /Run (ORCH-[A-Z0-9-]+)/.exec(text(host))![1];
  const paused = (await (await api(`/orchestration/runs/${ref}`)).json()).data.run;
  assert.equal(paused.status, 'awaiting_approval');
  assert.equal(paused.tasks.github.status, 'awaiting_approval');
  assert.deepEqual(Object.values(paused.tasks).map((t) => (t as { status: string }).status).filter((s) => s === 'failed'), []);
  assert.match(text(host), /Audit trail \(\d+ events\)/);

  await clickWhenReady(host, 'Approve');
  await waitForText(host, /Decision recorded: continue the run/);
  assert.match(text(host), /Decision recorded: continue the run/);
  await clickWhenReady(host, 'Continue the run');

  // Next stop: the PULL REQUEST approval.
  await waitForText(host, /Open a pull request/);
  assert.match(text(host), /Open a pull request/, text(host).slice(0, 600));
  assert.match(text(host), /Waiting for your decision/);
  await clickWhenReady(host, 'Approve');
  await waitForText(host, /Decision recorded: continue the run/);
  await clickWhenReady(host, 'Continue the run');

  await waitForPhase(host, /^Finished$/);
  assert.ok(!button(host, 'Continue the run'), 'AFTER finish: ' + text(host).slice(0, 300) + ' ... ' + [...host.querySelectorAll('button')].map((b) => b.textContent).join('|'));

  // The server side agrees with what the screen says.
  const ws = /workspace (dp-[a-z0-9]+)/.exec(text(host))![1];
  const shown = (await (await api(`/dev-pilot/${ws}`)).json()).data;
  const events: string[] = shown.audit.map((e: { event: string }) => e.event);
  for (const e of ['dev_pilot.fix.attempt', 'dev_pilot.approval.approved', 'dev_pilot.commit.created', 'dev_pilot.github.create_pull_request']) assert.ok(events.includes(e), `audit has ${e}`);
  assert.deepEqual(shown.approvals.map((a: { status: string }) => a.status), ['approved', 'approved']);
  assert.deepEqual(shown.approvals.map((a: { kind: string }) => a.kind), ['commit', 'pull_request']);

  await env.act(async () => root.unmount());
});

test('the server refuses what the UI must not offer: non-admins, other institutes, bad ids', { skip, timeout: 120000 }, async () => {
  const start = await api('/dev-pilot/start', { method: 'POST', body: JSON.stringify({ requirement: 'Add multiply please.' }) }, { 'X-Harness-Role': 'staff' });
  assert.equal(start.status, 403);

  const ok = await (await api('/dev-pilot/start', { method: 'POST', body: JSON.stringify({ requirement: 'Add multiply and divide to the calculator.' }) })).json();
  const ws = ok.data.workspace as string;
  const id = ok.data.approvals[0].id as string;

  assert.equal((await api(`/dev-pilot/${ws}`, {}, { 'X-MCP-Institute-Id': '999' })).status, 404, 'another institute cannot see the workspace');
  assert.equal((await api(`/dev-pilot/${ws}/approvals/${id}`, { method: 'POST', body: JSON.stringify({ decision: 'approve' }) }, { 'X-MCP-Institute-Id': '999' })).status, 403);
  assert.equal((await api(`/dev-pilot/${ws}/approvals/${id}`, { method: 'POST', body: JSON.stringify({ decision: 'approve' }) }, { 'X-Harness-Role': 'staff' })).status, 403);
  assert.equal((await api(`/dev-pilot/${ws}/approvals/${id}`, { method: 'POST', body: JSON.stringify({ decision: 'maybe' }) })).status, 422);
  assert.equal((await api('/dev-pilot/start', { method: 'POST', body: '{}' })).status, 422);
  assert.equal((await api(`/dev-pilot/${ws}`, {}, { Authorization: '' })).status, 401);

  // Rejecting stops it for good: the run resumes to the same wait and no PR is ever recorded.
  assert.equal((await api(`/dev-pilot/${ws}/approvals/${id}`, { method: 'POST', body: JSON.stringify({ decision: 'reject', note: 'no' }) })).status, 200);
  assert.equal((await api(`/dev-pilot/${ws}/approvals/${id}`, { method: 'POST', body: JSON.stringify({ decision: 'approve' }) })).status, 403, 'a rejection is final');
  const resumed = await (await api(`/orchestration/runs/${ok.data.run.run_reference}/resume`, { method: 'POST', body: '{}' })).json();
  assert.notEqual(resumed.data.run.status, 'completed');
  const after = (await (await api(`/dev-pilot/${ws}`)).json()).data.audit.map((e: { event: string }) => e.event);
  assert.ok(!after.includes('dev_pilot.github.create_pull_request'));
});

test('rejecting the commit in the UI ends the run safely: no commit, no pull request', { skip, timeout: 240000 }, async () => {
  const host = dom.window.document.createElement('div') as HTMLElement;
  dom.window.document.body.appendChild(host);
  const root = env.createRoot(host);
  await env.act(async () => { root.render(createElement(env.Console)); });

  const area = host.querySelector('textarea') as HTMLTextAreaElement;
  await env.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'Add multiply and divide to the Calculator class again.');
    area.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await env.act(async () => { button(host, 'Start in sandbox')!.click(); });
  await waitForPhase(host, /^Waiting for your decision$/);

  await clickWhenReady(host, 'Reject');
  await waitForPhase(host, /^Decision recorded: continue the run$/);
  await clickWhenReady(host, 'Continue the run');
  await waitForPhase(host, /^Stopped on a failure$/);

  assert.match(text(host), /rejected/i);
  assert.ok(!button(host, 'Approve'), 'nothing left to approve');
  const ws = /workspace (dp-[a-z0-9]+)/.exec(text(host))![1];
  const events: string[] = (await (await api(`/dev-pilot/${ws}`)).json()).data.audit.map((e: { event: string }) => e.event);
  assert.ok(events.includes('dev_pilot.approval.rejected'));
  assert.ok(!events.includes('dev_pilot.commit.created'), 'nothing was committed');
  assert.ok(!events.includes('dev_pilot.github.create_pull_request'), 'no pull request');

  await env.act(async () => root.unmount());
});
