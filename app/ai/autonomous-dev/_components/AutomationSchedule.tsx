'use client';

/**
 * How often a generated automation runs by itself. The server's scheduler does the running; this only sets the interval.
 * "Only when I press Start" is no schedule at all.
 */

export const SCHEDULE_CHOICES: Array<{ minutes: number; label: string }> = [
  { minutes: 5, label: 'Every 5 minutes' },
  { minutes: 10, label: 'Every 10 minutes' },
  { minutes: 15, label: 'Every 15 minutes' },
  { minutes: 30, label: 'Every 30 minutes' },
  { minutes: 60, label: 'Every hour' },
  { minutes: 1440, label: 'Once a day' },
];

export function ScheduleSelect({ value, onChange, disabled = false, label = 'Repeat by itself' }: {
  value: number | null;
  onChange: (minutes: number | null) => void;
  disabled?: boolean;
  label?: string;
}) {
  const known = value === null || SCHEDULE_CHOICES.some((c) => c.minutes === value);
  return (
    <label className="inline-flex flex-wrap items-center gap-2 text-xs font-medium text-foreground">
      {label}
      <select
        value={value ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        className="h-8 rounded border border-border bg-background px-2 text-xs font-normal"
      >
        <option value="">Only when I press Start</option>
        {!known && <option value={value ?? ''}>Every {value} minutes</option>}
        {SCHEDULE_CHOICES.map((c) => <option key={c.minutes} value={c.minutes}>{c.label}</option>)}
      </select>
    </label>
  );
}
