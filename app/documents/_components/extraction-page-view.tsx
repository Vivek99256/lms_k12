'use client';

import { FileText } from 'lucide-react';

import type { PdfExtractionPreviewPage } from '../_lib/idms-api';
import { sanitizeExtractedText } from '../_lib/extraction-helpers';
import { pageContent, pageContentMessage, type PageContentKind } from '../_lib/extraction-pages';

/** Markdown and Selected text views: the selected page only, with a compact page select. */
export function ExtractionPageView({
  pages,
  selectedPage,
  kind,
  onSelectPage,
}: {
  pages: PdfExtractionPreviewPage[];
  selectedPage: number | null;
  kind: PageContentKind;
  onSelectPage: (pageNumber: number | null) => void;
}) {
  const content = pageContent(pages, selectedPage, kind);
  const message = pageContentMessage(content, kind);

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
        Page
        <select
          value={selectedPage ?? ''}
          onChange={(e) => onSelectPage(e.target.value === '' ? null : Number(e.target.value))}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <option value="">Choose a page</option>
          {pages.map((p) => (
            <option key={p.page_number} value={p.page_number}>
              Page {p.page_number}
            </option>
          ))}
        </select>
      </label>

      <div className="max-h-[45vh] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
        {kind === 'markdown' && content.state === 'ok' && (
          <div className="mb-1 flex items-center gap-1 text-[10px] font-medium text-slate-500">
            <FileText className="size-3" /> Sanitized markdown for page {selectedPage}
          </div>
        )}
        {content.state === 'ok' ? (
          <pre
            className={`whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-800 ${kind === 'markdown' ? 'font-mono' : 'font-sans'}`}
          >
            {sanitizeExtractedText(content.text)}
          </pre>
        ) : (
          <p className="text-[11px] italic text-slate-600">{message}</p>
        )}
      </div>
    </div>
  );
}
