'use client';

import { Badge } from '@/components/ui/badge';
import {
  describeSummary,
  revisionStatusLabel,
  type RevisionEvent,
  type RevisionListItem,
  type RevisionStatus,
} from '@/lib/course-master/lesson-plan-revision';

const STATUS_VARIANT: Record<RevisionStatus, 'warning' | 'success' | 'destructive' | 'outline'> = {
  pending: 'warning',
  accepted: 'success',
  rejected: 'destructive',
  superseded: 'outline',
};

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function RevisionStatusBadge({ status }: { status: RevisionStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{revisionStatusLabel(status)}</Badge>;
}

/** Earlier and current suggestions for the chapter, newest first. */
export function RevisionList({ revisions, onOpen }: { revisions: RevisionListItem[]; onOpen: (id: number) => void }) {
  if (revisions.length === 0) return <p className="text-sm text-muted-foreground">No suggestions yet.</p>;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {revisions.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onOpen(item.id)}
            className="flex w-full flex-col gap-1 px-3 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
              Suggestion {item.revision_no}
              <RevisionStatusBadge status={item.status} />
              <span className="text-xs font-normal text-muted-foreground">{formatDate(item.created_at)}</span>
            </span>
            <span className="text-xs text-muted-foreground">{item.reason || describeSummary(item.summary)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What happened to one suggestion: created, edited, accepted or rejected, by whom and when. */
export function RevisionEvents({ events }: { events: RevisionEvent[] }) {
  if (events.length === 0) return null;
  return (
    <section aria-label="Suggestion history" className="space-y-2">
      <h4 className="text-sm font-semibold text-foreground">History of this suggestion</h4>
      <ul className="space-y-1 text-sm">
        {events.map((event, index) => (
          <li key={`${event.event}-${index}`} className="text-muted-foreground">
            <span className="font-medium text-foreground">{event.event.replace(/_/g, ' ')}</span>
            {event.created_at ? ` on ${formatDate(event.created_at)}` : ''}
            {event.user_id ? ` by user ${event.user_id}` : ''}
            {event.note ? `: ${event.note}` : ''}
          </li>
        ))}
      </ul>
    </section>
  );
}
