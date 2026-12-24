'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

import { FindingCard, FindingsRestrictedNotice } from '@/components/intelligence/FindingCard';
import { createGatewayClient } from '@/lib/intelligence/gateway';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import type { Finding } from '@shared/intelligence-client';

type ReasonResult = {
  subject: { entity: string; id: string };
  findings: Finding[];
  restricted: boolean;
  reason: string | null;
};

/**
 * AI → Graph Reasoning.
 *
 * The first frontend consumer of `graph.reason` (the Universal Graph Intelligence
 * API's 6th capability) — every finding here is a live, read-only detector result,
 * never a stored recommendation, which is why each card marks itself "not yet
 * reviewed" rather than carrying approve/reject actions.
 *
 * Defaults to this institute's own structural-anomaly reading (no student needed —
 * it's a tenant-wide finding). Adding `?studentId=123` to the URL instead asks for
 * that one student's root-cause/cross-module/future-risk findings; a teacher only
 * ever sees students inside their own assigned classes — `reason()` enforces that
 * before any detector runs, and this screen just displays whatever comes back,
 * including an honest "outside your assigned classes" notice.
 */
export default function GraphReasoningPage() {
  const [studentId, setStudentId] = useState<string>('');
  const [result, setResult] = useState<ReasonResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (overrideStudentId?: string) => {
    setLoading(true);
    setError(null);

    try {
      const session = readModuleWorkspaceSession();
      if (!session.instituteId) {
        throw new Error('No school is selected for this session.');
      }

      const gateway = createGatewayClient(session);
      const targetStudentId = overrideStudentId ?? studentId;

      const { data } = await gateway.reason({
        module: 'pal',
        user: { user_id: 'web-session', role: 'staff' },
        input: targetStudentId
          ? { subject: { entity: 'student', id: targetStudentId } }
          : { subject: { entity: 'sub_institute', id: String(session.instituteId) } },
      });

      setResult(data.result as unknown as ReasonResult);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The reasoning request failed.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('studentId') ?? '';
    setStudentId(fromUrl);
    void load(fromUrl);
    // Only on mount — the URL's initial value seeds the field; after that, "Run" drives it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6 px-1 pb-12">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="mt-1 text-2xl font-bold leading-tight tracking-tight text-foreground">
            Graph Reasoning
          </h1>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-5 text-muted-foreground">
            Pattern, root-cause and future-risk detectors, run live. Every finding is read-only and
            unreviewed — nothing here is a stored recommendation.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Student ID (optional)
            <input
              type="text"
              inputMode="numeric"
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
              placeholder="This institute"
              className="w-40 rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground"
            />
          </label>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-foreground transition hover:bg-muted disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Run
          </button>
        </div>
      </header>

      {loading && (
        <div className="flex items-center gap-2 px-1 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Running detectors…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {!loading && !error && result && (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Subject: {result.subject.entity} #{result.subject.id}
          </p>

          {result.restricted ? (
            <FindingsRestrictedNotice reason={result.reason} />
          ) : result.findings.length === 0 ? (
            <div className="rounded-lg border border-border bg-muted/40 p-4">
              <p className="text-sm text-muted-foreground">
                No findings right now — every detector ran and none crossed its threshold.
              </p>
            </div>
          ) : (
            result.findings.map((finding) => (
              <FindingCard key={finding.signal_key} finding={finding} />
            ))
          )}
        </div>
      )}
    </div>
  );
}
