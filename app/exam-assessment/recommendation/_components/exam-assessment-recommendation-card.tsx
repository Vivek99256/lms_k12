'use client';

import { useState } from 'react';
import { Loader2, Pause, Play, RefreshCw } from 'lucide-react';

import { EvidenceGrid, NoData, SeverityChip, SeverityRail, resolveTone } from '@/components/intelligence/module/primitives';
import type {
  ExamAssessmentAgentState,
  ExamAssessmentPendingRecommendation,
  ExamAssessmentRecommendationDisplayCard,
} from '@/app/exam-assessment/recommendation/_lib/exam-assessment-recommendation-api';
import {
  runExamAssessmentAgentNow,
  setExamAssessmentAgentInterval,
  startExamAssessmentAgentMonitoring,
  stopExamAssessmentAgentMonitoring,
} from '@/app/exam-assessment/recommendation/_lib/exam-assessment-recommendation-api';

/** Mirrors PalRecommendationCardView's priority badge palette exactly. */
const PRIORITY_STYLES: Record<ExamAssessmentRecommendationDisplayCard['priority'], string> = {
  Major: 'bg-red-50 text-red-800 ring-red-200',
  Medium: 'bg-amber-50 text-amber-900 ring-amber-200',
  Minor: 'bg-slate-100 text-slate-700 ring-slate-200',
};

