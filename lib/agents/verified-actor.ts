import { requireSession } from '@/lib/security/session-token';

/**
 * Who a run may be recorded against, taken ONLY from a session token whose signature this server has verified
 * (LARAVEL_JWT_SECRET configured). Request headers (x-user-id, x-sub-institute-id, ...) and the claims of an unverified
 * token are caller-controlled text, never an identity, so without a verified token this returns null and the caller must
 * not write an audit row. There is no fallback person: a missing identity is not replaced by a default one.
 *
 * The institute header is only accepted when the token itself allows it (its `sub_institute_id` may list several,
 * comma-separated); a platform administrator (`is_admin` 2) may act for any institute, as in app/api/agents/_lib/handler.ts.
 * The token carries no display name, so none is recorded.
 */
export interface VerifiedRunActor {
  user_id: string;
  tenant_id: string;
  profile_id: string;
}

export function verifiedRunActor(request: Request, instituteId: string): VerifiedRunActor | null {
  const check = requireSession(request);
  if (!check?.verified) return null;

  const { id, sub_institute_id: tokenTenant, is_admin: isAdmin, user_profile_id: profileId } = check.claims;
  const institute = String(instituteId ?? '').trim();
  if (!id || !institute) return null;

  const allowed = (tokenTenant || '').split(',').map((entry) => entry.trim()).filter(Boolean);
  if (!allowed.includes(institute) && isAdmin !== '2') return null;

  return { user_id: id, tenant_id: institute, profile_id: profileId || '' };
}
