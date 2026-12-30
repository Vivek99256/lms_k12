'use client';

import { Loader2, Sparkles } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import type { AiInfo } from '@/lib/documents/curriculum-data';

const KIND_LABEL: Record<keyof AiInfo['missing'], string> = { goals: 'curricular goals', competencies: 'competencies', outcomes: 'learning outcomes' };

/**
 * Hybrid generation. Only the kinds the PDF does not state are offered, and only for the chosen standard. Nothing is
 * stored: suggestions arrive marked "AI generated – needs review" for a teacher to edit, approve or reject. Periods,
 * hours and teachers never use AI. With no AI service the offline suggestions and manual entry remain.
 */
export function CurriculumAiPanel({ ai, busy, readOnly, notice, onGenerate }: {
  ai: AiInfo;
  busy: boolean;
  readOnly: boolean;
  notice: { tone: 'success' | 'info' | 'error'; text: string } | null;
  onGenerate: (force: boolean) => void;
}) {
  if (!ai.any_missing) return null;
  const kinds = (Object.keys(ai.missing) as Array<keyof AiInfo['missing']>).filter((k) => ai.missing[k]).map((k) => KIND_LABEL[k]);
  const dropped = ai.dropped ? Object.values(ai.dropped).reduce((a, b) => a + b, 0) : 0;
  return (
    <section className="space-y-2 rounded border border-fuchsia-200 bg-fuchsia-50 px-3 py-3" aria-label="Generate missing curriculum records">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 text-xs text-slate-800">
          <p className="font-medium">The PDF does not state: {kinds.join(', ')}.</p>
          <p className="text-slate-600">
            {ai.has_saved
              ? `AI suggestions were saved${ai.generated_at ? ` on ${new Date(ai.generated_at).toLocaleString()}` : ''}${ai.model ? ` (${ai.model})` : ''}${dropped ? `; ${dropped} answer(s) that could not be traced to the PDF were left out` : ''}. They need your review.`
              : 'Offline suggestions are shown now. You can ask the AI service for better ones based on the PDF text; they are never stored until you approve them.'}
          </p>
        </div>
        {!readOnly && (
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || ai.needs_standard} onClick={() => onGenerate(false)}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} {ai.has_saved ? 'Use saved AI suggestions' : 'Generate missing records with AI'}
            </Button>
            {ai.has_saved && (
              <Button size="sm" variant="outline" disabled={busy || ai.needs_standard} onClick={() => onGenerate(true)}>Generate again</Button>
            )}
          </div>
        )}
      </div>
      {ai.auto && ai.auto.status !== 'generated' && ai.auto.status !== 'cached' && ai.auto.message && (
        <p className="text-xs text-amber-800">Automatic generation after extraction: {ai.auto.message} Extracted records are kept; use the button to try again.</p>
      )}
      {ai.rebuild && (
        <p className="text-xs text-slate-600">
          Last re-extraction: outcomes {ai.rebuild.before.outcomes} before, {ai.rebuild.after.outcomes} now. {ai.rebuild.outcomes.carried_over} re-linked to your decisions
          {ai.rebuild.outcomes.only_before > 0 ? `, ${ai.rebuild.outcomes.only_before} from the earlier run have no match (${ai.rebuild.outcomes.only_before_pdf_stated} stated in the PDF)` : ''}
          {ai.rebuild.decisions_without_record.length > 0 ? `; ${ai.rebuild.decisions_without_record.length} decisions kept but need a manual look` : ''}. Nothing was deleted.
        </p>
      )}
      {ai.needs_standard &&<p className="text-xs text-slate-600">Choose the standard first, so suggestions are made for that standard only.</p>}
      {notice && <InlineMessage type={notice.tone} text={notice.text} />}
    </section>
  );
}
