import { NextResponse } from 'next/server';

import { requireQuarantineAdmin } from '../../../_lib/auth';
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt';
import { rejectQuarantine } from '@/lib/brain/graphEnrichmentClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/graph-quarantine/:tenantId/:id/reject { notes? }
 */
export async function POST(request: Request, context: { params: Promise<{ tenantId: string; id: string }> }) {
  const { tenantId, id } = await context.params;
  const caller = requireQuarantineAdmin(request, tenantId);
  if (caller instanceof NextResponse) return caller;

  // Rejecting with no reason given is a normal, valid call — unlike approve,
  // nothing here depends on the body being well-formed, so a missing or
  // malformed one is simply "no notes" rather than a 400.
  const body: { notes?: unknown } = await request.json().catch(() => ({}));
  const notes = typeof body?.notes === 'string' ? body.notes : undefined;

  try {
    const token = mintCrossProductJwt(tenantId, caller.onBehalfOf);
    const result = await rejectQuarantine(tenantId, id, notes, token);
    return NextResponse.json({ data: result });
  } catch (error) {
    console.error('[graph-quarantine] reject failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'The quarantine record could not be rejected.' },
      { status: 502 },
    );
  }
}
