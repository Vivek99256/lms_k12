import { type NextRequest, NextResponse } from 'next/server';
import { defaultBackendBaseUrl } from '@/lib/security/trusted-backend';
import { rateLimit } from '@/lib/security/rate-limit';
import { SIGNUP_SCHEMAS, isSignupStep, type SignupStep } from '@/lib/signup/schemas';

/**
 * Thin proxy for the self-service sign-up flow: browser -> this route -> Laravel `/api/signup/{step}`.
 *
 * Sign-up happens before a session exists, so the backend is always the configured default (never a
 * client-supplied `x-laravel-base-url`) and each step's body is validated here before it is relayed.
 * All state (the OTP, the "verified" flag, the replay guard) lives in Laravel.
 */

// Per-client ceilings in this process; Laravel enforces the real per-mobile limits.
const LIMITS: Record<SignupStep, { limit: number; windowMs: number }> = {
  start: { limit: 10, windowMs: 15 * 60_000 },
  verify: { limit: 30, windowMs: 15 * 60_000 },
  resend: { limit: 10, windowMs: 15 * 60_000 },
  complete: { limit: 10, windowMs: 15 * 60_000 },
};

const UNAVAILABLE = 'Sign-up is unavailable right now. Try again later.';

function fail(message: string, status: number) {
  return NextResponse.json({ success: false, message }, { status });
}

export async function POST(request: NextRequest, context: { params: Promise<{ step: string }> }) {
  const { step } = await context.params;
  if (!isSignupStep(step)) return fail('Not found.', 404);

  const limited = rateLimit(request, `signup-${step}`, LIMITS[step]);
  if (limited) return limited;

  const baseUrl = defaultBackendBaseUrl();
  if (!baseUrl) return fail(UNAVAILABLE, 503);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail('Invalid request.', 400);
  }

  const parsed = SIGNUP_SCHEMAS[step].safeParse(raw);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || 'Check the details and try again.', 400);
  }

  try {
    const response = await fetch(`${baseUrl}/api/signup/${step}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed.data),
      cache: 'no-store',
      redirect: 'manual',
    });

    let payload: unknown;
    try {
      payload = JSON.parse(await response.text());
    } catch {
      // Never forward upstream HTML or a PHP trace to the browser.
      return fail(UNAVAILABLE, 502);
    }
    if (!payload || typeof payload !== 'object') return fail(UNAVAILABLE, 502);

    const body = payload as { success?: unknown; message?: unknown; data?: unknown };
    const message = typeof body.message === 'string' && body.message ? body.message : 'Something went wrong. Try again.';

    if (response.ok && body.success === true) {
      return NextResponse.json({ success: true, message, data: body.data ?? {} });
    }

    // The signup controller marks its own failures `success: false` with a message written for users.
    // Anything else (a framework error page, a debug payload) is replaced with a safe message.
    if (body.success === false && response.status >= 400) return fail(message, response.status);
    return fail(UNAVAILABLE, 502);
  } catch {
    return fail('We could not reach the server. Check your connection and try again.', 502);
  }
}
