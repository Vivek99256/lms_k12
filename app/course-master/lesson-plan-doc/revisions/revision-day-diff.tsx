'use client';

import { Badge } from '@/components/ui/badge';
import { changedDays, dayStatusLabel, fieldLabel, type DayDiff, type DayStatus } from '@/lib/course-master/lesson-plan-revision';
import { RevisionText } from './revision-text';

const STATUS_VARIANT: Record<DayStatus, 'success' | 'destructive' | 'warning' | 'outline'> = {
  added: 'success',
  removed: 'destructive',
  changed: 'warning',
  unchanged: 'outline',
};

function DayCard({ day }: { day: DayDiff }) {
  const fields = Object.entries(day.fields);
  return (
    <details open={day.status !== 'unchanged'} className="rounded-lg border border-border bg-card">
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-semibold text-foreground">
        Day {day.day}
        <Badge variant={STATUS_VARIANT[day.status]}>{dayStatusLabel(day.status)}</Badge>
      </summary>
      <div className="space-y-3 border-t border-border px-3 py-3">
        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">No field changes to show for this day.</p>
        ) : (
          fields.map(([name, change]) => (
            <div key={name} className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">{fieldLabel(name)}</p>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-md border border-border bg-muted/40 p-2">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">Original</p>
                  <RevisionText value={change.before} />
                </div>
                <div className="rounded-md border border-primary/30 bg-primary/5 p-2">
                  <p className="mb-1 text-xs font-medium text-primary">Suggested</p>
                  <RevisionText value={change.after} />
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </details>
  );
}

export function RevisionDayDiff({ days }: { days: DayDiff[] }) {
  const changed = changedDays(days);
  const unchanged = days.length - changed.length;
  return (
    <section aria-label="Day-wise changes" className="space-y-2">
      <h4 className="text-sm font-semibold text-foreground">Day-wise changes</h4>
      {changed.length === 0 ? <p className="text-sm text-muted-foreground">No day changes.</p> : null}
      {changed.map((day) => (
        <DayCard key={day.day} day={day} />
      ))}
      {unchanged > 0 ? (
        <p className="text-xs text-muted-foreground">{unchanged === 1 ? '1 day is unchanged.' : `${unchanged} days are unchanged.`}</p>
      ) : null}
    </section>
  );
}
