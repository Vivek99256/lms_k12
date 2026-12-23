import type { NextRequest } from 'next/server';
import { proxyAiModelIntelligence } from '../../_proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  return proxyAiModelIntelligence({
    path: '/model-intelligence/knowledge-graph/query',
    method: 'POST',
    body,
    request,
  });
}
