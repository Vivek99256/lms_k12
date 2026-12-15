import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { isIntelligenceError } from '@shared/intelligence-client';
import { createGatewayClient } from './gateway';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stubFetch() {
  const calls: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(input),
      headers: { ...(init?.headers as Record<string, string>) },
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    return new Response(
      JSON.stringify({ success: true, message: 'OK', trace_id: 't', data: { result: { available: false, recommendations: [] } } }),
      { status: 200 },
    );
  }) as typeof fetch;
  return calls;
}

test('the gateway client calls recommend with the session token, institute and k12 product', async () => {
  const calls = stubFetch();
  const gateway = createGatewayClient({ token: 'jwt-abc', baseUrl: 'https://dev.triz.co.in', instituteId: 41 });

  const result = await gateway.recommend({
    module: 'fees',
    user: { user_id: '1207', role: 'staff' },
    input: { subject: { entity: 'student', id: '88231' } },
  });

  assert.equal(result.data.result?.available, false);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/[^/]+\/api\/intelligence\/v1\/recommend$/);
  assert.equal(calls[0].headers.Authorization, 'Bearer jwt-abc');
  const body = calls[0].body as Record<string, unknown>;
  assert.equal(body.tenant_id, '41');
  assert.equal(body.product, 'k12');
});

test('a session that names an untrusted backend never gets the token sent to it', async () => {
  const calls = stubFetch();
  const gateway = createGatewayClient({ token: 'jwt-abc', baseUrl: 'https://attacker.example.net', instituteId: 41 });

  await assert.rejects(
    gateway.models(),
    (error: unknown) => isIntelligenceError(error) && error.code === 'not_configured',
  );
  assert.equal(calls.length, 0);
});
