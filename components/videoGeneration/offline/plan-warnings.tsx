import { Button } from '@/components/ui/button';
import type { OfflinePlan } from '@/lib/videoGeneration/offline/types';
import { Panel } from './parts';

/** Warnings whose concepts were held back until the teacher asks for them. */
const HELD_BACK = new Set(['concepts_need_review', 'items_need_confirmation']);

interface PlanWarningsProps {
  plan: OfflinePlan;
  /** Concept ids already included in this preview. */
  confirmed: number[];
  onConfirm: (ids: number[]) => void;
}

export function PlanWarnings({ plan, confirmed, onConfirm }: PlanWarningsProps) {
  if (plan.warnings.length === 0) return null;
  const held = [...new Set(plan.warnings.filter((w) => HELD_BACK.has(w.code)).flatMap((w) => w.concepts.map((c) => c.id)))];
  const include = (ids: number[]) => onConfirm([...new Set([...confirmed, ...ids])]);

  return (
    <Panel
      title="Check before using this draft"
      description="Including a concept applies to this preview only. Nothing is saved."
      actions={
        <div className="flex flex-wrap gap-2">
          {held.length > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => include(held)}>
              Include all {held.length} held back
            </Button>
          ) : null}
          {confirmed.length > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => onConfirm([])}>
              Leave them out again
            </Button>
          ) : null}
        </div>
      }
    >
      <ul className="space-y-3">
        {plan.warnings.map((warning) => (
          <li key={warning.code} className="text-sm text-foreground">
            {warning.message}
            {warning.needs_acknowledgement ? <span className="ml-1 text-xs text-muted-foreground">(you will be asked to accept this before approval)</span> : null}
            {warning.concepts.length > 0 ? (
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  Show {warning.concepts.length} {warning.concepts.length === 1 ? 'concept' : 'concepts'}
                </summary>
                <ul className="mt-1 space-y-1 pl-4">
                  {warning.concepts.map((concept) => (
                    <li key={concept.id} className="flex flex-wrap items-center gap-2 text-xs text-foreground">
                      {concept.name}
                      {HELD_BACK.has(warning.code) ? (
                        <Button type="button" variant="outline" size="xs" onClick={() => include([concept.id])} aria-label={`Include ${concept.name}`}>
                          Include
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
