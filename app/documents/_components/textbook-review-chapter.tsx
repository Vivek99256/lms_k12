'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';

import { sanitizeExtractedText } from '../_lib/extraction-helpers';
import { MAPPING_LABEL, type DraftChapter, type DraftConcept, type DraftSubtopic, type DraftTopic, type TextbookReview } from '../_lib/textbook-helpers';
import { CoverageCounts } from './textbook-coverage';
import { TextbookIntelligenceCoverage } from './textbook-intelligence-coverage';
import { TextbookReviewTopic } from './textbook-review-topic';

export function TextbookReviewChapter({
  chapter,
  options,
  readOnly,
  badNames,
  errors,
  onChapter,
  onTopic,
  onSubtopic,
  onConcept,
}: {
  chapter: DraftChapter;
  options: TextbookReview['chapter_options'];
  readOnly: boolean;
  badNames: Set<string>;
  /** Messages the server returned for this chapter's key. */
  errors: string[];
  onChapter: (patch: Partial<DraftChapter>) => void;
  onTopic: (topicKey: string, patch: Partial<DraftTopic>) => void;
  onSubtopic: (topicKey: string, subKey: string, patch: Partial<DraftSubtopic>) => void;
  onConcept: (conceptKey: string, patch: Partial<DraftConcept>) => void;
}) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const m = chapter.mapping;
  const needsMapping = m.status === 'unmatched' && m.chapter_id === null && !chapter.skip;
  const idBase = `chapter-${chapter.key}`;

  function choose(value: string) {
    const id = value === '' ? null : Number(value);
    const opt = options.find((o) => o.id === id);
    onChapter({
      mapping: { ...m, chapter_id: id, chapter_name: opt?.name ?? null, status: id === null ? 'unmatched' : 'manual' },
    });
  }

  return (
    <section className={`rounded-lg border ${needsMapping ? 'border-amber-400' : 'border-slate-200'} bg-white`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        <Chevron className="size-4 text-slate-500" aria-hidden="true" />
        <span className="font-semibold text-slate-900">
          {chapter.printed_number ? `${chapter.printed_number}. ` : ''}
          {chapter.name}
        </span>
        <span className="text-[11px] text-slate-500">
          pages {chapter.pages.from}–{chapter.pages.to}
        </span>
        <span className={`ml-auto rounded px-1.5 py-0.5 text-[10px] font-medium ${needsMapping ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
          {chapter.skip ? MAPPING_LABEL.skipped : MAPPING_LABEL[m.status]}
        </span>
      </button>

      {errors.length > 0 && (
        <ul className="space-y-0.5 px-3 pb-2 text-[11px] text-red-700" role="alert">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}

      {open && (
        <div className="space-y-3 border-t border-slate-100 px-3 py-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto]">
            <label htmlFor={`${idBase}-map`} className="block text-xs font-medium text-slate-700">
              Curriculum chapter
              <select
                id={`${idBase}-map`}
                disabled={readOnly || chapter.skip}
                value={m.chapter_id ?? ''}
                onChange={(e) => choose(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50"
              >
                <option value="">Not matched</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.has_topics ? ' (already has topics)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-slate-700">
              <input type="checkbox" disabled={readOnly} checked={chapter.skip} onChange={(e) => onChapter({ skip: e.target.checked })} />
              Skip this chapter
            </label>
          </div>
          {m.status === 'suggested' && !chapter.skip && (
            <p className="flex items-start gap-1 text-[11px] text-amber-800">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
              This match is only suggested{m.score !== null ? ` (score ${m.score})` : ''}. Check it before approving.
            </p>
          )}
          {needsMapping && (
            <p className="flex items-start gap-1 text-[11px] text-amber-800">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
              No curriculum chapter matches this one. Choose a chapter, or skip it.
              {m.candidates.length > 0 ? ` Closest: ${m.candidates.map((c) => c.name).join(', ')}.` : ''}
            </p>
          )}

          <CoverageCounts coverage={chapter.coverage} />
          {!chapter.skip && <TextbookIntelligenceCoverage coverage={chapter.intelligence_coverage} />}

          {chapter.flagged.length > 0 && (
            <div className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
              <p className="font-semibold">Content that could not be placed ({chapter.flagged.length})</p>
              <ul className="mt-1 space-y-0.5">
                {chapter.flagged.map((f, i) => (
                  <li key={`${f.page}-${i}`}>
                    <span className="font-medium">p.{f.page}</span> {sanitizeExtractedText(f.text)} <span className="text-amber-700">({f.reason})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!chapter.skip && (
            <div className="space-y-2">
              {chapter.topics.length === 0 && <p className="text-xs italic text-slate-500">No topics were extracted for this chapter.</p>}
              {chapter.topics.map((t) => (
                <TextbookReviewTopic
                  key={t.key}
                  topic={t}
                  chapter={chapter}
                  readOnly={readOnly}
                  badNames={badNames}
                  onTopic={(patch) => onTopic(t.key, patch)}
                  onSubtopic={(subKey, patch) => onSubtopic(t.key, subKey, patch)}
                  onConcept={onConcept}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
