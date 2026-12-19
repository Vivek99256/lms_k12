import type { NextRequest } from 'next/server';
import { proxyAiModelIntelligence } from '../_proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return proxyAiModelIntelligence({ path: '/model-intelligence/discover', method: 'GET', request });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  return proxyAiModelIntelligence({ path: '/model-intelligence/discover', method: 'POST', body, request });
}
