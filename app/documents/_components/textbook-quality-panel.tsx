'use client';

import { AlertTriangle, CheckCircle2 } from 'lucide-react';

import type { TextbookQuality, TextbookQualityIssue } from '../_lib/textbook-schemas';

export type ReviewFocus = { chapter: string; topic: string | null; concept: string | null; nonce: number };

const ISSUE_LABEL: Record<string, string> = {
  topic_without_concept: 'Topic without a concept',
  invalid_concept: 'Invalid concept',
  duplicate_concept: 'Duplicate concept',
  intelligence_incomplete: 'Intelligence incomplete',
  check_recovered: 'Recovered, please confirm',
};

function Stat({ label, value, warn = false }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className={`rounded border px-2.5 py-1.5 ${warn && value > 0 ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}>
      <dt className="text-[10px] text-slate-500">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums text-slate-900">{value}</dd>
    </div>
  );
}

/**
 * What the automatic checks did to this draft, in numbers, and every item that still needs a person. Each issue jumps straight to the
 * chapter, topic or concept it concerns, so nobody has to read a log or a database row.
 */
export function TextbookQualityPanel({ quality, onFocus }: { quality: TextbookQuality; onFocus: (target: Omit<ReviewFocus, 'nonce'>) => void }) {
  const clean = quality.unresolved === 0;
  const policy = quality.intelligence_policy;
  const open = (i: TextbookQualityIssue) => onFocus({ chapter: i.chapter_key, topic: i.topic_key, concept: i.concept_key });
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4" aria-label="Automatic checks on this draft">
      <div className="flex flex-wrap items-center gap-2">
        {clean ? <CheckCircle2 className="size-4 text-emerald-700" aria-hidden /> : <AlertTriangle className="size-4 text-amber-700" aria-hidden />}
        <h3 className="font-semibold text-slate-950">Automatic checks</h3>
        <span className={`rounded px-2 py-0.5 text-[11px] font-medium ${clean ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>
          {clean ? 'Nothing left to fix' : `${quality.unresolved} item${quality.unresolved === 1 ? '' : 's'} need attention`}
        </span>
        <span className="text-[11px] text-slate-600">
          {quality.automatic_repair.ran ? `Automatic repair ran${quality.automatic_repair.recovered_topics > 0 ? `, recovered ${quality.automatic_repair.recovered_topics} topic${quality.automatic_repair.recovered_topics === 1 ? '' : 's'}` : ''}` : 'Automatic repair has not run on this draft'}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
        <Stat label="Topics" value={quality.topics_total} />
        <Stat label="Topics with a concept" value={quality.topics_valid} />
        <Stat label="Topics without a concept" value={quality.topics_without_concepts} warn />
        <Stat label="Concepts" value={quality.concepts_total} />
        <Stat label="Recovered automatically" value={quality.concepts_recovered} />
        <Stat label="Corrected automatically" value={quality.corrected_concepts} />
        <Stat label="Structural headings excluded" value={quality.structural_excluded} />
        <Stat label="Duplicate concepts" value={quality.duplicate_concepts} warn />
        <Stat label="Invalid concepts" value={quality.invalid_concepts} warn />
        <Stat label="Intelligence incomplete" value={quality.intelligence.concepts_incomplete} warn />
      </dl>

      <p className="text-[11px] text-slate-600">
        Concept Intelligence: {quality.intelligence.concepts_complete} concepts complete, {quality.intelligence.sections_complete} of {quality.intelligence.sections_total} sections filled.
        {quality.intelligence_quality && (
          <> Valid {quality.intelligence_quality.sections_valid}, missing {quality.intelligence_quality.sections_missing}, invalid {quality.intelligence_quality.sections_invalid}, awaiting confirmation {quality.intelligence_quality.sections_pending_confirmation ?? 0}.</>
        )}
      </p>

      {policy?.conflict && (
        <p role="alert" className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">{policy.conflict}</p>
      )}

      {quality.structural_headings.length > 0 && (
        <div>
          <p className="text-[11px] font-medium text-slate-700">Headings left out because they are not academic topics</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {quality.structural_headings.map((h) => (
              <li key={`${h.chapter_key}-${h.topic_key}`}>
                <button
                  type="button"
                  onClick={() => onFocus({ chapter: h.chapter_key, topic: h.topic_key, concept: null })}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-800 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  {h.name || 'Untitled heading'}{h.included ? ' (included again)' : ''}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {quality.issues.length > 0 && (
        <div>
          <p className="text-[11px] font-medium text-slate-700">Remaining issues</p>
          <ul className="mt-1 max-h-64 divide-y divide-slate-200 overflow-auto rounded border border-slate-200 bg-white">
            {quality.issues.map((i, n) => (
              <li key={`${i.type}-${i.concept_key ?? i.topic_key}-${n}`} className="flex flex-wrap items-start justify-between gap-2 px-2.5 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-slate-900">
                    {ISSUE_LABEL[i.type] ?? 'Issue'}: <span className="font-normal">{i.name || i.topic}</span>
                  </p>
                  <p className="text-[11px] text-slate-600">{i.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => open(i)}
                  aria-label={`Go to ${i.name || i.topic}`}
                  className="shrink-0 rounded border border-indigo-300 px-2 py-0.5 text-[11px] font-medium text-indigo-800 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  Go to item
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
