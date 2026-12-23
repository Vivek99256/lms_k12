'use client';

import type { ScopeInfo, SourceType } from '@/lib/documents/curriculum-data';
import { InlineMessage } from '@/app/fees/_components/fees-shared';

const LABEL: Record<SourceType, string> = {
  extracted: 'PDF extracted',
  existing: 'Existing',
  derived: 'Rule-based generated',
  ai_generated: 'AI generated',
  calculated: 'Calculated',
  manual: 'Manually added',
};
const STYLE: Record<SourceType, string> = {
  extracted: 'border-slate-300 bg-slate-50 text-slate-700',
  existing: 'border-sky-300 bg-sky-50 text-sky-800',
  derived: 'border-amber-300 bg-amber-50 text-amber-800',
  ai_generated: 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-800',
  calculated: 'border-violet-300 bg-violet-50 text-violet-800',
  manual: 'border-indigo-300 bg-indigo-50 text-indigo-800',
};

/** Where a value came from. Separate from the review status pill, which says whether a person has accepted it. */
export function SourceBadge({ type, rule, pending }: { type?: SourceType | null; rule?: string | null; pending?: boolean }) {
  const t: SourceType = type ?? 'extracted';
  return (
    <span className={`inline-flex whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium ${STYLE[t]}`} title={rule ? `Rule: ${rule}` : undefined}>
      {t === 'ai_generated' && pending ? 'AI generated – needs review' : LABEL[t]}
    </span>
  );
}

/** Shown when the PDF covers several standards: what was kept, or that the chosen standard is not in the PDF. */
export function ScopeBanner({ scope }: { scope?: ScopeInfo | null }) {
  if (!scope?.message) return null;
  return <InlineMessage type={scope.status === 'applied' || scope.status === 'single' ? 'success' : 'error'} text={scope.message} />;
}

/** Fields the PDF did not provide, in plain words. Missing data is not an error; each line says what to do. */
export function MissingInfo({ items }: { items: Array<{ code: string; message: string }> }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="note" aria-label="Missing information">
      <p className="font-medium">Missing information</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        {items.map((m) => <li key={m.code}>{m.message}</li>)}
      </ul>
    </div>
  );
}
