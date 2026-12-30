import { NextResponse } from 'next/server';

import { requireSession } from '@/lib/security/session-token';

/**
 * SERVER ONLY. Who is calling, and whether they may review this tenant's
 * Knowledge-Graph quarantine queue.
 *
 * Reuses this repo's own session-token convention (`requireSession`, already
 * the "signed in at all" check for `/api/screenCandidate`,
 * `/api/process/convert` and `/api/integration-configs`) rather than
 * inventing a second one, then adds the admin check this route family needs
 * on top: a quarantine approve/reject mints a cross-product service token and
 * calls the real external hpbrain_backend, so "signed in" alone is not
 * enough here.
 *
 * `is_admin` alone is not trusted — same caveat this repo's canonical
 * client-side admin check already documents (isInternalViewer in
 * lib/session/internal-access.ts): it is often empty for a real school
 * admin, so the Admin profile id ('1') on the token is accepted too. This
 * server-side check is narrower than that one in one way worth naming: the
 * signed session JWT carries `user_profile_id` but not a profile *name*, so
 * a "Principal" or "Management" profile with a non-'1' id and an empty
 * `is_admin` would pass the client's check and fail this one. Narrower is
 * the safe direction for an enforcement gate to drift, so this is left as
 * is rather than trusting a profile name this function cannot verify.
 *
 * Unlike the client-side helper, this one is the actual enforcement: it
 * fails closed, runs before any token is minted, and a denial here is
 * final — there is no UI-only fallback path.
 */
export interface QuarantineCaller {
  userId: string;
  tenantId: string;
  /** For the minted token's `on_behalf_of` claim — the audit trail on hpbrain_backend's side. */
  onBehalfOf: string;
}

export function requireQuarantineAdmin(request: Request, tenantId: string): QuarantineCaller | NextResponse {
  const session = requireSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Sign in to review the Knowledge Graph quarantine queue.' }, { status: 401 });
  }

  const { claims } = session;
  const isAdmin = claims.is_admin === '1' || claims.is_admin === '2' || claims.user_profile_id === '1';
  if (!isAdmin) {
    return NextResponse.json(
      { error: 'Admin access is required to review Knowledge Graph quarantine records.' },
      { status: 403 },
    );
  }

  // A caller only ever reviews their own institute's queue — is_admin === '2'
  // is the same cross-institute bypass app/api/agents/_lib/handler.ts already
  // grants a super-admin token.
  const allowedTenants = (claims.sub_institute_id || '').split(',').map((s) => s.trim());
  if (tenantId && claims.sub_institute_id && !allowedTenants.includes(tenantId) && claims.is_admin !== '2') {
    return NextResponse.json({ error: 'Your sign-in belongs to a different institute.' }, { status: 403 });
  }

  return {
    userId: claims.id,
    tenantId,
    onBehalfOf: `user:${claims.id}`,
  };
}
