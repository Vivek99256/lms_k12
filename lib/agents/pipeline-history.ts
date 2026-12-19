import type { ToolSession } from './executors';
import { PIPELINE_RUN_MODULES } from './pipeline-modules';
import type { AgentRun } from './types';

export { PIPELINE_RUN_MODULES };

/**
 * The run log of a module whose agents form a sequential backend pipeline (Users, Attendance, Fees, Time Table).
 *
 * The browser-side run store only ever sees steps that a browser drove; a cycle the background worker ran, or one
 * started on another machine, never reached it. So for these modules the Run Log, Dashboard and Analysis are built
 * from the backend's own execution records, which every runner writes and which are filtered to the caller's
 * institute on the server from the signed-in token. Nothing here invents a field: every value below is a stored column
 * or a stored number, and a cycle that is executing right now is reported as `running` from the backend's own lease.
 *
 * SERVER ONLY.
 */

interface BackendStep {
  pipeline_run_id: string | null;
  run_reference?: string;
  step: number;
  agent_id: string;
  agent_name: string;
  status: 'success' | 'failure';
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number;
  started_by: { id: number | null; name: string | null };
  academic_year: number | null;
  records: { fetched: number; processed: number; produced: number } | null;
  metrics: Array<{ label: string; value: string | number }>;
  findings: string[];
  sources: string[];
  gate: { name: string | null; score: number | null; status: string | null; passed_checks: number | null; total_checks: number | null } | null;
  error: string | null;
  received: string | null;
  tables: Array<{ title: string; total: number }>;
  graph_queries: number;
}

interface BackendFinal {
  pipeline_run_id: string | null;
  generated_at: string;
  status: string;
  headline: string | null;
  next_action: string | null;
  severity: Record<string, number> | null;
  report: Record<string, unknown> | null;
  recommendations: number;
  unresolved: number;
}

interface BackendHistory {
  agents: Array<{ order: number; agent_id: string; name: string }>;
  steps: BackendStep[];
  finals: BackendFinal[];
  running?: { pipeline_run_id: string | null; step: number; agent_id: string | null; agent_name: string | null; since: string | null; activity?: string | null } | null;
}

/** `2026-11-30 12:09:10` (server local time) -> ISO, the way every other run's timestamps are written. */
function iso(v: string | null): string {
  if (!v) return new Date(0).toISOString();
  const d = new Date(v.replace(' ', 'T'));

  return Number.isNaN(d.getTime()) ? v : d.toISOString();
}

/**
 * Where the AI endpoints live. The ERP host the sign-in came from (erp.triz.co.in) does not serve `/api/ai`, so — exactly as the
 * pipeline proxy does — a session base URL pointing there is not used. The caller's own token is still what authorises the read.
 */
function aiBaseUrl(sessionBase: string | undefined): string {
  const candidate = (sessionBase || '').trim().replace(/\/$/, '');
  const env = (process.env.NEXT_PUBLIC_AI_BASE_URL || '').trim().replace(/\/$/, '');
  const isLocalHost = (url: string) => url.includes('localhost') || url.includes('127.0.0.1');
  if (candidate && !candidate.includes('erp.triz.co.in') && (!env || !isLocalHost(candidate))) return candidate;
  if (env && !isLocalHost(env) && !env.includes('erp.triz.co.in')) return env;
  if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_APP_ENV === 'development') {
    const dev = (process.env.NEXT_PUBLIC_API_BASE_URL_DEV || '').trim().replace(/\/$/, '');
    if (dev) return dev;
  }

  return 'https://dev.triz.co.in';
}

