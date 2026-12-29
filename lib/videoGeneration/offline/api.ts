import { API_BASE_URL } from '@/app/components/utils/api_url';
import { buildSessionContext } from '@/lib/erp-client';
import { planSchema, sourceDataSchema, type ImageDetails, type OfflinePlan, type OfflineSourceData, type PlanOptions } from './types';

/** Calls to the offline video routes. Errors carry the server's own safe sentence, never a raw exception. */

interface Envelope {
  status_code?: number;
  message?: string;
  data?: unknown;
}

const BASE = () => `${API_BASE_URL}/api/lms/video-generation/offline`;

function authorisation(): Record<string, string> {
  const { token } = buildSessionContext();
  if (!token) throw new Error('Session expired. Sign in again to continue.');
  return { Accept: 'application/json', Authorization: `Bearer ${token}` };
}

async function read(res: Response, failure: string): Promise<unknown> {
  const raw = (await res.json().catch(() => ({}))) as Envelope;
  if (!res.ok || Number(raw.status_code) !== 1) {
    throw new Error(raw.message || `${failure} (${res.status}).`);
  }
  return raw.data;
}

/** When the server cannot be reached `fetch` rejects with the browser's own wording; a teacher gets a plain sentence instead. */
async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
}

const chapterPath = (chapterId: string) => {
  if (!/^\d+$/.test(chapterId)) throw new Error('Select a saved chapter first.');
  return `${BASE()}/chapters/${chapterId}`;
};

/** One permission for each action, granted separately by the school. */
export const OFFLINE_ABILITIES = ['viewSource', 'viewPlans', 'create', 'edit', 'submit', 'validate', 'requestChanges', 'approve', 'archive', 'configure'] as const;

export type OfflineCan = Record<(typeof OFFLINE_ABILITIES)[number], boolean>;

export const abilities = (given: Record<string, unknown> | undefined): OfflineCan =>
  Object.fromEntries(OFFLINE_ABILITIES.map((name) => [name, given?.[name] === true])) as OfflineCan;

export interface OfflineStatus {
  enabled: boolean;
  draftsInstalled: boolean;
  can: OfflineCan;
}

const OFF: OfflineStatus = { enabled: false, draftsInstalled: false, can: abilities(undefined) };

/** Whether this server offers offline mode to this user, and what they may do. Any failure means "no", so the AI screen is never affected. */
export async function fetchOfflineStatus(signal?: AbortSignal): Promise<OfflineStatus> {
  try {
    const data = (await read(await send(`${BASE()}/status`, { headers: authorisation(), signal }), 'Status check failed')) as
      { enabled?: unknown; drafts_installed?: unknown; can?: Record<string, unknown> } | undefined;
    if (data?.enabled !== true) return OFF;
    return { enabled: true, draftsInstalled: data.drafts_installed === true, can: abilities(data.can) };
  } catch {
    return OFF;
  }
}

/** A GET, or a JSON POST when there is a body, to a path under the offline routes. */
export async function request(path: string, failure: string, body?: object, signal?: AbortSignal): Promise<unknown> {
  const init: RequestInit = body
    ? { method: 'POST', headers: { ...authorisation(), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }
    : { headers: authorisation(), signal, cache: 'no-store' };
  return read(await send(`${BASE()}/${path}`, init), failure);
}

/** A file made from a JSON POST under the offline routes. A refusal carries the server's own sentence. */
export async function offlinePostBlob(path: string, failure: string, body: object): Promise<Blob> {
  const res = await send(`${BASE()}/${path}`, { method: 'POST', headers: { ...authorisation(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) await read(res, failure);
  return res.blob();
}

/** A private file under the offline routes, fetched with the session token. */
export async function offlineBlob(path: string, failure: string, signal?: AbortSignal): Promise<Blob> {
  const res = await send(`${BASE()}/${path}`, { headers: authorisation(), signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`${failure} (${res.status}).`);
  return res.blob();
}

/** The chapter's source data: `data` checked for the screen, `raw` exactly as the server sent it (for copy and download). */
export async function fetchOfflineSource(chapterId: string, signal?: AbortSignal): Promise<{ data: OfflineSourceData; raw: unknown }> {
  const raw = await read(await send(`${chapterPath(chapterId)}/source`, { headers: authorisation(), signal, cache: 'no-store' }), "Couldn't load the source data");
  const parsed = sourceDataSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('The server sent source data this screen cannot read. Refresh the page; if it continues, tell your administrator.');
  }
  return { data: parsed.data, raw };
}

/** A draft plan made on the server from the chapter's source data. Nothing is stored; `confirmed` includes held-back concepts in this preview only. */
export async function fetchOfflinePlan(chapterId: string, options: PlanOptions, confirmed: number[], signal?: AbortSignal): Promise<{ plan: OfflinePlan; raw: unknown }> {
  const query = new URLSearchParams({ language: options.language, length: options.length });
  if (options.length === 'custom') query.set('minutes', options.minutes);
  for (const id of confirmed) query.append('confirm[]', String(id));
  const raw = await read(await send(`${chapterPath(chapterId)}/plan?${query}`, { headers: authorisation(), signal, cache: 'no-store' }), "Couldn't make the plan");
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('The server sent a plan this screen cannot read. Refresh the page; if it continues, tell your administrator.');
  }
  return { plan: parsed.data, raw };
}

export async function uploadOfflineImage(chapterId: string, file: File, details: ImageDetails): Promise<void> {
  const body = new FormData();
  body.set('image', file);
  body.set('title', details.title);
  body.set('caption', details.caption);
  body.set('credit', details.credit);
  body.set('rights_confirmed', details.rightsConfirmed ? '1' : '0');
  await read(await send(`${chapterPath(chapterId)}/images`, { method: 'POST', headers: authorisation(), body }), "Couldn't add the picture");
}

export async function deleteOfflineImage(chapterId: string, imageId: string): Promise<void> {
  const url = `${chapterPath(chapterId)}/images/${encodeURIComponent(imageId)}/delete`;
  await read(await send(url, { method: 'POST', headers: authorisation() }), "Couldn't delete the picture");
}

/** An uploaded picture is private: it is fetched with the session token and shown from memory. */
export async function fetchOfflineImage(chapterId: string, imageId: string, signal?: AbortSignal): Promise<Blob> {
  const res = await send(`${chapterPath(chapterId)}/images/${encodeURIComponent(imageId)}`, { headers: authorisation(), signal });
  if (!res.ok) throw new Error(`Couldn't load the picture (${res.status}).`);
  return res.blob();
}
