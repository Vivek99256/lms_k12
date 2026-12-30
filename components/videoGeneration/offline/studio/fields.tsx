import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';

/** Small form pieces of the scene builder. */

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export const selectClass = 'h-8 w-full rounded-lg border border-input bg-background px-2 text-sm text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50';

export const humanKind = (value: string) => value.replace(/_/g, ' ').replace(/^./, (first) => first.toUpperCase());
