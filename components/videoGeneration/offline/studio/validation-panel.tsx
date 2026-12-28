'use client';

import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { clock } from '@/lib/videoGeneration/offline/studio/editor';
import type { DraftDetail } from '@/lib/videoGeneration/offline/studio/types';
import { dashboardCards, STALE_REASON } from '@/lib/videoGeneration/offline/studio/validation';
import { Panel } from '../parts';
import { humanKind } from './fields';

interface ValidationPanelProps {
  detail: DraftDetail;
  canValidate: boolean;
  busy: boolean;
  dirty: boolean;
  onValidate: () => void;
}

/** Where the saved draft stands. Counts of what was found; none of it says the narration is correct. */
export function ValidationPanel({ detail, canValidate, busy, dirty, onValidate }: ValidationPanelProps) {
  const { validation, draft } = detail;
  const overall = !validation ? 'Not validated' : validation.stale ? 'Out of date' : humanKind(draft.status);

  return (
    <Panel
      title="Validation"
      description="Rules run on this server. No AI is used, and passing does not mean the content is accurate."
      actions={canValidate && !draft.archived ? (
        <Button type="button" size="sm" disabled={busy || dirty} onClick={onValidate}>
          <ShieldCheck aria-hidden />
          Run validation
        </Button>
      ) : undefined}
    >
      <div className="space-y-3">
        <p className="text-sm text-foreground" role="status">
          Overall status: <span className="font-medium">{overall}</span>
          {validation ? <span className="text-muted-foreground"> · checked version {validation.version} on {validation.at}</span> : null}
        </p>
        {dirty ? <p className="text-sm text-destructive">Save your changes first. Validation works on the saved draft.</p> : null}
        {validation?.stale ? (
          <p role="alert" className="rounded-lg border border-destructive p-2 text-sm text-destructive">{STALE_REASON[validation.stale]} Run validation again.</p>
        ) : null}
        {validation?.truncated ? <p className="text-sm text-destructive">There were too many findings to list them all.</p> : null}
        {validation ? (
          <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
            {dashboardCards(detail, clock).map((card) => (
              <div key={card.label} className="rounded-lg border border-border p-2">
                <dt className="text-xs text-muted-foreground">{card.label}</dt>
                <dd className="text-sm font-semibold tabular-nums text-foreground">{card.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {validation?.summary.source_data.missing.length ? (
          <p className="text-xs text-muted-foreground">Missing from the chapter data (not a fault of the draft): {validation.summary.source_data.missing.join(' ')}</p>
        ) : null}
        <p className="text-xs text-muted-foreground">No drawing has been verified by rendering it, and no voice exists for offline drafts.</p>
      </div>
    </Panel>
  );
}
