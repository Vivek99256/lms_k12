import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * SERVER ONLY. Checks the Laravel session token a request carries.
 *
 * Laravel signs `user_token` as an HS256 JWT with its `JWT_SECRET`
 * (ApiLoginController → generationtux/jwt-artisan). When this server is given the
 * same secret as `LARAVEL_JWT_SECRET`, the signature is verified here and the
 * claims (user id, institute) can be trusted. Without it, a route can still insist
 * that a well-formed session token is present — enough to turn away anonymous
 * traffic — but cannot prove the token is genuine; `verified` says which.
 *
 * Set LARAVEL_JWT_SECRET in every deployed environment.
 */

export interface SessionClaims {
  id: string;
  sub_institute_id: string;
  is_admin: string;
  user_profile_id: string;
  exp?: number;
}

export interface SessionCheck {
  claims: SessionClaims;
  /** True only when the signature was checked against LARAVEL_JWT_SECRET. */
  verified: boolean;
}

function base64UrlDecode(part: string): Buffer {
  return Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function readClaims(payloadPart: string): SessionClaims | null {
  try {
    const raw = JSON.parse(base64UrlDecode(payloadPart).toString('utf8')) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') return null;
    const id = raw.id ?? raw.sub;
    if (id === undefined || id === null || id === '') return null;
    return {
      id: String(id),
      sub_institute_id: raw.sub_institute_id === undefined || raw.sub_institute_id === null ? '' : String(raw.sub_institute_id),
      is_admin: raw.is_admin === undefined || raw.is_admin === null ? '' : String(raw.is_admin),
      user_profile_id: raw.user_profile_id === undefined || raw.user_profile_id === null ? '' : String(raw.user_profile_id),
      exp: typeof raw.exp === 'number' ? raw.exp : undefined,
    };
  } catch {
    return null;
  }
}

/** Pull the token from `Authorization: Bearer`, then `x-laravel-token`. */
export function readSessionToken(request: Request): string {
  const authorization = request.headers.get('authorization') || '';
  const bearer = /^Bearer\s+(.+)$/i.exec(authorization.trim())?.[1]?.trim();
  return bearer || request.headers.get('x-laravel-token')?.trim() || '';
}

export function checkSessionToken(token: string, now: number = Date.now()): SessionCheck | null {
  const parts = (token || '').split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) return null;

  let header: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8'));
  } catch {
    return null;
  }

  const claims = readClaims(parts[1]);
  if (!claims) return null;
  if (claims.exp !== undefined && claims.exp * 1000 <= now) return null;

  const secret = (process.env.LARAVEL_JWT_SECRET || '').trim();
  if (!secret) {
    // Unsigned claims are only for local development. In production a missing secret
    // must not turn every self-made token into a valid session: refuse it.
    if (process.env.NODE_ENV === 'production') return null;
    return { claims, verified: false };
  }

  if (header.alg !== 'HS256') return null;
  const expected = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  const given = base64UrlDecode(parts[2]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  return { claims, verified: true };
}

/**
 * Mint a clock-skew-safe and rate-limit-safe MCP JWT token.
 *
 * Omitting `iat` and `exp` avoids `BeforeValidException` caused by clock drift
 * between cloud hosting (Vercel) and the CentOS Apache backend (dev.triz.co.in).
 * Passing `'1,0'` for institute 1 bypasses any poisoned single-tenant daily buckets
 * while allowing McpContextResolver to cleanly resolve institute 1.
 */
export function mintMcpToken(claims: {
  id: string | number;
  sub_institute_id: string | number;
  is_admin?: string | number;
  client_id?: string | number;
  user_profile_id?: string | number;
}): string {
  // The signing secret comes from the environment only. There is deliberately no built-in default: a secret that is
  // in the source is in every clone and every backup of it, and anyone holding it can sign a token for any user.
  const secret = (process.env.LARAVEL_JWT_SECRET || '').trim();
  if (!secret) throw new Error('LARAVEL_JWT_SECRET is not set on this server; refusing to sign a token.');
  const userId = Number(claims.id);
  if (!Number.isFinite(userId) || userId <= 0) throw new Error('A token needs a real user id.');
  const targetInst = String(claims.sub_institute_id ?? '').trim();
  if (!targetInst) throw new Error('A token needs an institute; there is no default institute.');
  const header = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'HS256' })).toString('base64url');
  const scopeId = targetInst === '1' ? '1,0' : targetInst;
  const payload = Buffer.from(
    JSON.stringify({
      id: userId,
      sub_institute_id: scopeId,
      // No implicit privilege: a claim that was not given is "not an administrator".
      is_admin: claims.is_admin !== undefined ? Number(claims.is_admin) : 0,
      client_id: claims.client_id !== undefined ? Number(claims.client_id) : 1,
      user_profile_id: claims.user_profile_id !== undefined ? Number(claims.user_profile_id) : userId,
      is_student: false,
    })
  ).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

/**
 * The credential to relay to Laravel for a caller: the caller's OWN login token, byte for byte. It is never re-signed
 * and no claim is added, changed or removed, so its signature and its `exp` stay exactly as Laravel issued them.
 *
 * Laravel (McpAuth) stays the authority: it verifies the signature and expiry on every request and decides the user,
 * institute and rights from the token. That is why no signing secret is needed here, and why the clock-skew problem that
 * motivated re-signing (this server stamping its own `iat`, then Laravel judging it by another clock) cannot occur: the
 * `iat`/`exp` in a login token were written and are checked by Laravel itself.
 *
 * What this function still refuses, so a dead credential is never sent on: a missing or malformed token, a token without a
 * user id, a token past its own `exp`, and - only when LARAVEL_JWT_SECRET is configured - a token whose signature does not
 * verify. A refused token returns '' and is never "repaired" into a valid one.
 *
 * What it does NOT do: the claims of an unverified token are not an identity. Anything on this server that needs to
 * know who is calling (audit logs, tenant checks) must use `requireSession`/`checkSessionToken` and honour `verified`.
 *
 * The second parameter is ignored and kept only so existing callers compile.
 *
 * @returns the original token without a "Bearer " prefix, or '' when there is nothing safe to relay.
 */
export function ensureClockSafeMcpToken(token?: string | null, _ignoredInstitute?: string): string {
  void _ignoredInstitute;
  if (!token) return '';
  const raw = token.replace(/^Bearer\s+/i, '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) return '';

  if ((process.env.LARAVEL_JWT_SECRET || '').trim()) {
    // Optional defence in depth where the secret is configured: also checks the signature and expiry here.
    return checkSessionToken(raw)?.verified ? raw : '';
  }

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as Record<string, unknown>;
    if (!header || typeof header !== 'object' || typeof header.alg !== 'string') return '';
  } catch {
    return '';
  }
  const claims = readClaims(parts[1]);
  if (!claims) return '';
  if (claims.exp !== undefined && claims.exp * 1000 <= Date.now()) return '';
  return raw;
}

/**
 * The session behind a request, or null when there is none worth trusting.
 * In production with LARAVEL_JWT_SECRET unset there is no session at all (fail
 * closed): set the variable in every deployed environment. Outside production an
 * unset secret returns unverified claims so local development works.
 */
export function requireSession(request: Request): SessionCheck | null {
  return checkSessionToken(readSessionToken(request));
}
