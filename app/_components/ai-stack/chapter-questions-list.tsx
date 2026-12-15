'use client';

import { useCallback, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';

import type { IntelligenceContext } from '@/lib/intelligence/client';
import { getQuestionPaperPool, type PaperPool } from '@/lib/exam-assessment/question-paper-agent-client';

/**
 * The questions saved for a chapter, read from the Question Master when opened (the same list the Exam & Assessment agents work from).
 * Nothing here is kept or invented: it is the chapter's valid questions as the database holds them now.
 */
export function ChapterQuestionsList({ chapterId, readContext }: { chapterId: number; readContext: () => IntelligenceContext }) {
  const [open, setOpen] = useState(false);
  const [pool, setPool] = useState<PaperPool | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = useCallback(async () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setLoading(true);
    setError(null);
    try {
      setPool(await getQuestionPaperPool(readContext(), chapterId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The questions could not be read.');
    } finally {
      setLoading(false);
    }
  }, [open, readContext, chapterId]);

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60">
      <button type="button" onClick={() => void toggle()} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-bold text-slate-800">
        <span>{pool ? `Questions (${pool.valid_questions})` : 'Show the questions'}</span>
        <ChevronDown className={`size-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="border-t border-slate-200 px-3 py-2">
          {loading && (
            <p className="flex items-center gap-2 text-[11px] text-slate-600">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Reading the Question Master…
            </p>
          )}
          {error && <p className="text-[11px] text-rose-700">{error}</p>}
          {pool && (
            <>
              <p className="mb-2 text-[11px] text-slate-600">
                {pool.valid_questions} valid question(s) are saved for this chapter (target {pool.target}).
              </p>
              <ol className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {pool.questions.map((q, i) => (
                  <li key={q.id} className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5">
                    <p className="text-[11px] leading-4 text-slate-800">
                      <span className="mr-1 font-mono text-slate-400">{i + 1}.</span>
                      {q.question}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {[q.format_label, q.bloom, q.difficulty, `${q.marks} mark${q.marks === 1 ? '' : 's'}`, q.concept].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      )}
    </div>
  );
}
