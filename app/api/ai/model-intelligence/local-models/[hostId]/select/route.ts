import type { NextRequest } from 'next/server';
import { proxyAiModelIntelligence } from '../../../_proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ hostId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  const { hostId } = await params;
  const body = await request.json().catch(() => ({}));
  return proxyAiModelIntelligence({
    path: `/model-intelligence/local-models/${encodeURIComponent(hostId)}/select`,
    method: 'POST',
    body,
    request,
  });
}
