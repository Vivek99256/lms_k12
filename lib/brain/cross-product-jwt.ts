import { createHmac } from 'node:crypto';

/**
 * SERVER ONLY. Mints the short-lived service JWT K-12's own API routes use to
 * call hpbrain_backend's Graph Quarantine API on an admin's behalf.
 *
 * Signed HS256 with HPBRAIN_CROSS_PRODUCT_JWT_SECRET, which must hold the
 * exact same value as hpbrain_backend's own CROSS_PRODUCT_JWT_SECRETS
 * (config/cross_product.php there) — the two sides share one secret, not a
 * pair. Never a NEXT_PUBLIC_ var: shipping it to the browser would hand every
 * signed-in user the shared cross-product secret for all three products.
 *
 * The signing itself is hand-rolled (header.payload.signature over
 * node:crypto's createHmac) rather than built on a JWT library, matching the
 * one JWT-signing convention this repo already has — mintMcpToken in
 * lib/security/session-token.ts — since neither `jsonwebtoken` nor `jose` is
 * a dependency here (checked package.json) and this keeps the two signing
 * paths identical in shape instead of introducing a second one.
 */

const TOKEN_LIFETIME_SECONDS = 60;

export interface CrossProductClaims {
  is_service: true;
  iss: 'K-12';
  tenant_id: string;
  on_behalf_of: string;
  exp: number;
}

function base64url(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

/**
 * @param tenantId The institute this review action is scoped to.
 * @param onBehalfOf The validated admin's name or email — carried for the
 *   audit trail on hpbrain_backend's side, never used here to decide access.
 */
export function mintCrossProductJwt(tenantId: string, onBehalfOf: string): string {
  const secret = (process.env.HPBRAIN_CROSS_PRODUCT_JWT_SECRET || '').trim();
  if (!secret) {
    throw new Error('HPBRAIN_CROSS_PRODUCT_JWT_SECRET is not set on this server; refusing to sign a cross-product token.');
  }
  if (!tenantId.trim()) {
    throw new Error('A cross-product token needs a tenant id.');
  }

  const header = base64url(JSON.stringify({ typ: 'JWT', alg: 'HS256' }));
  const payload = base64url(
    JSON.stringify({
      is_service: true,
      iss: 'K-12',
      tenant_id: tenantId,
      on_behalf_of: onBehalfOf || 'unknown',
      exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS,
    } satisfies CrossProductClaims),
  );
  const signature = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');

  return `${header}.${payload}.${signature}`;
}
