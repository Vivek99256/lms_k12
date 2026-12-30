'use client';

import { Badge } from '@/components/ui/badge';
import { describeSummary, type PeriodFigures, type RevisionDetail } from '@/lib/course-master/lesson-plan-revision';

function figure(value: number | null, unit: string): string {
  return value === null ? 'Not set' : `${value} ${unit}`;
}

function PeriodRow({ label, before, after, unit }: { label: string; before: number | null; after: number | null; unit: string }) {
  const changed = before !== after;
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span>
        <span className="text-muted-foreground">{figure(before, unit)}</span>
        <span className="mx-2 text-muted-foreground" aria-hidden="true">
          to
        </span>
        <span className="font-medium text-foreground">{figure(after, unit)}</span>
        {changed ? <span className="ml-2 text-xs text-warning">(changed)</span> : null}
      </span>
    </div>
  );
}

function ChangeList({ title, added, removed }: { title: string; added: string[]; removed: string[] }) {
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      {added.length === 0 && removed.length === 0 ? (
        <p className="text-sm text-muted-foreground">No changes.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {added.map((item) => (
            <Badge key={`a-${item}`} variant="success">
              Added: {item}
            </Badge>
          ))}
          {removed.map((item) => (
            <Badge key={`r-${item}`} variant="destructive">
              Removed: {item}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

function hoursOf(figures: PeriodFigures): number | null {
  return figures.curriculum_hours;
}

export function RevisionOverview({ detail }: { detail: RevisionDetail }) {
  const before = detail.periods_before;
  const after = detail.periods_after;
  return (
    <section aria-label="Summary of changes" className="space-y-4">
      <p className="text-sm text-foreground">{describeSummary(detail.summary)}</p>
      <div className="space-y-2 rounded-lg border border-border bg-card p-3">
        <h4 className="text-sm font-semibold text-foreground">Periods and hours</h4>
        <PeriodRow label="Periods" before={before.periods} after={after.periods} unit="periods" />
        <PeriodRow label="Teaching time" before={before.teaching_minutes} after={after.teaching_minutes} unit="min" />
        <PeriodRow label="Days in plan" before={before.days_in_plan} after={after.days_in_plan} unit="days" />
        {hoursOf(after) !== null ? (
          <PeriodRow label="Curriculum hours" before={hoursOf(before)} after={hoursOf(after)} unit="hours" />
        ) : null}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ChangeList title="Concepts" added={detail.concepts_added} removed={detail.concepts_removed} />
        <ChangeList title="Learning outcomes" added={detail.outcomes_added} removed={detail.outcomes_removed} />
      </div>
    </section>
  );
}
