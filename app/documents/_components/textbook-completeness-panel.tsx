'use client';

import { Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { TextbookIntelligenceRun } from '../_lib/idms-api';
import { flagLabel } from '../_lib/textbook-helpers';
import type { TextbookReview } from '../_lib/textbook-schemas';

type Completeness = NonNullable<TextbookReview['completeness']>;

const REASON_LABEL: Record<string, string> = {
  ai_unavailable: 'No AI provider is set up',
  ai_refused: 'The AI provider refused the request (HTTP 403); check the key',
  ai_busy: 'The AI provider was busy or refused the request; retry in a moment',
  ai_budget: 'The paid AI request allowance for the run was used up; press Retry failed sections to continue',
  no_valid_answer: 'The answer did not pass the quality checks',
  source_too_short: 'Too little textbook text to write it reliably',
  needs_source_evidence: 'Needs the textbook source text',
  not_attempted: 'Not attempted yet',
};

const STATUS_LABEL: Record<string, string> = { ready_for_approval: 'Ready for approval', needs_review: 'Needs review' };

/**
 * Completeness of the review: every topic needs a concept and every approved concept needs all 18 Concept Intelligence sections
 * confirmed. Numbers come from the server and are recalculated after each save or generation.
 */
export function TextbookCompletenessPanel({
  completeness,
  busy,
  disabledReason,
  unsavedNote,
  onGenerate,
  onConfirm,
  run,
  onRetryFailed,
}: {
  /** Shown when there are unsaved edits that these actions save first. */
  unsavedNote?: string | null;
  /** Progress of the background generation, when one has been started. */
  run?: TextbookIntelligenceRun | null;
  onRetryFailed?: () => void;
  completeness: Completeness;
  busy: boolean;
  /** Why generating is unavailable right now (for example unsaved edits). */
  disabledReason: string | null;
  onGenerate: (scope: { chapterKeys?: string[]; conceptKeys?: string[] }) => void;
  /** Confirms the suggested (rule derived or AI generated) items of the chosen concepts. */
  onConfirm: (scope: { chapterKeys?: string[]; conceptKeys?: string[] }) => void;
}) {
  const b = completeness.book;
  const gaps = Object.entries(b.section_gaps).filter(([, g]) => g.missing + g.needs_review > 0);
  const incompleteChapters = completeness.chapters.filter((c) => c.status !== 'ready_for_approval');
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-3" aria-label="Completeness">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-slate-950">Completeness</h3>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${b.status === 'ready_for_approval' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>
          {STATUS_LABEL[b.status] ?? b.status}
        </span>
        <span className="text-xs tabular-nums text-slate-600">{b.percent}% of Concept Intelligence sections confirmed</span>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={busy || b.concepts_incomplete === 0 || disabledReason !== null}
          onClick={() => onGenerate({})}
        >
          {busy ? <Spinner size="sm" /> : <Sparkles className="size-4" aria-hidden="true" />} Generate missing sections
        </Button>
        <Button variant="outline" size="sm" disabled={busy || b.concepts_incomplete === 0 || disabledReason !== null} onClick={() => onConfirm({})}>
          Confirm all suggested items
        </Button>
      </div>
      {disabledReason && <p className="text-[11px] text-slate-500">{disabledReason}</p>}
      {!disabledReason && unsavedNote && <p className="text-[11px] text-slate-500">{unsavedNote}</p>}
      {run && run.status !== 'none' && <GenerationRun run={run} busy={busy} onRetryFailed={onRetryFailed} />}
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
        {[
          ['Chapters', b.chapters],
          ['Topics', b.topics],
          ['Concepts', b.concepts],
          ['Topics without a concept', b.topics_without_concepts],
          ['Concepts with all 18 sections', `${b.concepts_complete} of ${b.concepts}`],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded border border-slate-100 bg-slate-50 px-2 py-1.5">
            <dt className="text-[11px] text-slate-500">{label}</dt>
            <dd className="text-sm font-semibold tabular-nums text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[11px] text-slate-500">
        Generated items are suggestions written from the textbook text and approved curriculum. They stay marked as AI generated and are not stored until you confirm or edit them.
      </p>
      {gaps.length > 0 && (
        <details className="rounded border border-slate-200 p-2">
          <summary className="cursor-pointer text-[11px] font-semibold text-slate-800">Missing sections across the textbook</summary>
          <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-[11px] sm:grid-cols-2">
            {gaps.map(([key, g]) => (
              <li key={key} className="flex justify-between gap-2">
                <span className="text-slate-800">{g.label}</span>
                <span className="tabular-nums text-slate-600">{g.missing} missing · {g.needs_review} to confirm</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {incompleteChapters.map((c) => (
        <details key={c.key} className="rounded border border-slate-200 p-2">
          <summary className="cursor-pointer text-[11px] font-semibold text-slate-800">
            {c.name} · {c.percent}% · {c.concepts_complete} of {c.concepts} concepts complete
            {c.topics_without_concepts.length > 0 ? ` · ${c.topics_without_concepts.length} without a concept` : ''}
          </summary>
          <div className="mt-2 space-y-2">
            {c.topics_without_concepts.length > 0 && (
              <p className="text-[11px] text-amber-900">
                No concept yet: {c.topics_without_concepts.map((t) => t.name).join('; ')}. Add a concept in the topic before approving it.
              </p>
            )}
            <div className="flex justify-end">
              <Button variant="outline" size="sm" disabled={busy || disabledReason !== null} onClick={() => onGenerate({ chapterKeys: [c.key] })}>
                Generate for this chapter
              </Button>
              <Button variant="outline" size="sm" disabled={busy || disabledReason !== null} onClick={() => onConfirm({ chapterKeys: [c.key] })}>
                Confirm suggested items
              </Button>
            </div>
            <ul className="divide-y divide-slate-100 text-[11px]">
              {c.concepts_detail.filter((d) => !d.complete).map((d) => (
                <li key={d.key} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="font-medium text-slate-800">{d.name}</span>
                  <span className="tabular-nums text-slate-600">{d.populated}/{d.total}</span>
                  <span className="text-slate-500">
                    {d.missing.map((m) => (m.state === 'needs_review' ? `${m.label} (to confirm)` : m.label)).join(', ')}
                  </span>
                  <Button variant="ghost" size="sm" className="ml-auto" disabled={busy || disabledReason !== null} aria-label={`Generate missing sections for ${d.name}`} onClick={() => onGenerate({ conceptKeys: [d.key] })}>
                    Generate
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busy || disabledReason !== null} aria-label={`Confirm suggested items for ${d.name}`} onClick={() => onConfirm({ conceptKeys: [d.key] })}>
                    Confirm
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </details>
      ))}
    </section>
  );
}

function GenerationRun({ run, busy, onRetryFailed }: { run: TextbookIntelligenceRun; busy: boolean; onRetryFailed?: () => void }) {
  const active = run.status === 'queued' || run.status === 'running' || run.status === 'cancelling';
  const total = run.total ?? 0;
  const done = run.done ?? 0;
  const failed = run.failed ?? [];
  const byConcept = new Map<string, { name: string; topic: string; sections: { section: string; reason: string }[] }>();
  for (const f of failed) {
    const row = byConcept.get(f.concept_key) ?? { name: f.concept, topic: f.topic, sections: [] };
    row.sections.push({ section: f.section, reason: f.reason });
    byConcept.set(f.concept_key, row);
  }
  const tone = run.status === 'done' ? 'border-emerald-200 bg-emerald-50' : active ? 'border-sky-200 bg-sky-50' : 'border-amber-300 bg-amber-50';
  return (
    <div className={`space-y-2 rounded border p-2 text-[11px] ${tone}`} role="status" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        {active && <Spinner size="sm" />}
        <span className="font-semibold text-slate-900">
          {active ? 'Generating missing sections' : run.status === 'done' ? 'Generation finished' : run.status === 'cancelled' ? 'Generation cancelled' : run.status === 'blocked' ? 'Generation waiting' : run.status === 'failed' ? 'Generation failed' : 'Generation finished with gaps'}
        </span>
        {active && total > 0 && <span className="tabular-nums text-slate-700">{done} of {total} concepts</span>}
        {!active && (run.generated ?? 0) > 0 && (
          <span className="tabular-nums text-slate-700">
            {run.generated} suggested items, {run.to_confirm ?? 0} sections to confirm
            {run.scope?.concept_keys ? ` in the ${run.scope.concept_keys.length} selected concept(s)` : ''}
            {run.scope?.concept_keys && run.chapter_to_confirm !== undefined ? `; ${run.chapter_to_confirm} in the whole chapter` : ''}
          </span>
        )}
        {!active && failed.length > 0 && onRetryFailed && run.status !== 'blocked' && (
          <Button variant="outline" size="sm" className="ml-auto" disabled={busy} onClick={onRetryFailed}>
            Retry failed sections
          </Button>
        )}
      </div>
      {active && total > 0 && (
        <div className="h-1.5 overflow-hidden rounded bg-white" aria-hidden="true">
          <div className="h-full bg-sky-600" style={{ width: `${Math.min(100, Math.round((done / total) * 100))}%` }} />
        </div>
      )}
      {run.message && <p className="text-slate-700">{run.message}</p>}
      {!active && byConcept.size > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold text-slate-800">{failed.length} section(s) in {byConcept.size} concept(s) still empty. Approval stays blocked until they are filled by retrying or by hand.</summary>
          <ul className="mt-1 space-y-1">
            {[...byConcept.entries()].map(([key, c]) => (
              <li key={key}>
                <span className="font-medium text-slate-900">{c.name}</span> <span className="text-slate-500">({c.topic})</span>:{' '}
                {c.sections.map((s) => `${flagLabel(s.section)} (${REASON_LABEL[s.reason] ?? s.reason})`).join('; ')}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
