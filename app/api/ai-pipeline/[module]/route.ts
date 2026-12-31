import { type NextRequest, NextResponse } from 'next/server';
import { PIPELINE_RUN_MODULES } from '@/lib/agents/pipeline-modules';
import { getAgentStore } from '@/lib/agents/store';
import { readRequestSession } from '@/lib/agents/acting-user';
import { ensureClockSafeMcpToken } from '@/lib/security/session-token';
import { resolveBackendBaseUrl } from '@/lib/security/trusted-backend';

/**
 * Proxy for the Users and Attendance sequential agent pipelines
 * (`/api/ai/{users|attendance}/agent/*`).
 *
 * Same transport as the Fees proxy: the browser's bearer token is forwarded untouched and the
 * backend resolves tenant and caller from it — the browser can name neither. After a step runs,
 * it is appended to the Agent Management run store so the Run Log and Analysis tabs show it
 * beside every other agent run.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Backend module -> the module key the Agent Management console filters on. */
const MODULES: Record<string, { agentModule: string; label: string }> = {
  users: { agentModule: 'user', label: 'Users' },
  attendance: { agentModule: 'attendance', label: 'Attendance' },
  fees: { agentModule: 'fees', label: 'Fees' },
  exam: { agentModule: 'exam', label: 'Exam' },
  exam_assessment: { agentModule: 'exam_assessment', label: 'Exam & Assessment' },
  timetable: { agentModule: 'timetable', label: 'Time Table' },
  admission: { agentModule: 'admissions', label: 'Admission' },
  transport: { agentModule: 'transportation', label: 'Transport' },
  inventory: { agentModule: 'inventory', label: 'Inventory' },
};

/** Backend route segment per module: Fees and Exam keep their older bespoke routes at /fees/agent and /exam-assessment/agent. */
const BACKEND_SEGMENT: Record<string, string> = { fees: 'fees-flow', exam: 'exam-flow', exam_assessment: 'exam-assessment-flow', admission: 'admission-flow', transport: 'transport-flow', inventory: 'inventory-flow' };

function untrustedBackendBaseUrl(request: NextRequest): string {
  const reqHost = request.headers.get('x-laravel-base-url') || request.headers.get('x-backend-url');
  const env = (process.env.NEXT_PUBLIC_AI_BASE_URL || '').trim().replace(/\/$/, '');
  const isLocalHost = (url: string) => url.includes('localhost') || url.includes('127.0.0.1');
  if (reqHost && !reqHost.includes('erp.triz.co.in') && (!env || !isLocalHost(reqHost))) {
    return reqHost.trim().replace(/\/$/, '');
  }
  if (env && !isLocalHost(env) && !env.includes('erp.triz.co.in')) return env;
  if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_APP_ENV === 'development') {
    const dev = (process.env.NEXT_PUBLIC_API_BASE_URL_DEV || '').trim().replace(/\/$/, '');
    if (dev) return dev;
  }
  return 'https://dev.triz.co.in';
}

// The host above comes from a caller-controlled header and the caller's own login token is relayed to it, so only a
// backend this deployment is configured for is ever used (lib/security/trusted-backend.ts).
function backendBaseUrl(request: NextRequest): string {
  return resolveBackendBaseUrl(untrustedBackendBaseUrl(request), 'https://dev.triz.co.in');
}

async function forward(request: NextRequest, module: string, path: string, method: 'GET' | 'POST', body?: unknown) {
  const instituteId = request.headers.get('x-mcp-institute-id') || request.headers.get('x-sub-institute-id') || '';
  const incoming = request.headers.get('authorization')?.trim() || request.headers.get('x-laravel-token')?.trim();
  const url = `${backendBaseUrl(request)}/api/ai/${BACKEND_SEGMENT[module] ?? module}/agent/${path}`;

  // Only a genuine, signature-verified session is forwarded. There is no institute default and no replacement
  // credential: a request without a valid session is refused here, and the backend decides what that user may do.
  const token = ensureClockSafeMcpToken(incoming);
  if (!token) {
    return { upstream: new Response(null, { status: 401 }), json: { success: false, message: 'Sign in again: this request carries no valid session.' } };
  }

  const isOutputsGet = method === 'GET' && (path === 'outputs' || path.startsWith('outputs?'));
  const timeoutMs = method === 'GET' ? (isOutputsGet ? 90_000 : 60_000) : 280_000;
  const send = (token: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException(`Upstream timed out after ${timeoutMs}ms`, 'TimeoutError')), timeoutMs);
    const onClientAbort = () => controller.abort(request.signal.reason ?? new DOMException('Client aborted request', 'AbortError'));
    if (request.signal.aborted) {
      onClientAbort();
    } else {
      request.signal.addEventListener('abort', onClientAbort, { once: true });
    }
    return fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(instituteId ? { 'X-MCP-Institute-Id': instituteId } : {}),
      },
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => {
      clearTimeout(timer);
      request.signal.removeEventListener('abort', onClientAbort);
    });
  };

  let upstream: Response;
  try {
    upstream = await send(token);
  } catch (err) {
    const isAbortOrTimeout =
      request.signal.aborted ||
      (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError'));
    if (method !== 'GET' || isAbortOrTimeout) throw err;
    await new Promise((resolve) => setTimeout(resolve, 250));
    upstream = await send(token);
  }
  const json = await upstream.json().catch(() => ({ success: false, message: 'Upstream returned invalid JSON' }));
  return { upstream, json };
}

/** An agent step may generate questions with the AI provider: allow it the time. */
export const maxDuration = 300;

