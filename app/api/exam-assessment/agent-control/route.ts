import { type NextRequest, NextResponse } from 'next/server';
import { getAgentStore } from '@/lib/agents/store';
import { readRequestSession } from '@/lib/agents/acting-user';
import { ensureClockSafeMcpToken } from '@/lib/security/session-token';
import { resolveBackendBaseUrl } from '@/lib/security/trusted-backend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function untrustedBackendBaseUrl(request?: NextRequest): string {
  const reqHost = request?.headers.get('x-laravel-base-url') || request?.headers.get('x-backend-url');
  if (reqHost && !reqHost.includes('localhost') && !reqHost.includes('127.0.0.1') && !reqHost.includes('erp.triz.co.in')) {
    return reqHost.trim().replace(/\/$/, '');
  }
  const envUrl = (process.env.NEXT_PUBLIC_AI_BASE_URL || '').trim().replace(/\/$/, '');
  if (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1') && !envUrl.includes('erp.triz.co.in')) {
    return envUrl;
  }
  if (process.env.NODE_ENV !== 'production') {
    const devUrl = (process.env.NEXT_PUBLIC_API_BASE_URL_DEV || '').trim().replace(/\/$/, '');
    if (devUrl && (devUrl.includes('localhost') || devUrl.includes('127.0.0.1'))) return devUrl;
  }
  return 'https://dev.triz.co.in';
}

// The host above comes from a caller-controlled header and the caller's own login token is relayed to it, so only a
// backend this deployment is configured for is ever used (lib/security/trusted-backend.ts).
function getBackendBaseUrl(request?: NextRequest): string {
  return resolveBackendBaseUrl(untrustedBackendBaseUrl(request), 'https://dev.triz.co.in');
}

function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const raw = token.replace(/^Bearer\s+/i, '').trim();
    const parts = raw.split('.');
    if (parts.length !== 3) return null;
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function resolveAuthHeader(request: NextRequest, targetInstituteId: string): { token: string; userId: number } {
  const incoming = request.headers.get('authorization')?.trim() || request.headers.get('x-laravel-token')?.trim();
  const token = ensureClockSafeMcpToken(incoming, targetInstituteId);
  let userId = 0;
  if (incoming) {
    const raw = incoming.replace(/^Bearer\s+/i, '').trim();
    const payload = parseJwtPayload(raw);
    if (payload) {
      userId = Number(payload.id || payload.user_id || 0);
    }
  }
  return {
    token: token ? `Bearer ${token}` : '',
    userId,
  };
}

