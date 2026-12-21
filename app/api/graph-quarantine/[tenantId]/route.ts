import { NextResponse } from 'next/server';

import { requireQuarantineAdmin } from '../_lib/auth';
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt';
import { listQuarantine } from '@/lib/brain/graphEnrichmentClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/graph-quarantine/:tenantId
 *
 * Server-side proxy onto hpbrain_backend's real
 * `/api/v1/graph/{tenantId}/quarantine`. The browser never gets the shared
 * cross-product secret or a token signed with it — this route validates the
 * caller is this tenant's admin, mints a 60-second service JWT, calls the
 * Enrichment Engine with it, and relays the result as plain JSON.
 *
 * A reachability problem with hpbrain_backend's own database (a live
 * incident as of this writing) surfaces as a normal failed-fetch error here,
 * which the page renders as "unavailable" — not something this route needs
 * to special-case.
 */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await context.params;
  const caller = requireQuarantineAdmin(request, tenantId);
  if (caller instanceof NextResponse) return caller;

  try {
    const token = mintCrossProductJwt(tenantId, caller.onBehalfOf);
    const records = await listQuarantine(tenantId, token);
    return NextResponse.json({ data: records });
  } catch (error) {
    console.error('[graph-quarantine] list failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'The quarantine queue could not be loaded.' },
      { status: 502 },
    );
  }
}
