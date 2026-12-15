import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { POST } from '@/app/api/ai/field-edit/route';

/**
 * Which upstream the field-edit route calls: the Intelligence API gateway only when the flag is on AND the browser
 * named school and user; the direct `/api/ai/generate` call in every other case. The browser contract is the same
 * either way.
 */

const realFetch = globalThis.fetch;
const realFlag = process.env.AI_GATEWAY_FIELD_EDIT;

beforeEach(() => {
  delete process.env.AI_GATEWAY_FIELD_EDIT;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realFlag === undefined) delete process.env.AI_GATEWAY_FIELD_EDIT;
  else process.env.AI_GATEWAY_FIELD_EDIT = realFlag;
});

const gatewayAnswer = {
  success: true,
  message: 'Generated.',
  trace_id: 't',
  errors: null,
  data: { result: { text: 'Shorter sentence.' }, model_used: { provider: 'p', model: 'gateway-model' } },
};
const directAnswer = { success: true, message: 'ok', data: { content: 'Shorter sentence.', model: 'direct-model' } };

function stubUpstream(gatewayStatus = 200, gatewayBody: unknown = gatewayAnswer, gatewayHeaders: Record<string, string> = {}) {
  const urls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    if (url.includes('/api/intelligence/v1/')) {
      return new Response(JSON.stringify(gatewayBody), { status: gatewayStatus, headers: gatewayHeaders });
    }
    return new Response(JSON.stringify(directAnswer), { status: 200 });
  }) as typeof fetch;
  return urls;
}

function call(headers: Record<string, string> = {}) {
  return POST(
    new Request('http://localhost/api/ai/field-edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jwt-abc', ...headers },
      body: JSON.stringify({
        value: 'A long sentence that goes on and on.',
        instruction: 'Make it shorter',
        context: { fieldType: 'summary', module: 'fees' },
      }),
    }),
  );
}

const SESSION = { 'X-MCP-Institute-Id': '41', 'X-MCP-User-Id': '1207' };

test('with the flag off the direct call is used even when the browser names school and user', async () => {
  const urls = stubUpstream();

  const response = await call(SESSION);

  assert.equal(response.status, 200);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /\/api\/ai\/generate$/);
  assert.equal((await response.json()).model, 'direct-model');
});

test('with the flag on and school and user named, the gateway is used and the browser contract is unchanged', async () => {
  process.env.AI_GATEWAY_FIELD_EDIT = '1';
  const urls = stubUpstream();

  const response = await call(SESSION);

  assert.equal(response.status, 200);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /\/api\/intelligence\/v1\/generate$/);
  const body = await response.json();
  assert.equal(body.result, 'Shorter sentence.');
  assert.equal(body.model, 'gateway-model');
});

test('with the flag on, a tab that names no school or user keeps the direct call', async () => {
  process.env.AI_GATEWAY_FIELD_EDIT = '1';

  for (const headers of [{}, { 'X-MCP-Institute-Id': '41' }, { 'X-MCP-User-Id': '1207' }] as Array<Record<string, string>>) {
    const urls = stubUpstream();
    const response = await call(headers);

    assert.equal(response.status, 200);
    assert.deepEqual(urls.map((u) => /\/api\/ai\/generate$/.test(u)), [true], JSON.stringify(headers));
  }
});

test('a gateway refusal comes back in the browser contract with its trace id, and the direct call is not tried', async () => {
  process.env.AI_GATEWAY_FIELD_EDIT = '1';
  const urls = stubUpstream(
    429,
    {
      success: false,
      message: 'The usage quota for this tenant has been reached.',
      code: 'quota_exceeded',
      trace_id: 'trace-77',
      errors: null,
      data: null,
    },
    { 'Retry-After': '30' },
  );

  const response = await call(SESSION);

  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '30');
  const body = await response.json();
  assert.equal(body.code, 'AI_QUOTA_EXCEEDED');
  assert.equal(body.traceId, 'trace-77');
  assert.equal(urls.length, 1, 'a refused call is not silently repeated against the old path');
  assert.match(urls[0], /\/api\/intelligence\/v1\/generate$/);
});

test('a request without a token is refused before any upstream is called', async () => {
  process.env.AI_GATEWAY_FIELD_EDIT = '1';
  const urls = stubUpstream();

  const response = await POST(
    new Request('http://localhost/api/ai/field-edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...SESSION },
      body: JSON.stringify({ value: 'x', instruction: 'shorter', context: { fieldType: 'summary' } }),
    }),
  );

  assert.equal(response.status, 401);
  assert.equal(urls.length, 0);
});
