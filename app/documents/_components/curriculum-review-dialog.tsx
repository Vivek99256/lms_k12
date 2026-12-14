'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import { IdmsApi } from '@/app/documents/_lib/idms-api';
import type {
  CurriculumChoices,
  CurriculumPlan,
  CurriculumPlanItem,
  CurriculumReview,
} from '@/app/documents/_lib/curriculum-helpers';

/**
 * Review of the chapters read from a curriculum PDF, and approval. What the table shows as "will be stored"
 * is computed by the server with the same code that approval runs (with writes switched off), so the
 * preview and the result cannot disagree. Approval stores everything or nothing.
 */
export function CurriculumReviewDialog({
  documentId,
  documentTitle,
  alreadyStored,
  onClose,
  onStored,
}: {
  documentId: number;
  /** The uploaded file name; the title guessed from the PDF text can be a section heading. */
  documentTitle?: string;
  /** True once the curriculum is stored: the dialog is then a read-only view, with no second approval. */
  alreadyStored?: boolean;
  onClose: () => void;
  onStored: () => void;
}) {
  const [review, setReview] = useState<CurriculumReview | null>(null);
  const [choices, setChoices] = useState<CurriculumChoices>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<CurriculumPlan | null>(null);

  const load = useCallback(
    async (next: CurriculumChoices) => {
      setLoading(true);
      setError(null);
      try {
        const res = await IdmsApi.getCurriculumReview(documentId, next);
        setReview(res.data);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'The chapters could not be loaded.');
      } finally {
        setLoading(false);
      }
    },
    [documentId],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on open
    void load({});
  }, [load]);

  function change(patch: CurriculumChoices) {
    const next = { ...choices, ...patch };
    setChoices(next);
    void load(next);
  }

  async function approve() {
    setSaving(true);
    setError(null);
    try {
      const res = await IdmsApi.approveCurriculum(documentId, choices);
      setResult(res.data);
      toast.success('Curriculum stored', 'Every chapter is in the database.');
      onStored();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The curriculum could not be stored.');
      onStored();
    } finally {
      setSaving(false);
    }
  }

  const target = review?.target;
  const plan = review?.plan ?? null;
  const gaps = review?.proposal.validation.gaps ?? [];
  const mismatches = plan?.chapters.items.filter((i) => i.subject_mismatch) ?? [];
  const canApprove = Boolean(review && target?.ok && plan && !review.plan_error && !loading && !saving && !result && (gaps.length === 0 || choices.accept_gaps));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="curriculum-review-title">
      <div className="my-6 w-full max-w-5xl rounded-lg border border-slate-200 bg-white shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="curriculum-review-title" className="text-base font-bold text-slate-950">
              Review curriculum chapters
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {documentTitle || review?.proposal.document.title || 'Curriculum document'} · DOC-{documentId}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {error && <InlineMessage type="error" text={error} />}
          {loading && !review && (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="size-4 animate-spin" /> Loading chapters
            </div>
          )}

          {result && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="size-4" /> {result.chapters.matched + result.chapters.created} of {result.chapters.detected} chapters are in the database
              </p>
              <p className="mt-1 text-xs">
                {result.chapters.matched} matched with existing chapters · {result.chapters.created} newly stored · {result.topics.created} topics added ·{' '}
                {result.outcomes.competency_links_created} competency links added
              </p>
              {result.textbook.note && <p className="mt-1 text-xs">{result.textbook.note}</p>}
            </div>
          )}

          {review && target && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="text-xs font-medium text-slate-700">
                  Standard
                  <select
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
                    value={target.standard?.id ?? ''}
                    onChange={(e) => change({ standard_id: Number(e.target.value) || undefined, subject_id: undefined })}
                  >
                    {!target.standard && <option value="">Choose a standard</option>}
                    {(target.standard ? [target.standard, ...target.standard_candidates.filter((c) => c.id !== target.standard?.id)] : target.standard_candidates).map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Subject
                  <select
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
                    value={target.subject?.id ?? ''}
                    onChange={(e) => change({ subject_id: Number(e.target.value) || undefined })}
                    disabled={!target.standard}
                  >
                    {!target.subject && <option value="">Choose a subject</option>}
                    {target.subject_candidates.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Academic year (start)
                  <input
                    type="number"
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm tabular-nums"
                    value={target.syear ?? ''}
                    onChange={(e) => change({ syear: Number(e.target.value) || undefined })}
                  />
                </label>
              </div>
              {!target.ok && <InlineMessage type="error" text={target.errors.join(' ')} />}
              {review.plan_error && <InlineMessage type="error" text={review.plan_error} />}

              {gaps.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <p className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="size-4" /> The chapter numbers have gaps
                  </p>
                  <p className="mt-1 text-xs">
                    Missing: {gaps.map((g) => `${g.part ? `${g.part} ` : ''}no. ${g.missing_number}`).join(', ')}. Check the extraction, or approve with the gaps accepted.
                  </p>
                  <label className="mt-2 flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={Boolean(choices.accept_gaps)} onChange={(e) => change({ accept_gaps: e.target.checked })} />
                    Accept the gaps
                  </label>
                </div>
              )}

              {mismatches.length > 0 && !result && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <p className="font-medium">
                    {mismatches.length} existing chapters are stored under a different subject than this curriculum. They are matched and kept as they are.
                  </p>
                  <label className="mt-2 flex items-center gap-2">
                    <input type="checkbox" checked={Boolean(choices.align_subject)} onChange={(e) => change({ align_subject: e.target.checked })} />
                    Move those chapters to {target.subject?.name ?? 'this subject'}
                  </label>
                  {choices.align_subject && plan?.alignment && (
                    <p className="mt-2">
                      The chapters keep their ids. These related rows move with them:{' '}
                      {Object.entries(plan.alignment.dependent_rows).map(([table, n]) => `${table.replace(/_/g, ' ')} ${n}`).join(', ') || 'none'}.
                      A saved record lets the move be undone.
                    </p>
                  )}
                  {!choices.align_subject && (
                    <p className="mt-2">
                      Left as they are, those chapters do not appear when the {target.subject?.name ?? 'curriculum'} subject is chosen.
                    </p>
                  )}
                </div>
              )}

              {plan && (
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                  {[
                    ['Detected', plan.chapters.detected],
                    ['Match existing', plan.chapters.matched],
                    ['New chapters', plan.chapters.created],
                    ['Topics to add', plan.topics.created],
                    ['Competency links to add', plan.outcomes.competency_links_created],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                      <p className="text-slate-500">{label}</p>
                      <p className="text-lg font-semibold tabular-nums text-slate-900">{value}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-3 py-2">No.</th>
                      <th className="px-3 py-2">Chapter</th>
                      <th className="px-3 py-2 text-right">Periods</th>
                      <th className="px-3 py-2 text-right">Topics</th>
                      <th className="px-3 py-2">Competencies</th>
                      <th className="px-3 py-2">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {review.proposal.chapters.map((ch, i) => {
                      const item: CurriculumPlanItem | undefined = (result ?? plan)?.chapters.items[i];
                      return (
                        <tr key={ch.sequence} className="align-top">
                          <td className="px-3 py-2 tabular-nums text-slate-500">
                            {ch.part ? `${ch.part} · ` : ''}
                            {ch.printed_number}
                          </td>
                          <td className="px-3 py-2">
                            <p className="font-medium text-slate-900">{ch.name}</p>
                            {ch.source !== 'table' && (
                              <p className="mt-0.5 text-xs text-amber-700">{ch.warnings[0] ?? 'Read from outside the table; check this name.'}</p>
                            )}
                            {item?.subject_mismatch && !item.subject_mismatch.aligned && (
                              <p className="mt-0.5 text-xs text-slate-500">Stored under another subject</p>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{ch.periods ?? '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{ch.topics.length}</td>
                          <td className="px-3 py-2 text-xs text-slate-600">{ch.competency_codes.join(', ') || '–'}</td>
                          <td className="px-3 py-2 text-xs">
                            {item ? (
                              item.status === 'matched' ? (
                                <span className="text-slate-700">
                                  Matches existing <span className="font-mono">CH-{item.chapter_id}</span>
                                </span>
                              ) : item.status === 'created' ? (
                                <span className="text-emerald-700">
                                  Stored as <span className="font-mono">CH-{item.chapter_id}</span>
                                </span>
                              ) : (
                                <span className="text-indigo-700">New chapter</span>
                              )
                            ) : (
                              '–'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {plan && !result && (plan.topics.chapters_skipped > 0 || plan.outcomes.learning_outcomes_unmapped > 0 || plan.textbook.status !== 'available') && (
                <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
                  {plan.topics.chapters_skipped > 0 && (
                    <li>
                      {plan.topics.chapters_skipped} chapters already have topics from their textbook; the curriculum outline is not mixed into them.
                      <label className="ml-2 inline-flex items-center gap-1">
                        <input type="checkbox" checked={Boolean(choices.merge_topics)} onChange={(e) => change({ merge_topics: e.target.checked })} />
                        Add outline topics anyway
                      </label>
                    </li>
                  )}
                  {plan.outcomes.learning_outcomes_unmapped > 0 && (
                    <li>
                      {plan.outcomes.learning_outcomes_unmapped} learning outcomes are not stored: the PDF lists several competencies for a chapter without saying which outcome belongs to which. They stay in the saved extraction for review.
                      {(plan.outcomes.learning_outcomes_unmapped_detail?.length ?? 0) > 0 && (
                        <details className="mt-1">
                          <summary className="cursor-pointer">Show the chapters</summary>
                          <ul className="mt-1 list-disc pl-5">
                            {plan.outcomes.learning_outcomes_unmapped_detail?.map((d) => (
                              <li key={d.chapter}>{d.chapter}: {d.outcomes} outcomes, competencies {d.competencies.join(', ') || 'none resolved'}, page {d.pages.join(', ') || 'not recorded'}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </li>
                  )}
                  {plan.textbook.status !== 'available' && (
                    <li>Topics and concepts from the textbook: {plan.textbook.status === 'pending' ? 'pending, no textbook is extracted for these chapters yet' : 'extracted for some chapters, pending for the rest'}.</li>
                  )}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <Button variant="outline" onClick={onClose}>
            {result || alreadyStored ? 'Close' : 'Cancel'}
          </Button>
          {!result && !alreadyStored && (
            <Button onClick={() => void approve()} disabled={!canApprove}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              Store curriculum
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