type Ctx = { params: Promise<{ module: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const { module } = await params;
  if (!MODULES[module]) return NextResponse.json({ success: false, message: 'Unknown pipeline module' }, { status: 404 });

  try {
    const requested = request.nextUrl.searchParams.get('action');
    const action = requested === 'eso' ? 'eso' : requested === 'outputs' ? 'outputs' : requested === 'run' ? 'run' : requested === 'actions' ? 'actions' : requested === 'queue-state' ? 'queue' : 'state';
    const qs = new URLSearchParams();
    for (const key of ['academic_year', 'limit', 'run_id', 'status']) {
      const v = request.nextUrl.searchParams.get(key);
      if (v) qs.set(key, v);
    }

    const { upstream, json } = await forward(request, module, `${action}${qs.size ? `?${qs}` : ''}`, 'GET');
    return NextResponse.json(json, { status: upstream.status });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    const isAbort = request.signal.aborted || (error instanceof Error && error.name === 'AbortError');
    if (isTimeout) {
      return NextResponse.json(
        { success: false, message: 'The server took too long to respond. Please try again.' },
        { status: 504 },
      );
    }
    if (isAbort) {
      return NextResponse.json(
        { success: false, message: 'Request was canceled.' },
        { status: 499 },
      );
    }
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : 'Proxy failed' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { module } = await params;
  const meta = MODULES[module];
  if (!meta) return NextResponse.json({ success: false, message: 'Unknown pipeline module' }, { status: 404 });

  try {
    const body = await request.json().catch(() => ({}));
    const requested = request.nextUrl.searchParams.get('action');
    const path = requested === 'start' || requested === 'stop' || requested === 'interval' ? requested : requested === 'decide-action' ? 'actions/decide' : requested === 'queue-start' ? 'queue/start' : requested === 'queue-backfill' ? 'queue/backfill' : requested === 'queue-priority' ? 'queue/priority' : requested === 'queue-stop' ? 'queue/stop' : requested === 'queue-approve' ? 'queue/approve' : 'pipeline';
    const { upstream, json } = await forward(request, module, path, 'POST', body);
    if (path !== 'pipeline') return NextResponse.json(json, { status: upstream.status });

    // Same as the Fees proxy: each step the backend ran is also entered in the Agent Management run store, so the
    // Run Log and Analysis tabs show it beside every other agent. The authoritative record stays in ai_audit_logs.
    // Time Table's run log is read from the backend's own execution records (they include cycles no browser drove),
    // so a second, browser-only copy here would only duplicate it.
    if ((upstream.ok || upstream.status === 422) && !PIPELINE_RUN_MODULES[meta.agentModule]) {
      try {
        const session = readRequestSession(request);
        const step = json.data?.report?.step_result ?? json.errors?.details?.step_result;
        if (step?.agent_id) {
          const duration = Number(step.duration_ms) || 100;
          const now = new Date();
          await getAgentStore().appendRun({
            id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            agent_id: String(step.agent_id),
            agent_name: String(step.agent_name ?? `${meta.label} pipeline agent`),
            module: meta.agentModule,
            tenant_id: session.tenant_id || request.headers.get('x-mcp-institute-id') || '',
            started_at: new Date(now.getTime() - duration).toISOString(),
            acting_user_id: session.user_id || '0',
            acting_user_name: session.user_name || `${meta.label} administrator`,
            acting_profile_id: session.profile_id || '',
            acting_profile_name: session.profile_name || '',
            trigger: 'pipeline',
            input: { tool: String(step.tool ?? ''), arguments: (step.input as Record<string, unknown>) ?? {} },
            status: step.status === 'success' ? 'success' : 'failure',
            output: {
              tool: String(step.tool ?? ''),
              result: {
                summary: step.output_summary,
                pipeline_step: step.step,
                records: step.records,
                metrics: step.metrics,
                findings: step.findings,
                sources: step.sources,
                handoff_received: step.received?.message ?? null,
                handoff_to_next: step.passed_to_next?.message ?? null,
                gate: step.gate_score,
                actions: Array.isArray(step.actions) ? step.actions.map((a: { type: string; tool: string; rows?: number | null; pattern?: string; duration_ms: number; success: boolean }) => ({ type: a.type, tool: a.tool, rows: a.rows ?? null, pattern: a.pattern ?? null, duration_ms: a.duration_ms, success: a.success })) : [],
                tables: Array.isArray(step.tables) ? step.tables.map((t: { key: string; title: string; total: number; rows: unknown[] }) => ({ key: t.key, title: t.title, total: t.total, sample: t.rows.slice(0, 20) })) : [],
              },
            },
            tools_used: [String(step.tool ?? '')],
            error: step.status === 'success' ? null : `${step.gate ?? 'Gate'} did not pass`,
            finished_at: now.toISOString(),
            duration_ms: duration,
          });
        }
      } catch (err) {
        console.error(`Failed to sync ${module} pipeline run to agent store:`, err);
      }
    }

    return NextResponse.json(json, { status: upstream.status });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    const isAbort = request.signal.aborted || (error instanceof Error && error.name === 'AbortError');
    if (isTimeout) {
      return NextResponse.json(
        { success: false, message: 'The server took too long to respond. Please try again.' },
        { status: 504 },
      );
    }
    if (isAbort) {
      return NextResponse.json(
        { success: false, message: 'Request was canceled.' },
        { status: 499 },
      );
    }
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : 'Proxy failed' },
      { status: 500 },
    );
  }
}
