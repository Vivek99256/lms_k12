'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { OfflineSourceData } from '@/lib/videoGeneration/offline/types';
import { Nothing, Panel } from './parts';

/** The textbook text in reading order, filtered by page where pages are stored, and what is recorded about the PDF. */
export function SourceTextbook({ textbook }: { textbook: OfflineSourceData['textbook'] }) {
  const [page, setPage] = useState<number | 'all'>('all');
  const pages = [...new Set(textbook.passages.map((p) => p.page).filter((p): p is number => p !== null))];
  const shown = page === 'all' ? textbook.passages : textbook.passages.filter((p) => p.page === page);
  const pageNote =
    textbook.page_reference === 'per_block'
      ? 'Page numbers are pages of the extracted PDF.'
      : textbook.page_reference === 'chapter_range' && textbook.page_range
        ? `Only the chapter's page range is stored: pages ${textbook.page_range.from} to ${textbook.page_range.to}.`
        : 'No page numbers are stored.';

  return (
    <div className="space-y-4">
      <Panel title="Original PDF">
        <p className="text-sm text-foreground">{textbook.pdf.note}</p>
        {textbook.pdf.url ? (
          <a
            href={textbook.pdf.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1.5 rounded text-sm font-medium text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ExternalLink size={16} aria-hidden />
            Open {textbook.pdf.file_name ?? 'PDF'}
          </a>
        ) : textbook.pdf.file_name ? (
          <p className="mt-1 font-mono text-xs text-muted-foreground">{textbook.pdf.file_name}</p>
        ) : null}
      </Panel>

      <Panel
        title="Textbook text"
        description={`${textbook.reason} ${textbook.passages.length > 0 ? pageNote : ''}`}
        actions={
          pages.length > 1 ? (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Page
              <select
                value={page}
                onChange={(event) => setPage(event.target.value === 'all' ? 'all' : Number(event.target.value))}
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="all">All pages</option>
                {pages.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      >
        {shown.length === 0 ? (
          <Nothing>No textbook text is available.</Nothing>
        ) : (
          <div tabIndex={0} aria-label="Textbook passages" className="max-h-[32rem] space-y-2 overflow-auto pr-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            {shown.map((passage, index) => (
              <div key={index} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2">
                <span className="pt-0.5 font-mono text-[11px] text-muted-foreground">{passage.page !== null ? `p. ${passage.page}` : ''}</span>
                <p className={passage.kind === 'heading' ? 'text-sm font-semibold text-foreground' : 'text-sm whitespace-pre-line text-foreground'}>{passage.text}</p>
              </div>
            ))}
          </div>
        )}
        {textbook.truncated ? <p className="mt-2 text-xs text-muted-foreground">The text is very long; only the first part is listed.</p> : null}
      </Panel>
    </div>
  );
}
