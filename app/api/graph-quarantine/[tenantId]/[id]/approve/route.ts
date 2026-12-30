import { NextResponse } from 'next/server';

import { requireQuarantineAdmin } from '../../../_lib/auth';
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt';
import { approveQuarantine } from '@/lib/brain/graphEnrichmentClient';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/graph-quarantine/:tenantId/:id/approve { target_entity_id, notes? }
 *
 * Merges a quarantined entity into the graph as `target_entity_id` — the one
 * write in this route family with a real side effect on the shared graph, so
 * the admin check in requireQuarantineAdmin runs before anything is minted
 * or sent.
 */
export async function POST(request: Request, context: { params: Promise<{ tenantId: string; id: string }> }) {
  const { tenantId, id } = await context.params;
  const caller = requireQuarantineAdmin(request, tenantId);
  if (caller instanceof NextResponse) return caller;

  let body: { target_entity_id?: unknown; notes?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'The request body must be JSON.' }, { status: 400 });
  }

  const targetEntityId = typeof body.target_entity_id === 'string' ? body.target_entity_id.trim() : '';
  if (!targetEntityId) {
    return NextResponse.json({ error: 'target_entity_id is required to approve a quarantine record.' }, { status: 400 });
  }
  const notes = typeof body.notes === 'string' ? body.notes : undefined;

  try {
    const token = mintCrossProductJwt(tenantId, caller.onBehalfOf);
    const result = await approveQuarantine(tenantId, id, targetEntityId, notes, token);
    return NextResponse.json({ data: result });
  } catch (error) {
    console.error('[graph-quarantine] approve failed', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'The quarantine record could not be approved.' },
      { status: 502 },
    );
  }
}
