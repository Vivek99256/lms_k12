'use client';

import { AlertTriangle, ShieldAlert } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { Finding } from '@shared/intelligence-client';

/** This capability's own severity words — see ThresholdRegistry::classify() on the backend. */
const SEVERITY_TONE: Record<string, string> = {
  critical: 'border-red-300 bg-red-50 text-red-800',
  high: 'border-orange-300 bg-orange-50 text-orange-800',
  moderate: 'border-amber-300 bg-amber-50 text-amber-800',
  low: 'border-slate-300 bg-slate-50 text-slate-700',
};

/**
 * One `graph.reason` finding — a live, unpersisted detector result, never a stored
 * recommendation. Mirrors `ExplanationCard`'s visual language (narrative, then the
 * evidence it is built from) so a reader does not have to learn a second pattern for
 * "why was this said" — but the shape underneath is `Finding`, not `ExplanationRecord`:
 * this is a rule-based detector's own signal, not a generated explanation of a record.
 */
export function FindingCard({ finding, className }: { finding: Finding; className?: string }) {
  const tone = SEVERITY_TONE[finding.severity ?? ''] ?? SEVERITY_TONE.low;
  const evidence = (finding.evidence ?? []) as Array<Record<string, unknown>>;

  return (
    <div className={cn('space-y-3 rounded-lg border border-border bg-card p-4', className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={cn('capitalize', tone)}>
            {finding.severity ?? 'unknown'}
          </Badge>
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {finding.domain}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {typeof finding.confidence === 'number' && (
            <Badge variant="outline" className="tabular-nums">
              {Math.round(finding.confidence * 100)}% confidence
            </Badge>
          )}
          {!finding.governed && (
            <Badge variant="secondary" title="A live, real-time read — not yet reviewed by a person.">
              <ShieldAlert aria-hidden className="mr-1 size-3" />
              Not yet reviewed
            </Badge>
          )}
        </div>
      </div>

      <h3 className="text-sm font-semibold text-foreground">{finding.headline}</h3>

      {finding.narrative && (
        <p className="text-sm leading-relaxed text-foreground">{finding.narrative}</p>
      )}

      {finding.graph_path && finding.graph_path.length > 0 && (
        <div className="space-y-1 border-t border-border pt-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Root-cause chain</p>
          <ol className="space-y-1 pl-4 text-xs text-muted-foreground">
            {finding.graph_path.map((step: Record<string, never>, index: number) => {
              const s = step as Record<string, unknown>;
              return (
                <li key={index} className="list-decimal">
                  Concept #{String(s.concept_id ?? '?')}
                  {typeof s.mastery === 'number' ? ` — mastery ${Math.round(s.mastery * 100)}%` : ''}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {evidence.length > 0 && (
        <div className="space-y-1 border-t border-border pt-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Evidence</p>
          <ul className="space-y-1">
            {evidence.map((item, index) => (
              <li key={index} className="list-disc pl-4 text-xs text-muted-foreground">
                {typeof item.summary === 'string' ? item.summary : typeof item.claim === 'string' ? item.claim : JSON.stringify(item)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Shown when `reason()` refused the whole request — a teacher-restriction or tenant-mismatch result. */
export function FindingsRestrictedNotice({ reason, className }: { reason: string | null; className?: string }) {
  return (
    <div className={cn('rounded-lg border border-amber-300 bg-amber-50 p-4', className)}>
      <p className="flex items-start gap-2 text-sm text-amber-900">
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>{reason ?? 'This request is outside your assigned scope.'}</span>
      </p>
    </div>
  );
}
