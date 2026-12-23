import type { NextRequest } from 'next/server';
import { proxyAiModelIntelligence } from '../../../_proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ provider: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  const { provider } = await params;
  const body = await request.json().catch(() => ({}));
  return proxyAiModelIntelligence({
    path: `/model-intelligence/providers/${encodeURIComponent(provider)}/sync`,
    method: 'POST',
    body,
    request,
  });
}
