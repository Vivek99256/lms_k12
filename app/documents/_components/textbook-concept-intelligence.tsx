'use client';

import type { ReviewConcept } from '../_lib/textbook-schemas';
import { sanitizeExtractedText } from '../_lib/extraction-helpers';

const STATUS_LABEL: Record<string, string> = {
  extracted: 'Extracted from textbook',
  curriculum_mapped: 'Mapped from curriculum',
  structure: 'From textbook structure',
  rule_derived: 'Rule-derived',
  needs_ai: 'Pending: needs AI',
  needs_manual: 'Pending: needs teacher input',
};

const SOURCE_LABEL: Record<string, string> = { textbook: 'Textbook', curriculum: 'Curriculum', system: 'Existing system', none: '' };

const BADGE = {
  filled: 'bg-emerald-50 text-emerald-800',
  review: 'bg-amber-100 text-amber-800',
  pending: 'bg-slate-100 text-slate-600',
} as const;

/** The readable text of one section item, whatever its shape (each section stores its own keys). */
export function intelligenceItemText(item: Record<string, unknown>): string {
  const str = (k: string) => (typeof item[k] === 'string' && (item[k] as string).trim() !== '' ? (item[k] as string).trim() : null);
  if (str('source_concept') && str('target_concept')) {
    return `${str('source_concept')} → ${(str('relation_type') ?? 'related to').replace(/_/g, ' ')} → ${str('target_concept')}`;
  }
  const main =
    str('summary') ?? str('knowledge') ?? str('ability') ?? str('competency') ?? str('outcome') ?? str('misconception') ??
    str('activity') ?? str('example') ?? str('source_text') ?? str('concept_name') ?? str('level') ?? '';
  const extra: string[] = [];
  if (str('summary') && str('definition')) extra.push(`Definition: ${str('definition')}`);
  if (str('code')) extra.push(`code ${str('code')}`);
  if (str('basis')) extra.push(str('basis') as string);
  if (str('strategy')) extra.push(str('strategy') as string);
  if (str('source_type')) extra.push(str('source_type') as string);
  if (typeof item.page === 'number') {
    extra.push(`p.${item.page}${typeof item.printed_page === 'number' ? ` (printed ${item.printed_page})` : ''}`);
  }
  return [sanitizeExtractedText(main), ...extra.map((e) => `[${e}]`)].filter(Boolean).join(' ');
}

export function TextbookConceptIntelligence({ intelligence: intel, defaultOpen = false }: { intelligence: ReviewConcept['intelligence']; defaultOpen?: boolean }) {
  if (!intel) {
    return <p className="mt-2 text-[11px] text-slate-500">Concept Intelligence has not been prepared for this concept yet.</p>;
  }
  const sections = Object.values(intel.sections);
  const { summary } = intel;
  return (
    <details open={defaultOpen} className="mt-2 rounded border border-indigo-100 bg-indigo-50/40 p-2">
      <summary className="cursor-pointer text-[11px] font-semibold text-indigo-900">
        Concept Intelligence · {summary.populated} of {summary.total} sections filled
        {summary.needs_review > 0 ? ` · ${summary.needs_review} to confirm` : ''} · {summary.pending} pending · {summary.items} items
      </summary>
      {intel.warnings.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-amber-800">
          {intel.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <ul className="mt-2 divide-y divide-slate-200 rounded border border-slate-200 bg-white">
        {sections.map((s) => {
          const kind = s.count > 0 ? (s.needs_review ? 'review' : 'filled') : 'pending';
          return (
            <li key={s.key} className="p-1.5">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="w-28 font-medium text-slate-800">{s.label}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${BADGE[kind]}`}>
                    {kind === 'review' ? 'To confirm: ' : ''}
                    {STATUS_LABEL[s.status] ?? s.status}
                  </span>
                  {s.count > 0 && (
                    <span className="text-slate-600">
                      {s.count} {s.count === 1 ? 'item' : 'items'}
                      {SOURCE_LABEL[s.source] ? ` · ${SOURCE_LABEL[s.source]}` : ''}
                    </span>
                  )}
                </summary>
                <div className="mt-1 pl-1 text-[11px] text-slate-700">
                  {s.count === 0 && <p className="italic text-slate-600">{s.reason ?? 'Nothing was extracted for this section.'}</p>}
                  {s.note && s.count > 0 && <p className="text-slate-500">{s.note}</p>}
                  {s.count > 0 && (
                    <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                      {s.items.map((it, i) => (
                        <li key={i} className="whitespace-pre-wrap break-words">
                          {intelligenceItemText(it)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
