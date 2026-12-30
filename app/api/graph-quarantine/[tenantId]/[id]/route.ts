import { NextResponse } from 'next/server';

import { requireQuarantineAdmin } from '../../_lib/auth';
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt';
import { getQuarantineItem } from '@/lib/brain/graphEnrichmentClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/graph-quarantine/:tenantId/:id
 *
 * The "show" half of the list route in the parent folder — same admin check,
 * same minted service token, same relay-as-JSON shape.
 */
export async function GET(request: Request, context: { params: Promise<{ tenantId: string; id: string }> }) {
  const { tenantId, id } = await context.params;
  const caller = requireQuarantineAdmin(request, tenantId);
  if (caller instanceof NextResponse) return caller;

  try {
    const token = mintCrossProductJwt(tenantId, caller.onBehalfOf);
    const record = await getQuarantineItem(tenantId, id, token);
    return NextResponse.json({ data: record });
  } catch (error) {
    console.error('[graph-quarantine] show failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'The quarantine record could not be loaded.' },
      { status: 502 },
    );
  }
}
