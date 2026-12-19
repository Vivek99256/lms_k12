/**
 * Shared proxy helper for AI Model Intelligence routes.
 *
 * Every route here is a thin proxy to the Laravel backend's `/api/ai/model-intelligence/*`
 * endpoints. The upstream host comes from the server's own environment (never the
 * request), the bearer token passes through from the caller, and the tenant is
 * derived from it on Laravel's side. Nothing here decides models, prices, or
 * routing — Laravel does.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { resolveAiBaseUrl } from '@/app/components/utils/api_url';

export interface ProxyOptions {
  path: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  request?: NextRequest;
}

export async function proxyAiModelIntelligence({
  path,
  method = 'GET',
  body,
  request,
}: ProxyOptions) {
  const baseUrl = resolveAiBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      { error: 'The AI API base URL is not configured.', code: 'AI_BASE_URL_NOT_CONFIGURED' },
      { status: 500 }
    );
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
  };

  // Forward the caller's bearer token so Laravel derives the tenant from it.
  if (request) {
    const auth = request.headers.get('authorization');
    if (auth) headers.Authorization = auth;
    const institute = request.headers.get('x-mcp-institute-id');
    if (institute) headers['X-MCP-Institute-Id'] = institute;
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/ai${path}`, {
      method,
      cache: 'no-store',
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Unable to reach the AI model intelligence backend.',
        code: 'AI_UPSTREAM_UNREACHABLE',
      },
      { status: 502 },
    );
  }

  const text = await response.text();
  let payload: unknown;
  try {
    payload = text.trim() ? JSON.parse(text) : null;
  } catch {
    const isMissingRoute = response.status === 404 || response.status === 405 || response.status === 501;
    return NextResponse.json(
      {
        error: isMissingRoute
          ? `Backend endpoint /api/ai${path} is not deployed yet on the connected server.`
          : 'The AI model intelligence API returned a non-JSON response.',
        code: isMissingRoute ? 'AI_ENDPOINT_NOT_DEPLOYED' : 'AI_NON_JSON',
      },
      { status: isMissingRoute ? 404 : 502 }
    );
  }

  return NextResponse.json(payload, { status: response.status });
}
