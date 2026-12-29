'use client';

import { Textarea } from '@/components/ui/textarea';
import { EDITABLE_DAY_FIELDS, fieldLabel, type DayField, type DayRecord } from '@/lib/course-master/lesson-plan-revision';
import { RevisionText } from './revision-text';

interface Props {
  /** The original plan's days by day number, shown read-only beside each box. */
  original: Record<number, DayRecord>;
  drafts: Record<number, DayRecord>;
  disabled: boolean;
  onChange: (day: number, field: DayField, value: string) => void;
}

/** The suggested days as editable text boxes, each beside the original text it would replace. */
export function RevisionDayEditor({ original, drafts, disabled, onChange }: Props) {
  const days = Object.keys(drafts)
    .map(Number)
    .sort((a, b) => a - b);
  return (
    <section aria-label="Edit the suggested days" className="space-y-3">
      <h4 className="text-sm font-semibold text-foreground">Edit the suggested days</h4>
      <p className="text-xs text-muted-foreground">Changes are kept in this suggestion only. Your current plan changes when you accept it.</p>
      {days.map((day) => (
        <details key={day} open={days.length === 1} className="rounded-lg border border-border bg-card">
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-foreground">Day {day}</summary>
          <div className="space-y-4 border-t border-border px-3 py-3">
            {EDITABLE_DAY_FIELDS.map((field) => {
              const id = `rev-${day}-${field}`;
              return (
                <div key={field} className="space-y-1.5">
                  <label htmlFor={id} className="text-xs font-semibold text-muted-foreground">
                    {fieldLabel(field)}
                  </label>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-md border border-border bg-muted/40 p-2">
                      <p className="mb-1 text-xs font-medium text-muted-foreground">Original</p>
                      <RevisionText value={original[day]?.[field] ?? ''} />
                    </div>
                    <Textarea
                      id={id}
                      value={drafts[day]?.[field] ?? ''}
                      disabled={disabled}
                      onChange={(event) => onChange(day, field, event.target.value)}
                      className="min-h-20"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      ))}
    </section>
  );
}