export async function GET(request: NextRequest) {
  try {
    const backendUrl = getBackendBaseUrl(request);
    const instituteId =
      request.headers.get('x-mcp-institute-id') || request.headers.get('x-sub-institute-id') || '';
    if (!instituteId) return NextResponse.json({ success: false, message: 'No institute is selected for this request.' }, { status: 400 });
    const auth = resolveAuthHeader(request, instituteId);
    if (!auth.token) return NextResponse.json({ success: false, message: 'Sign in again: this request carries no valid session.' }, { status: 401 });
    const token = auth.token;

    const action = request.nextUrl.searchParams.get('action') || 'state';
    let endpoint = '/api/ai/exam-assessment/agent/state';
    if (action === 'eso') {
      endpoint = '/api/ai/exam-assessment/agent/eso';
    } else if (action === 'history') {
      endpoint = '/api/ai/exam-assessment/agent/history';
    } else if (action === 'question-paper-pool') {
      // Agent 1 of the Question Paper stage: the chapter's valid Question Master questions.
      const chapterId = Number(request.nextUrl.searchParams.get('chapter_id'));
      if (!Number.isInteger(chapterId) || chapterId <= 0) {
        return NextResponse.json({ success: false, message: 'A chapter is required.' }, { status: 422 });
      }
      endpoint = `/api/ai/exam-assessment/agent/question-paper/pool?chapter_id=${chapterId}`;
    } else if (action === 'question-paper-runs') {
      // The Question Paper workflow: one entry per request, with each agent's state. Read-only.
      const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get('limit')) || 15, 1), 50);
      const runId = request.nextUrl.searchParams.get('run_id');
      if (runId && !/^(qp_[A-Za-z0-9]{10,40}|legacy-\d{1,12})$/.test(runId)) {
        return NextResponse.json({ success: false, message: 'That run id is not valid.' }, { status: 422 });
      }
      endpoint = `/api/ai/exam-assessment/agent/question-paper/runs?limit=${limit}${runId ? `&run_id=${encodeURIComponent(runId)}` : ''}`;
    }

    const upstream = await fetch(`${backendUrl}${endpoint}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: token,
        'X-MCP-Institute-Id': instituteId,
      },
      cache: 'no-store',
    });


    const getData = await upstream.json().catch(() => null);
    if (getData && upstream.ok) {
      return NextResponse.json(getData, { status: upstream.status });
    }

    // Fallback for history if backend is unreachable or returns empty
    if (action === 'history') {
      try {
        const store = getAgentStore();
        const runs = await store.listRuns(instituteId, { module: 'exam_assessment', limit: 25 });
        return NextResponse.json({
          success: true,
          data: {
            history: runs.map((r) => ({
              id: r.id,
              run_reference: r.id,
              agent_name: r.agent_name,
              agent_key: r.input?.tool || 'exam_assessment.pipeline',
              step_number: ((r.output?.result as Record<string, unknown>)?.pipeline_step as number) || null,
              trigger_type: r.trigger,
              status: r.status,
              duration_ms: r.duration_ms,
              started_at: r.started_at,
              finished_at: r.finished_at,
              input: r.input,
              output: r.output,
            })),
            total_runs: runs.length,
          },
        });
      } catch {
        // ignore
      }
    }

    return NextResponse.json(
      getData || { success: false, message: 'Upstream returned invalid JSON' },
      { status: upstream.status || 502 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : 'Exam Assessment proxy failed' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const backendUrl = getBackendBaseUrl(request);
    const instituteId =
      request.headers.get('x-mcp-institute-id') || request.headers.get('x-sub-institute-id') || '';
    if (!instituteId) return NextResponse.json({ success: false, message: 'No institute is selected for this request.' }, { status: 400 });
    const auth = resolveAuthHeader(request, instituteId);
    if (!auth.token) return NextResponse.json({ success: false, message: 'Sign in again: this request carries no valid session.' }, { status: 401 });
    const token = auth.token;
    const body = await request.json().catch(() => ({}));
    const action = request.nextUrl.searchParams.get('action') || body.action || 'run-now';

    let endpoint = '/api/ai/exam-assessment/agent/run-now';
    if (action === 'start') {
      endpoint = '/api/ai/exam-assessment/agent/start';
    } else if (action === 'stop') {
      endpoint = '/api/ai/exam-assessment/agent/stop';
    } else if (action === 'interval') {
      endpoint = '/api/ai/exam-assessment/agent/interval';
    } else if (action === 'pipeline') {
      endpoint = '/api/ai/exam-assessment/agent/pipeline';
    } else if (action === 'question-paper') {
      // The Question Paper stage (preview, then confirmed create). The school comes from the verified token on the server.
      endpoint = '/api/ai/exam-assessment/agent/question-paper';
    }

    const upstream = await fetch(`${backendUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: token,
        'X-MCP-Institute-Id': instituteId,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });


    const data = await upstream.json().catch(() => ({ success: false, message: 'Upstream returned invalid JSON' }));

    if (upstream.ok && (action === 'pipeline' || action === 'run-now')) {
      try {
        const session = readRequestSession(request);
        const report = data.data?.report || data.report || data;
        const steps = report.pipeline_execution?.steps || [];
        const store = getAgentStore();
        const now = new Date();

        for (const step of steps) {
          if (!step.agent_id) continue;
          await store.appendRun({
            id: `run_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
            agent_id: step.agent_id,
            agent_name: step.agent_name || 'Exam Assessment Agent',
            module: 'exam_assessment',
            tenant_id: session.tenant_id || String(instituteId),
            started_at: new Date(now.getTime() - (step.duration_ms || 100)).toISOString(),
            acting_user_id: session.user_id || '0',
            acting_user_name: session.user_name || 'Administrator',
            acting_profile_id: session.profile_id || '',
            acting_profile_name: session.profile_name || 'Admin',
            trigger: action === 'pipeline' ? 'pipeline' : 'manual',
            input: {
              tool: step.tool,
              arguments: step.input || {},
            },
            status: step.status === 'success' ? 'success' : 'failure',
            output: {
              tool: step.tool,
              result: {
                summary: step.output_summary,
                pipeline_step: step.step,
              },
            },
            tools_used: [step.tool],
            error: step.status === 'success' ? null : (step.error || 'Pipeline step failed'),
            finished_at: now.toISOString(),
            duration_ms: step.duration_ms || 100,
          });
        }
      } catch (err) {
        console.error('Failed to sync exam assessment pipeline runs to agent store:', err);
      }
    }

    return NextResponse.json(data, { status: upstream.status });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : 'Exam Assessment proxy failed' },
      { status: 500 }
    );
  }
}
