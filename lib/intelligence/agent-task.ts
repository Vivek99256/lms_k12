/**
 * Client for the universal task agent, `/api/ai/agent`.
 *
 * A task moves on a few steps per `continue` call, so long work never times out. Every change waits for `decide`.
 */

import { resolveAiBaseUrl } from '@/app/components/utils/api_url';
import type { IntelligenceContext } from '@/lib/intelligence/client';

export interface AgentTask {
  id: string;
  status: 'working' | 'need_info' | 'needs_approval' | 'done' | 'cannot' | 'paused';
  requirement: string;
  log: { text: string; ok: boolean }[];
  questions: string[];
  answer: string;
  changed: number;
  verified: boolean;
  check: { ok: boolean; problems: string[] } | null;
  feedback: { right: boolean; note: string } | null;
  usage: { ai_calls: number; seconds: number; about_tokens: number } | null;
  /** Records exactly as the application returned them: these figures are never written by the model. */
  tables: { title: string; source: string; total: number; columns: string[]; rows: string[][] }[];
  pending: { key: string; tool: string; say: string; values: Record<string, unknown>; preview: unknown } | null;
}

async function call(context: IntelligenceContext, path: string, body: Record<string, unknown>): Promise<AgentTask> {
  const baseUrl = resolveAiBaseUrl(context.baseUrl);
  if (!baseUrl) throw new Error('The AI service address is not configured.');
  const response = await fetch(`${baseUrl}/api/ai/agent${path}`, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(context.token ? { Authorization: `Bearer ${context.token}` } : {}),
      ...(context.instituteId ? { 'X-MCP-Institute-Id': String(context.instituteId) } : {}),
    },
    body: JSON.stringify({
      ...body,
      meta: {
        ...(context.instituteId ? { institute_id: Number(context.instituteId) } : {}),
        ...(context.academicYear ? { academic_year: Number(context.academicYear) } : {}),
      },
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.success === false) {
    throw new Error(payload?.message || `The request failed (${response.status}).`);
  }
  return payload.data as AgentTask;
}

export const startAgentTask = (c: IntelligenceContext, requirement: string) => call(c, '', { requirement });
export const stepAgentTask = (
  c: IntelligenceContext,
  id: string,
  step: 'continue' | 'answer' | 'decide' | 'resume' | 'feedback',
  body: Record<string, unknown> = {},
) => call(c, `/${encodeURIComponent(id)}/${step}`, body);

export interface AgentTool {
  name: string;
  description: string;
  writes: boolean;
}

/** What this person's agent can use, straight from the server. */
export async function listAgentTools(context: IntelligenceContext): Promise<AgentTool[]> {
  const baseUrl = resolveAiBaseUrl(context.baseUrl);
  if (!baseUrl) return [];
  const response = await fetch(`${baseUrl}/api/ai/agent/tools`, {
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(context.token ? { Authorization: `Bearer ${context.token}` } : {}),
      ...(context.instituteId ? { 'X-MCP-Institute-Id': String(context.instituteId) } : {}),
    },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.success === false) {
    throw new Error(payload?.message || `The request failed (${response.status}).`);
  }
  return (payload.data?.tools ?? []) as AgentTool[];
}
