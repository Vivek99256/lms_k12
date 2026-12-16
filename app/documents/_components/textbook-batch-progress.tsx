'use client';

import { formatEta } from '@/app/documents/_lib/textbook-helpers';
import type { ExtractionBatchProgress } from '@/app/documents/_lib/idms-api';

const CELL: Record<string, string> = {
  completed: 'bg-emerald-500',
  running: 'bg-blue-500 animate-pulse motion-reduce:animate-none',
  failed: 'bg-red-500',
  pending: 'bg-slate-200',
};

/** One cell per saved page range, so a teacher can see how far a large book is and which range needs attention. */
export function TextbookBatchProgress({ batch, failed }: { batch: ExtractionBatchProgress; failed: boolean }) {
  const savedPages = batch.ranges.filter((r) => r.status === 'completed').reduce((n, r) => n + (r.end - r.start + 1), 0);
  const bad = batch.ranges.filter((r) => r.status === 'failed');
  return (
    <div className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2" data-testid="textbook-batch-progress">
      <p className="text-xs text-slate-700">
        {batch.completed} of {batch.total} parts read ({batch.size} pages each)
        {batch.running ? ` · reading part ${batch.running}` : ''}
        {batch.retried > 0 ? ` · ${batch.retried} part${batch.retried === 1 ? '' : 's'} read again` : ''}
        {batch.eta_seconds !== null ? ` · ${formatEta(batch.eta_seconds)} left` : ''}
      </p>
      <ul className="mt-1.5 flex flex-wrap gap-0.5" aria-label="Pages read so far">
        {batch.ranges.map((r) => (
          <li
            key={r.no}
            className={`h-2 w-3 rounded-sm ${CELL[r.status] ?? CELL.pending}`}
            title={`Pages ${r.start}-${r.end}: ${r.status}${r.attempts > 1 ? ` (attempt ${r.attempts})` : ''}`}
          />
        ))}
      </ul>
      {bad.length > 0 && (
        <p className="mt-1 text-xs text-red-700">
          Pages {bad.map((r) => `${r.start}-${r.end}`).join(', ')} could not be read.
        </p>
      )}
      {failed && savedPages > 0 && (
        <p className="mt-1 text-xs text-slate-700">{savedPages} pages are saved. Retry continues from them instead of starting again.</p>
      )}
    </div>
  );
}
