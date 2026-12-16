import { NextRequest, NextResponse } from 'next/server';
import { planRelay } from '@/lib/security/orchestrator-proxy';
import { rejectOversizedBody, upstreamFailure } from '@/lib/security/request-guards';

export const runtime = 'nodejs';

/** Thin relay to the Python orchestrator. No business logic: see lib/security/orchestrator-proxy.ts for what it does and refuses. */
async function relay(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const plan = planRelay(request, path ?? [], request.nextUrl.search);
  if (!plan.ok) return NextResponse.json({ message: plan.message }, { status: plan.status });

  let body: string | undefined;
  if (request.method === 'POST' || request.method === 'PATCH') {
    const tooBig = rejectOversizedBody(request, 256 * 1024);
    if (tooBig) return tooBig;
    body = await request.text();
  }

  try {
    const upstream = await fetch(plan.url, { method: request.method, headers: plan.headers, body, cache: 'no-store' });
    const text = await upstream.text();
    return new NextResponse(text, { status: upstream.status, headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json' } });
  } catch (error) {
    return upstreamFailure('orchestrator-relay', error);
  }
}

export const GET = relay;
export const POST = relay;
export const PATCH = relay;
export const DELETE = relay;
