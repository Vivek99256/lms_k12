'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Issue } from '@/lib/videoGeneration/offline/studio/types';
import { cn } from '@/lib/utils';
import { humanKind } from './fields';

interface IssueItemProps {
  issue: Issue;
  canAcknowledge: boolean;
  busy: boolean;
  onOpen: (issue: Issue) => void;
  onAcknowledge: (key: string, reason: string) => void;
}

const SEVERITY = { error: 'Error', warning: 'Warning', info: 'Information' } as const;

/** One finding: what, where, how to fix it, and for a warning the reason someone accepted it. */
export function IssueItem({ issue, canAcknowledge, busy, onOpen, onAcknowledge }: IssueItemProps) {
  const [reason, setReason] = useState('');
  const id = `reason-${issue.key}`;

  return (
    <li className="space-y-1 rounded-lg border border-border p-2">
      <p className="text-sm text-foreground">
        <span className={cn('font-semibold', issue.severity === 'error' && 'text-destructive')}>{SEVERITY[issue.severity]}</span>
        {' · '}{humanKind(issue.category)}
        {issue.scene_number ? ` · scene ${issue.scene_number}` : ''}
        {issue.concept ? ` · ${issue.concept.name}` : ''}
      </p>
      <p className="text-sm text-foreground">{issue.message}</p>
      {issue.detail ? <p className="text-xs text-muted-foreground">{issue.detail}</p> : null}
      {issue.evidence ? <p className="text-xs text-muted-foreground">Matching words (shown to reviewers): “{issue.evidence}”</p> : null}
      {issue.recommendation ? <p className="text-xs text-muted-foreground">What to do: {issue.recommendation}</p> : null}
      <p className="font-mono text-[11px] text-muted-foreground">
        {issue.code}{issue.source ? ` · ${issue.source.table} #${issue.source.id}` : ''}{issue.human_review ? ' · needs a person to check' : ''}
      </p>
      {issue.scene_id && issue.scene_number ? (
        <button type="button" className="text-xs text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => onOpen(issue)}>
          Show scene {issue.scene_number}
        </button>
      ) : null}
      {issue.acknowledgement ? (
        <p className="text-xs text-foreground">Acknowledged by user #{issue.acknowledgement.user_id} on {issue.acknowledgement.at}: {issue.acknowledgement.reason}</p>
      ) : null}
      {canAcknowledge && issue.acknowledgeable && !issue.acknowledgement ? (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={id} className="sr-only">Reason for accepting this warning</label>
          <Input id={id} className="min-w-56 flex-1" placeholder="Why is this acceptable? (at least 10 characters)" maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
          <Button type="button" variant="outline" size="sm" disabled={busy || reason.trim().length < 10} onClick={() => onAcknowledge(issue.key, reason.trim())}>
            Acknowledge warning
          </Button>
        </div>
      ) : null}
    </li>
  );
}
