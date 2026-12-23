import type { NextRequest } from 'next/server';
import { proxyAiModelIntelligence } from '../../_proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return proxyAiModelIntelligence({
    path: '/model-intelligence/knowledge-graph/sync-state',
    method: 'GET',
    request,
  });
}
