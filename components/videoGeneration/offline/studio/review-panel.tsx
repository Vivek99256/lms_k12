'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { DraftAction } from '@/lib/videoGeneration/offline/studio/api';
import type { DraftDetail, OfflineCan } from '@/lib/videoGeneration/offline/studio/types';
import { isCurrent, openWarnings } from '@/lib/videoGeneration/offline/studio/validation';
import { Panel } from '../parts';
import { Field, humanKind } from './fields';

interface ReviewPanelProps {
  detail: DraftDetail;
  can: OfflineCan;
  busy: boolean;
  dirty: boolean;
  onAct: (action: DraftAction, body: { comment?: string }) => void;
}

/** Sending for review, approving, asking for changes, and the record of each. Approving renders and publishes nothing. */
export function ReviewPanel({ detail, can, busy, dirty, onAct }: ReviewPanelProps) {
  const [comment, setComment] = useState('');
  const { draft, validation, reviews } = detail;
  const canSubmit = can.submit && !draft.archived && ['draft', 'validation_failed', 'ready_for_review', 'changes_requested'].includes(draft.status);
  const inReview = !draft.archived && draft.status === 'in_review';
  const own = detail.you_contributed && !detail.self_approval_allowed;
  const canApprove = inReview && can.approve && !own;
  const canReturn = inReview && can.requestChanges;
  const passed = isCurrent(validation) && validation.status === 'passed';
  const open = openWarnings(validation).length;

  return (
    <Panel title="Review and approval" description="Approval records a decision. It publishes nothing; an approved draft can then be made into a video.">
      <div className="space-y-3">
        {canSubmit || canApprove || canReturn ? (
          <Field id="review-comment" label="Comment">
            <Textarea id="review-comment" rows={2} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
          </Field>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {canSubmit ? (
            <Button type="button" disabled={busy || dirty || !passed || draft.status !== 'ready_for_review'} onClick={() => onAct('submit', { comment })}>
              Send for review
            </Button>
          ) : null}
          {canApprove ? (
            <Button type="button" disabled={busy || dirty || !passed || open > 0} onClick={() => onAct('approve', { comment })}>
              Approve draft
            </Button>
          ) : null}
          {canReturn ? (
            <Button type="button" variant="outline" disabled={busy || dirty || comment.trim() === ''} onClick={() => onAct('request-changes', { comment })}>
              Request changes
            </Button>
          ) : null}
        </div>
        {canSubmit && !(passed && draft.status === 'ready_for_review') ? <p className="text-xs text-muted-foreground">Run validation and fix any errors before sending it for review.</p> : null}
        {canApprove && open > 0 ? <p className="text-xs text-muted-foreground">Acknowledge the {open} open warnings, each with a reason, before approving.</p> : null}
        {inReview && can.approve && own ? <p className="text-sm text-muted-foreground">You wrote or changed this draft, so another reviewer has to approve it.</p> : null}
        {inReview && !can.approve ? <p className="text-sm text-muted-foreground">Waiting for someone with the approval permission.</p> : null}
        <div>
          <h4 className="text-sm font-medium text-foreground">History of review</h4>
          {reviews.length === 0 ? <p className="text-sm text-muted-foreground">Not sent for review yet.</p> : null}
          <ol className="space-y-1">
            {reviews.map((event, index) => (
              <li key={index} className="text-sm text-foreground">
                {humanKind(event.action)} · version {event.version} · {event.user} · {event.at}
                {event.comment ? <span className="block whitespace-pre-line text-xs text-muted-foreground">{event.comment}</span> : null}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Panel>
  );
}
