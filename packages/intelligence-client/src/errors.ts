import type { ErrorCode } from './types';

/**
 * Codes the gateway never sends: the SDK raises them itself when the call did not
 * produce a usable gateway answer. Kept apart from `ErrorCode` so a `switch` over the
 * contract's codes stays exhaustive against the OpenAPI file.
 */
export type ClientErrorCode = 'network_error' | 'timeout' | 'aborted' | 'invalid_response' | 'not_configured';

export type IntelligenceErrorCode = ErrorCode | ClientErrorCode;

export interface IntelligenceErrorInit {
  code: IntelligenceErrorCode;
  message: string;
  status?: number;
  traceId?: string;
  fieldErrors?: Record<string, unknown> | null;
  retryAfterSeconds?: number | null;
}

/**
 * The one error this package throws.
 *
 * `message` is the gateway's own safe sentence, or a fixed one for client-side
 * failures — it is fit to show a user. It never carries a response body, a URL with a
 * query string, or a token, so it is also safe to log. `traceId` is what support needs
 * to find the call on the server.
 */
export class IntelligenceError extends Error {
  readonly code: IntelligenceErrorCode;
  /** HTTP status, or 0 when no response arrived. */
  readonly status: number;
  readonly traceId: string | null;
  /** Field-level validation messages keyed by field name (422 only). */
  readonly fieldErrors: Record<string, unknown> | null;
  readonly retryAfterSeconds: number | null;

  constructor(init: IntelligenceErrorInit) {
    super(init.message);
    this.name = 'IntelligenceError';
    this.code = init.code;
    this.status = init.status ?? 0;
    this.traceId = init.traceId ?? null;
    this.fieldErrors = init.fieldErrors ?? null;
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }

  /**
   * Whether repeating the same request later can succeed.
   *
   * Throttling and an unavailable engine or provider pass; so does a dropped
   * connection or a timeout. A validation, permission or conflict answer will give
   * the same result again, so it does not.
   */
  get retryable(): boolean {
    switch (this.code) {
      case 'rate_limited':
      case 'engine_unavailable':
      case 'provider_unavailable':
      case 'network_error':
      case 'timeout':
        return true;
      default:
        return false;
    }
  }
}

export function isIntelligenceError(value: unknown): value is IntelligenceError {
  return value instanceof IntelligenceError;
}
