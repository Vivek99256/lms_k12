'use client';

import { asRecord, assertApiSuccess, getApiBaseUrl, readString, type ApiStatusPayload, type FeesSession } from '@/app/fees/_lib/fees-api';

/** Who a dashboard is shaped for. When `people` is false the server sent no named people. */
export type InsightsAudience = { role: string; view: string; label: string; note: string; people: boolean };

/**
 * POST to a module's `…/insights` endpoint straight to Laravel with the login token. School, year and the caller come from the
 * token, never from the body, so the only thing sent is the request type.
 */
export async function postInsights<T extends ApiStatusPayload>(session: FeesSession, path: string, what: string, signal?: AbortSignal): Promise<T> {
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (session.token) headers.set('Authorization', `Bearer ${session.token}`);

  const response = await fetch(`${getApiBaseUrl(session)}${path}`, {
    method: 'POST',
    signal,
    headers,
    cache: 'no-store',
    body: JSON.stringify({ type: 'JSON' }),
  });

  const text = await response.text();
  let payload: T;

  try {
    payload = JSON.parse(text) as T;
  } catch {
    throw new Error(`The ${what} returned an invalid response (${response.headers.get('content-type') || 'unknown content type'}).`);
  }

  if (!response.ok) {
    throw new Error(readString(asRecord(payload).message) || `Couldn't load the ${what}. Try again.`);
  }

  assertApiSuccess(payload, `Couldn't load the ${what}. Try again.`);

  return payload;
}