function PriorityBadge({ priority }: { priority: ExamAssessmentRecommendationDisplayCard['priority'] }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide ring-1 ring-inset ${PRIORITY_STYLES[priority]}`}
    >
      {priority}
    </span>
  );
}

/** One Exam & Assessment recommendation card — same shell as PalRecommendationCardView/FeesRecommendationCardView. */
export function ExamAssessmentRecommendationCardView({ card }: { card: ExamAssessmentRecommendationDisplayCard }) {
  if (!card.available) {
    return (
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <SeverityRail tone="low" />
        <div className="pl-4">
          <NoData bare detail={card.title} reason={card.reason} hint={null} />
        </div>
      </div>
    );
  }

  const tone = resolveTone(card.severity);

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <SeverityRail tone={tone} />
      <div className="py-4 pl-5 pr-4">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityChip tone={tone}>{card.severity}</SeverityChip>
          <PriorityBadge priority={card.priority} />
          <span className="text-[12px] text-slate-500">{card.category}</span>
        </div>

        <h3 className="mt-2 text-[15.5px] font-bold leading-snug text-slate-900">{card.title}</h3>

        {card.priorityReason ? (
          <p className="mt-0.5 text-[12px] leading-5 text-slate-500">{card.priorityReason}</p>
        ) : null}

        {card.description ? (
          <p className="mt-1.5 text-[13.5px] leading-6 text-slate-700">{card.description}</p>
        ) : null}

        {card.impactLine ? (
          <p className="mt-1.5 text-[12.5px] text-slate-600">
            <span className="font-semibold text-slate-700">Expected: </span>
            {card.impactLine}
          </p>
        ) : null}

        {card.evidencePoints.length > 0 ? (
          <div className="mt-3">
            <EvidenceGrid points={card.evidencePoints} />
          </div>
        ) : null}

        {card.listItems.length > 0 ? (
          <ul className="mt-3 space-y-1 text-[12.5px] leading-5 text-slate-600">
            {card.listItems.map((item) => (
              <li key={item}>· {item}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Agentic Intelligence's operational state + controls, same shape as Fees'
 * own `AgenticStatusCard` but reading `ExamAssessmentAgentPipelineService::
 * getAgentState()`'s actual field names (`last_run_at`/`next_run_at`/
 * `summary_counts`, not Fees' `last_run_time`/`next_scheduled_run`/`counts`)
 * — a genuinely different pipeline-state shape, not a copy-paste typo.
 * Combined with the pending-recommendations decision list PAL's
 * `GenericAgentStatusCard` already renders for its own shape, inlined here
 * since that component's `agents` prop expects an agent roster this module
 * does not have.
 */
export function ExamAssessmentAgenticCard({
  agentState,
  pendingRecommendations,
  executionNote,
  onStateChange,
  onApprove,
  onReject,
  onDefer,
}: {
  agentState: ExamAssessmentAgentState;
  pendingRecommendations: ExamAssessmentPendingRecommendation[];
  executionNote: string;
  onStateChange?: (next: ExamAssessmentAgentState) => void;
  onApprove: (id: number) => void;
  onReject: (id: number) => void;
  onDefer: (id: number) => void;
}) {
  const [busy, setBusy] = useState<'start' | 'stop' | 'run' | 'interval' | number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intervalInput, setIntervalInput] = useState(String(agentState.interval_seconds));

  const isActive = Boolean(agentState.is_active);
  const tone = isActive ? 'positive' : 'low';
  const counts = agentState.summary_counts ?? {};

  const run = async (action: 'start' | 'stop' | 'run' | 'interval', task: () => Promise<{ state: ExamAssessmentAgentState }>) => {
    setBusy(action);
    setError(null);
    try {
      const { state } = await task();
      onStateChange?.(state);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setBusy(null);
    }
  };

  const decide = async (id: number, action: 'approve' | 'reject' | 'defer') => {
    setBusy(id);
    setError(null);
    try {
      if (action === 'approve') onApprove(id);
      else if (action === 'reject') onReject(id);
      else onDefer(id);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <SeverityRail tone={tone} />
        <div className="py-4 pl-5 pr-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityChip tone={tone}>{isActive ? 'active' : 'paused'}</SeverityChip>
              <span className="text-[12px] text-slate-500">k12_exam_assessment</span>
            </div>

            <div className="flex items-center gap-2">
              {isActive ? (
                <button
                  type="button"
                  onClick={() => void run('stop', stopExamAssessmentAgentMonitoring)}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {busy === 'stop' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pause className="h-3.5 w-3.5" />}
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void run('start', () => startExamAssessmentAgentMonitoring(Number(intervalInput) || agentState.interval_seconds))}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[color:var(--intel-accent)] px-3 py-1.5 text-[12.5px] font-semibold text-white transition disabled:opacity-60"
                >
                  {busy === 'start' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Start
                </button>
              )}
              <button
                type="button"
                onClick={() => void run('run', runExamAssessmentAgentNow)}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                {busy === 'run' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Run now
              </button>
            </div>
          </div>

          <h3 className="mt-2 text-[15.5px] font-bold leading-snug text-slate-900">
            Continuous Exam &amp; Assessment agent monitoring
          </h3>

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-4">
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Interval</dt>
              <dd className="mt-1 flex items-center gap-1.5">
                <input
                  type="number"
                  min={10}
                  max={86400}
                  value={intervalInput}
                  onChange={(event) => setIntervalInput(event.target.value)}
                  className="h-7 w-20 rounded-md border border-slate-200 px-2 text-[13px] font-bold tabular-nums text-slate-900 outline-none focus:border-[color:var(--intel-accent)]"
                />
                <span className="text-[11px] text-slate-500">sec</span>
                <button
                  type="button"
                  onClick={() => void run('interval', () => setExamAssessmentAgentInterval(Number(intervalInput) || agentState.interval_seconds))}
                  disabled={busy !== null}
                  className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {busy === 'interval' ? '…' : 'Set'}
                </button>
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Last run</dt>
              <dd className="mt-0.5 text-[13px] font-bold text-slate-900">{agentState.last_run_at ?? 'Never'}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Next scheduled run</dt>
              <dd className="mt-0.5 text-[13px] font-bold text-slate-900">{agentState.next_run_at ?? '—'}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Exams published</dt>
              <dd className="mt-0.5 text-[14px] font-bold tabular-nums text-slate-900">{counts.exams_published ?? 0}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Attempts recorded</dt>
              <dd className="mt-0.5 text-[14px] font-bold tabular-nums text-slate-900">{counts.attempts_recorded ?? 0}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Needs attention</dt>
              <dd className="mt-0.5 text-[14px] font-bold tabular-nums text-slate-900">{counts.needs_attention ?? 0}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Not submitted</dt>
              <dd className="mt-0.5 text-[14px] font-bold tabular-nums text-slate-900">{counts.not_submitted ?? 0}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Draft notes</dt>
              <dd className="mt-0.5 text-[14px] font-bold tabular-nums text-slate-900">{counts.draft_notes_count ?? 0}</dd>
            </div>
          </dl>

          {error ? (
            <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">{error}</p>
          ) : null}

          <p className="mt-3 text-[12px] text-slate-500">{executionNote}</p>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="py-4 pl-5 pr-4">
          <h3 className="text-[13.5px] font-bold text-slate-900">Waiting for a decision</h3>

          {pendingRecommendations.length === 0 ? (
            <div className="mt-2">
              <NoData bare detail="Nothing is waiting on a decision right now." reason={null} hint={null} />
            </div>
          ) : (
            <ul className="mt-3 space-y-3">
              {pendingRecommendations.map((rec) => {
                const rowTone = resolveTone(rec.risk_level);
                const rowBusy = busy === rec.id;

                return (
                  <li key={rec.id} className="rounded-lg border border-slate-200 px-3 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {rec.risk_level ? <SeverityChip tone={rowTone}>{rec.risk_level}</SeverityChip> : null}
                      <span className="text-[11px] text-slate-500">{rec.status}</span>
                    </div>

                    <h4 className="mt-1.5 text-[14px] font-bold leading-snug text-slate-900">{rec.title}</h4>
                    {rec.body ? <p className="mt-1 text-[12.5px] leading-5 text-slate-700">{rec.body}</p> : null}
                    {rec.rationale ? (
                      <p className="mt-1 text-[12px] leading-5 text-slate-500">
                        <span className="font-semibold text-slate-600">Why: </span>
                        {rec.rationale}
                      </p>
                    ) : null}

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11.5px] text-slate-500">
                      {rec.confidence !== null ? <span>Confidence {rec.confidence.toFixed(2)}</span> : null}
                      <span>{rec.evidence_count} evidence item(s)</span>
                      <span>{rec.created_at}</span>
                    </div>

                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void decide(rec.id, 'approve')}
                        disabled={rowBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-green-700 disabled:opacity-60"
                      >
                        {rowBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void decide(rec.id, 'reject')}
                        disabled={rowBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-60"
                      >
                        {rowBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => void decide(rec.id, 'defer')}
                        disabled={rowBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                      >
                        {rowBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        Defer
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
