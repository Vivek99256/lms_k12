import { resolveAiBaseUrl } from '@/app/components/utils/api_url';
import { isTrustedBackendUrl } from '@/lib/security/trusted-backend';
import { createIntelligenceClient, type IntelligenceClient } from '@shared/intelligence-client';
import type { IntelligenceContext } from './client';

/**
 * The K-12 app's handle on the Intelligence API (`/api/intelligence/v1`).
 *
 * This only wires the SDK to this app's own conventions — the same base-URL
 * resolution and bearer token the other AI clients use, and the same trusted-origin
 * rule that guards every server route — so a screen calls
 * `gateway.recommend({ module, user, input })` and never builds HTTP itself.
 *
 * The tenant is the institute from the session. The gateway checks it against the
 * token and rejects anything else (`tenant_mismatch`), so passing it here selects,
 * it does not grant.
 */
export function createGatewayClient(
  context: IntelligenceContext,
  options: { timeoutMs?: number } = {},
): IntelligenceClient {
  return createIntelligenceClient({
    product: 'k12',
    // A call that waits on a provider's own retries needs longer than the SDK's 30 s default.
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    baseUrl: () => resolveAiBaseUrl(context.baseUrl),
    isTrustedOrigin: (origin) => isTrustedBackendUrl(origin),
    tenantId: () => (context.instituteId == null ? null : String(context.instituteId)),
    token: () => context.token ?? null,
  });
}
