import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canCancel, canResume, friendlyError, isLive, orchestratorRequest } from './autonomous-dev';

const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

test('only unfinished tasks can be cancelled and only interrupted ones resumed', () => {
  assert.ok(canCancel('running') && canCancel('awaiting_approval') && canCancel('interrupted'));
  assert.ok(!canCancel('completed') && !canCancel('failed') && !canCancel('rejected') && !canCancel('cancelled'));
  assert.ok(canResume('interrupted') && !canResume('running'));
  assert.ok(isLive('running') && !isLive('awaiting_approval'));
});

test('errors are explained in plain words', () => {
  assert.match(friendlyError(401, ''), /Sign in again/);
  assert.match(friendlyError(403, 'x'), /administrators only/);
  assert.match(friendlyError(409, 'Autonomous Development is switched off for this installation.'), /switched off/);
  assert.equal(friendlyError(409, 'The task is already completed.'), 'The task is already completed.');
});

test('requests carry the session token only, through the relay, and never an institute', async () => {
  let seen: { url: string; init?: RequestInit } | null = null;
  const fetcher = async (url: string, init?: RequestInit) => { seen = { url, init }; return new Response('{"items":[]}', { status: 200 }); };
  await orchestratorRequest('tok', 'POST', 'tasks/T1/cancel', { a: 1 }, fetcher);
  assert.equal(seen!.url, '/api/orchestrator/tasks/T1/cancel');
  const headers = seen!.init!.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer tok');
  assert.ok(!Object.keys(headers).some((h) => /institute/i.test(h)));
});

test('a missing token fails before any request; server refusals surface their reason', async () => {
  await assert.rejects(orchestratorRequest(null, 'GET', 'tasks', undefined, reply(200, {})), /Sign in again/);
  await assert.rejects(orchestratorRequest('t', 'GET', 'tasks', undefined, reply(403, { detail: 'nope' })), /administrators only/);
  await assert.rejects(orchestratorRequest('t', 'POST', 'tasks', {}, reply(422, { detail: [{ msg: 'Field required' }] })), /Field required/);
});
