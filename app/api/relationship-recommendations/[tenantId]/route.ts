import { NextResponse } from 'next/server';

import { requireQuarantineAdmin } from '../../graph-quarantine/_lib/auth';
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt';
import { listRelationshipRecommendations } from '@/lib/brain/graphEnrichmentClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/relationship-recommendations/:tenantId?status=
 *
 * Server-side proxy onto hpbrain_backend's real
 * `/api/v1/graph/{tenantId}/relationship-recommendations`. Same admin/tenant
 * check and same-shaped service JWT as graph-quarantine's proxy — the two
 * resources share one middleware group (`jwt.cross_product`,`tenant`,
 * `permission:read`) on EB's side, so `requireQuarantineAdmin` is reused
 * as-is rather than duplicated under a new name for a check that is not
 * actually quarantine-specific.
 */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await context.params;
  const caller = requireQuarantineAdmin(request, tenantId);
  if (caller instanceof NextResponse) return caller;

  const status = new URL(request.url).searchParams.get('status') ?? undefined;

  try {
    const token = mintCrossProductJwt(tenantId, caller.onBehalfOf);
    const records = await listRelationshipRecommendations(tenantId, status, token);
    return NextResponse.json({ data: records });
  } catch (error) {
    console.error('[relationship-recommendations] list failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'The relationship recommendation queue could not be loaded.' },
      { status: 502 },
    );
  }
}
