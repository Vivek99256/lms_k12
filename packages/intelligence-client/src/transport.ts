import { z } from 'zod';
import { IntelligenceError, type IntelligenceErrorCode } from './errors';
import type { ErrorCode, GatewayResult, Product } from './types';

export const DEFAULT_API_PATH = '/api/intelligence/v1';
export const DEFAULT_TIMEOUT_MS = 30_000;

type MaybePromise<T> = T | Promise<T>;
type Resolvable<T> = T | (() => MaybePromise<T>);

export interface IntelligenceClientConfig {
  /**
   * Origin of the backend that hosts the gateway, e.g. the value your environment
   * resolves for the Laravel app. There is deliberately no default: a product must
   * say where the gateway is, so a staging build can never reach production by
   * accident.
   */
  baseUrl: Resolvable<string | null | undefined>;
  product: Product;
  /** Default tenant for calls that do not name one. K-12 uses the institute id. */
  tenantId?: Resolvable<string | number | null | undefined>;
  /** Bearer token: a user JWT (K-12) or a product service token. Never logged or put in an error. */
  token: Resolvable<string | null | undefined>;
  /**
   * If given, the resolved base URL must have one of these origins. Mirrors the
   * app's `TRUSTED_BACKEND_ORIGINS` rule, so a value taken from a session or a
   * query string cannot send the token somewhere else.
   */
  allowedOrigins?: readonly string[];
  /**
   * Same purpose as `allowedOrigins`, for rules a list cannot express (wildcard
   * hosts). Both must pass when both are given.
   */
  isTrustedOrigin?: (origin: string) => boolean;
  /** Path of the gateway under the origin. Default `/api/intelligence/v1`. */
  apiPath?: string;
  /** Per-request timeout. Default 30 s. `0` disables it. */
  timeoutMs?: number;
  /** For tests and non-browser runtimes. Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Trace id source. Defaults to `crypto.randomUUID()`. */
  newTraceId?: () => string;
}

export interface RequestSpec {
  method: 'GET' | 'POST';
  path: string;
  query?: Record<string, string | undefined>;
  body?: unknown;
  traceId?: string;
  /** Tenant for body-less calls; sent as `X-Tenant-Id`. */
  tenantId?: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface RawResult<T> extends GatewayResult<T> {
  status: number;
  headers: Headers;
}

const envelopeSchema = z.looseObject({
  success: z.boolean(),
  message: z.string().optional(),
  code: z.string().optional(),
  trace_id: z.string().optional(),
  errors: z.record(z.string(), z.unknown()).nullish(),
  data: z.unknown().optional(),
});

const ERROR_CODES: readonly ErrorCode[] = [
  'invalid_request',
  'unauthenticated',
  'forbidden',
  'tenant_mismatch',
  'product_mismatch',
  'not_found',
  'conflict',
  'validation_failed',
  'rate_limited',
  'quota_exceeded',
  'engine_unavailable',
  'provider_unavailable',
  'internal_error',
];

const SAFE_MESSAGES: Record<IntelligenceErrorCode, string> = {
  invalid_request: 'The request was not understood.',
  unauthenticated: 'You are not signed in to the intelligence service.',
  forbidden: 'You do not have access to this.',
  tenant_mismatch: 'This request is not allowed for the selected school.',
  product_mismatch: 'This request is not allowed for this product.',
  not_found: 'That item was not found.',
  conflict: 'This conflicts with an earlier request.',
  validation_failed: 'Some details are not valid.',
  rate_limited: 'Too many requests. Try again shortly.',
  quota_exceeded: 'The usage limit for this service has been reached.',
  engine_unavailable: 'The intelligence service is unavailable. Try again shortly.',
  provider_unavailable: 'The AI provider is unavailable. Try again shortly.',
  internal_error: 'Something went wrong. Try again shortly.',
  network_error: 'Could not reach the intelligence service.',
  timeout: 'The intelligence service took too long to answer.',
  aborted: 'The request was cancelled.',
  invalid_response: 'The intelligence service sent an answer this app could not read.',
  not_configured: 'The intelligence service is not configured.',
};

function codeFromStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return 'invalid_request';
    case 401:
      return 'unauthenticated';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 422:
      return 'validation_failed';
    case 429:
      return 'rate_limited';
    case 502:
    case 503:
    case 504:
      return 'engine_unavailable';
    default:
      return 'internal_error';
  }
}

function isErrorCode(value: string | undefined): value is ErrorCode {
  return value !== undefined && (ERROR_CODES as readonly string[]).includes(value);
}

async function resolve<T>(value: Resolvable<T>): Promise<T> {
  return typeof value === 'function' ? (value as () => MaybePromise<T>)() : value;
}

function randomTraceId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  // Last resort for runtimes without Web Crypto. Only a correlation id, not a secret.
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function retryAfter(headers: Headers): number | null {
  const raw = headers.get('Retry-After');
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : null;
}

/**
 * The single HTTP path of this package. Every endpoint goes through `send`, so
 * auth, tracing, timeouts and error mapping exist exactly once.
 */
export class Transport {
  constructor(private readonly config: IntelligenceClientConfig) {}

  get product(): Product {
    return this.config.product;
  }