export async function fetchPipelineRuns(module: string, session: ToolSession | undefined, tenantId: string, limit = 300): Promise<AgentRun[]> {
  const segment = PIPELINE_RUN_MODULES[module];
  if (!segment) return [];
  if (!session?.token) {
    throw new Error('The run history of this module is read from the server and needs your signed-in session. Sign in again and retry.');
  }

  const res = await fetch(`${aiBaseUrl(session.baseUrl)}/api/ai/${segment}/agent/history?limit=${Math.min(Math.max(limit, 1), 500)}`, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${session.token}`,
      ...(session.instituteId ? { 'X-MCP-Institute-Id': session.instituteId } : {}),
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(45000),
  });
  const json = (await res.json().catch(() => null)) as { success?: boolean; message?: string; data?: BackendHistory } | null;
  if (!res.ok || !json?.data) {
    throw new Error(`The ${module} run history could not be loaded from the server (${json?.message || res.status}).`);
  }

  const { steps, finals, agents, running } = json.data;
  const finalByRun = new Map(finals.map((f) => [f.pipeline_run_id ?? '', f]));
  const total = agents.length;

  const runs = steps.map((s): AgentRun => {
    const runKey = (s.pipeline_run_id ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    const final = s.step === total ? finalByRun.get(s.pipeline_run_id ?? '') : undefined;
    const rec = s.records ?? { fetched: 0, processed: 0, produced: 0 };
    const gate = s.gate?.score != null ? ` · gate ${s.gate.score}%` : '';
    const lead = s.findings[0] ? ` ${s.findings[0]}` : '';
    const message =
      s.status === 'success'
        ? `Read ${rec.fetched.toLocaleString()}, processed ${rec.processed.toLocaleString()}, produced ${rec.produced.toLocaleString()}${gate}.${lead}`
        : `Stopped${s.gate?.score != null ? ` at its quality gate (${s.gate.score}%)` : ''}: ${s.error ?? 'a check did not pass'}`;

    return {
      // A stored run reference is the real run id where the backend keeps one per step (Fees); otherwise cycle + step.
      id: s.run_reference ?? `run_${runKey}_${s.step}`,
      agent_id: s.agent_id,
      agent_name: s.agent_name,
      module,
      tenant_id: tenantId,
      started_at: iso(s.started_at),
      finished_at: iso(s.finished_at),
      duration_ms: s.duration_ms,
      acting_user_id: s.started_by.id ? String(s.started_by.id) : '0',
      acting_user_name: s.started_by.name ?? '',
      acting_profile_id: '',
      acting_profile_name: '',
      trigger: 'pipeline',
      input: {
        tool: `${segment} pipeline · step ${s.step} of ${total}`,
        arguments: { pipeline_run_id: s.pipeline_run_id, academic_year: s.academic_year, ...(s.received ? { received_from_previous_agent: s.received } : {}) },
      },
      output: {
        message,
        pipeline_step: s.step,
        pipeline_run_id: s.pipeline_run_id,
        records: rec,
        gate: s.gate,
        metrics: s.metrics,
        findings: s.findings,
        tables_read: s.sources,
        result_tables: s.tables,
        graph_queries: s.graph_queries,
        ...(final ? { final: { headline: final.headline, next_action: final.next_action, severity: final.severity, report: final.report, recommendations: final.recommendations, unresolved: final.unresolved } } : {}),
      },
      tools_used: [],
      status: s.status === 'success' ? 'success' : 'failure',
      error: s.status === 'success' ? null : s.error ?? 'A quality gate did not pass.',
    };
  });

  // The agent a cycle is on right now: not stored until it finishes, but the backend knows it is running.
  if (running?.agent_id) {
    const since = iso(running.since ?? new Date().toISOString());
    const last = steps.find((s) => s.pipeline_run_id === running.pipeline_run_id) ?? steps[0];
    runs.unshift({
      id: `run_${(running.pipeline_run_id ?? 'live').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}_${running.step}_running`,
      agent_id: running.agent_id,
      agent_name: running.agent_name ?? running.agent_id,
      module,
      tenant_id: tenantId,
      started_at: since,
      finished_at: new Date().toISOString(),
      duration_ms: Math.max(0, Date.now() - new Date(since).getTime()),
      acting_user_id: last?.started_by.id ? String(last.started_by.id) : '0',
      acting_user_name: last?.started_by.name ?? '',
      acting_profile_id: '',
      acting_profile_name: '',
      trigger: 'pipeline',
      input: { tool: `${segment} pipeline · step ${running.step} of ${total}`, arguments: { pipeline_run_id: running.pipeline_run_id } },
      output: { message: running.activity || `Running now — agent ${running.step} of ${total} is working; its records appear here when it finishes.`, pipeline_step: running.step, pipeline_run_id: running.pipeline_run_id },
      tools_used: [],
      status: 'running',
      error: null,
    });
  }

  return runs;
}
