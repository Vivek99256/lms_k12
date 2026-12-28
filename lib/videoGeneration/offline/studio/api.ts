import { z } from 'zod';
import { request } from '../api';
import type { PlanOptions } from '../types';
import { builderOptionsSchema, draftDetailSchema, draftSummarySchema, settingsSchema, versionSchema, type BuilderOptions, type DraftDetail, type DraftScene, type DraftSummary, type DraftVersion, type ReviewSettings } from './types';

/** Calls of the offline scene builder. A refused save keeps the server's sentence, which says why. */

const id = (value: string | number) => {
  if (!/^\d+$/.test(String(value))) throw new Error('That draft cannot be opened.');
  return String(value);
};

async function parsed<T>(schema: z.ZodType<T>, path: string, failure: string, body?: object, signal?: AbortSignal): Promise<T> {
  const result = schema.safeParse(await request(path, failure, body, signal));
  if (!result.success) throw new Error('The server sent data this screen cannot read. Refresh the page; if it continues, tell your administrator.');
  return result.data;
}

export const listDrafts = (chapterId: string, archived: boolean, signal?: AbortSignal): Promise<DraftSummary[]> =>
  parsed(z.array(draftSummarySchema), `chapters/${id(chapterId)}/drafts${archived ? '?archived=1' : ''}`, "Couldn't list the drafts", undefined, signal);

export function createDraft(chapterId: string, mode: 'auto' | 'blank', title: string, options: PlanOptions): Promise<DraftDetail> {
  const body = { mode, title, ...(mode === 'auto' ? { language: options.language, length: options.length, ...(options.length === 'custom' ? { minutes: Number(options.minutes) } : {}) } : {}) };
  return parsed(draftDetailSchema, `chapters/${id(chapterId)}/drafts`, "Couldn't create the draft", body);
}

export const openDraft = (draftId: number, signal?: AbortSignal): Promise<DraftDetail> =>
  parsed(draftDetailSchema, `drafts/${id(draftId)}`, "Couldn't open the draft", undefined, signal);

export const saveDraft = (draftId: number, revision: number, title: string, scenes: DraftScene[], summary: string): Promise<DraftDetail> =>
  parsed(draftDetailSchema, `drafts/${id(draftId)}`, "Couldn't save the draft", { revision, title, scenes, change_summary: summary });

export type DraftAction = 'rename' | 'duplicate' | 'archive' | 'unarchive' | 'validate' | 'submit' | 'acknowledge' | 'approve' | 'request-changes';

export const draftAction = (draftId: number, action: DraftAction, body: { revision: number; title?: string; comment?: string; key?: string; reason?: string }): Promise<DraftDetail> =>
  parsed(draftDetailSchema, `drafts/${id(draftId)}/${action}`, "Couldn't complete that", body);

export const fetchReviewSettings = (signal?: AbortSignal): Promise<ReviewSettings> =>
  parsed(settingsSchema, 'settings', "Couldn't load the review settings", undefined, signal);

export const saveReviewSettings = (allow: boolean, reason: string): Promise<ReviewSettings> =>
  parsed(settingsSchema, 'settings', "Couldn't save the review settings", { allow_self_approval: allow, reason });

export const listVersions = (draftId: number, signal?: AbortSignal): Promise<DraftVersion[]> =>
  parsed(z.array(versionSchema), `drafts/${id(draftId)}/versions`, "Couldn't load the version history", undefined, signal);

export const restoreVersion = (draftId: number, number: number, revision: number): Promise<DraftDetail> =>
  parsed(draftDetailSchema, `drafts/${id(draftId)}/versions/${id(number)}/restore`, "Couldn't restore that version", { revision });

export const fetchBuilderOptions = (chapterId: string, signal?: AbortSignal): Promise<BuilderOptions> =>
  parsed(builderOptionsSchema, `chapters/${id(chapterId)}/builder`, "Couldn't load the builder options", undefined, signal);
