import { NextResponse } from 'next/server';

import { requireQuarantineAdmin } from '../../../../graph-quarantine/_lib/auth';
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt';
import { rollbackRelationshipRecommendation } from '@/lib/brain/graphEnrichmentClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/relationship-recommendations/:tenantId/:id/rollback { reason? } */
export async function POST(request: Request, context: { params: Promise<{ tenantId: string; id: string }> }) {
  const { tenantId, id } = await context.params;
  const caller = requireQuarantineAdmin(request, tenantId);
  if (caller instanceof NextResponse) return caller;

  const body = await request.json().catch(() => ({}));
  const reason = typeof body?.reason === 'string' ? body.reason : undefined;

  try {
    const token = mintCrossProductJwt(tenantId, caller.onBehalfOf);
    const result = await rollbackRelationshipRecommendation(tenantId, id, reason, token);
    return NextResponse.json({ data: result });
  } catch (error) {
    console.error('[relationship-recommendations] rollback failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'The relationship recommendation could not be rolled back.' },
      { status: 502 },
    );
  }
}