  newTraceId(): string {
    return (this.config.newTraceId ?? randomTraceId)();
  }

  async defaultTenantId(): Promise<string | null> {
    const value = this.config.tenantId === undefined ? null : await resolve(this.config.tenantId);
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    return text === '' ? null : text;
  }

  private async resolveBase(): Promise<string> {
    const raw = ((await resolve(this.config.baseUrl)) ?? '').trim();
    if (!raw) throw new IntelligenceError({ code: 'not_configured', message: SAFE_MESSAGES.not_configured });

    let origin: string;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('protocol');
      origin = parsed.origin;
    } catch {
      throw new IntelligenceError({ code: 'not_configured', message: SAFE_MESSAGES.not_configured });
    }

    const allowed = this.config.allowedOrigins;
    if (allowed && !allowed.map((item) => item.replace(/\/+$/, '')).includes(origin)) {
      throw new IntelligenceError({ code: 'not_configured', message: SAFE_MESSAGES.not_configured });
    }

    if (this.config.isTrustedOrigin && !this.config.isTrustedOrigin(origin)) {
      throw new IntelligenceError({ code: 'not_configured', message: SAFE_MESSAGES.not_configured });
    }

    const apiPath = (this.config.apiPath ?? DEFAULT_API_PATH).replace(/\/+$/, '');
    return `${origin}${apiPath}`;
  }

  async send<T>(spec: RequestSpec): Promise<RawResult<T>> {
    const base = await this.resolveBase();
    const token = (await resolve(this.config.token)) ?? '';
    const traceId = spec.traceId ?? this.newTraceId();

    const url = new URL(`${base}${spec.path}`);
    for (const [key, value] of Object.entries(spec.query ?? {})) {
      if (value !== undefined && value !== '') url.searchParams.set(key, value);
    }

    const headers: Record<string, string> = { Accept: 'application/json', 'X-Trace-Id': traceId };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (spec.body !== undefined) headers['Content-Type'] = 'application/json';
    if (spec.tenantId) headers['X-Tenant-Id'] = spec.tenantId;
    if (spec.idempotencyKey) headers['Idempotency-Key'] = spec.idempotencyKey;

    const controller = new AbortController();
    let timedOut = false;
    const timeoutMs = this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const timer = timeoutMs > 0 ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs) : null;
    const onCallerAbort = () => controller.abort();
    if (spec.signal) {
      if (spec.signal.aborted) controller.abort();
      else spec.signal.addEventListener('abort', onCallerAbort, { once: true });
    }

    const doFetch = this.config.fetch ?? globalThis.fetch;
    let response: Response;
    let text: string;
    try {
      response = await doFetch(url.toString(), {
        method: spec.method,
        headers,
        body: spec.body === undefined ? undefined : JSON.stringify(spec.body),
        cache: 'no-store',
        signal: controller.signal,
      });
      text = await response.text();
    } catch {
      // Never forward the runtime's message: it can include the URL and, on some
      // runtimes, request details.
      if (timedOut) throw new IntelligenceError({ code: 'timeout', message: SAFE_MESSAGES.timeout, traceId });
      if (spec.signal?.aborted) throw new IntelligenceError({ code: 'aborted', message: SAFE_MESSAGES.aborted, traceId });
      throw new IntelligenceError({ code: 'network_error', message: SAFE_MESSAGES.network_error, traceId });
    } finally {
      if (timer) clearTimeout(timer);
      spec.signal?.removeEventListener('abort', onCallerAbort);
    }

    return this.interpret<T>(response, text, traceId);
  }

  private interpret<T>(response: Response, text: string, sentTraceId: string): RawResult<T> {
    const status = response.status;
    let parsed: unknown = null;
    try {
      parsed = text.trim() === '' ? null : JSON.parse(text);
    } catch {
      parsed = null;
    }
    const envelope = envelopeSchema.safeParse(parsed);
    const traceId = (envelope.success ? envelope.data.trace_id : undefined)
      ?? response.headers.get('X-Trace-Id')
      ?? sentTraceId;

    if (!envelope.success) {
      // An HTML error page, a proxy timeout, an empty body. Say so without echoing it.
      const code: IntelligenceErrorCode = response.ok ? 'invalid_response' : codeFromStatus(status);
      throw new IntelligenceError({
        code,
        message: SAFE_MESSAGES[code],
        status,
        traceId,
        retryAfterSeconds: retryAfter(response.headers),
      });
    }

    const body = envelope.data;
    if (!response.ok || !body.success) {
      const code: ErrorCode = isErrorCode(body.code) ? body.code : codeFromStatus(status);
      throw new IntelligenceError({
        code,
        message: body.message && body.message.trim() !== '' ? body.message : SAFE_MESSAGES[code],
        status,
        traceId,
        fieldErrors: body.errors ?? null,
        retryAfterSeconds: retryAfter(response.headers),
      });
    }

    if (body.data === undefined || body.data === null) {
      throw new IntelligenceError({
        code: 'invalid_response',
        message: SAFE_MESSAGES.invalid_response,
        status,
        traceId,
      });
    }

    return {
      data: body.data as T,
      message: body.message ?? '',
      traceId,
      status,
      headers: response.headers,
    };
  }
}
