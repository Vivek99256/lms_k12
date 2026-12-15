'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';

import type { PdfExtractionPreviewPage } from '../_lib/idms-api';
import { ExtractionPageCard, PageIndicators } from './extraction-page-card';

/**
 * Collapsed list of pages: a row per page with its indicators only. Content is mounted for the one expanded
 * page, so a document with hundreds of pages renders hundreds of small rows and nothing else.
 */
export function ExtractionPageList({
  pages,
  selectedPage,
  expandedPage,
  onToggle,
}: {
  pages: PdfExtractionPreviewPage[];
  selectedPage: number | null;
  expandedPage: number | null;
  onToggle: (pageNumber: number) => void;
}) {
  if (pages.length === 0) {
    return <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-600">No pages were extracted.</p>;
  }

  return (
    <ul className="max-h-[45vh] space-y-1.5 overflow-y-auto pr-1" aria-label="Extracted pages">
      {pages.map((p) => {
        const expanded = expandedPage === p.page_number;
        const selected = selectedPage === p.page_number;
        const Chevron = expanded ? ChevronDown : ChevronRight;
        return (
          <li
            key={p.page_number}
            aria-current={selected ? 'true' : undefined}
            className={`rounded-lg border bg-white ${selected ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-slate-200'}`}
          >
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => onToggle(p.page_number)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                selected ? 'bg-indigo-50' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Chevron className="size-3.5 text-slate-500" aria-hidden="true" />
                Page {p.page_number}
                {selected && <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-medium text-white">Selected</span>}
              </span>
              <PageIndicators page={p} />
            </button>
            {expanded && (
              <div className="border-t border-slate-100 px-3 py-2.5">
                <ExtractionPageCard page={p} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
