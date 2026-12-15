'use client';

import type { FleetAgent } from '@/lib/intelligence/client';
import { CONTROL_LABEL, scalarOutputs } from './modules';

const HEALTH_CLASS: Record<string, string> = {
  running: 'border-primary/40 bg-primary/10 text-primary',
  active: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700',
  idle: 'border-border bg-muted text-muted-foreground',
  stopped: 'border-border bg-muted text-muted-foreground',
  failing: 'border-destructive/40 bg-destructive/10 text-destructive',
  stalled: 'border-amber-500/40 bg-amber-500/10 text-amber-700',
  unavailable: 'border-destructive/40 bg-destructive/10 text-destructive',
};

export function Badge({ health }: { health: string }) {
  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 text-xs font-medium ${HEALTH_CLASS[health] ?? HEALTH_CLASS.idle}`}>
      {health}
    </span>
  );
}

export function ControlBadge({ control }: { control?: string }) {
  if (!control) return null;
  return (
    <span className="inline-block rounded border border-border bg-background px-1.5 py-0.5 text-xs text-muted-foreground">
      {CONTROL_LABEL[control] ?? control}
    </span>
  );
}

export function Chips({ outputs }: { outputs: FleetAgent['outputs'] }) {
  const items = scalarOutputs(outputs);
  if (items.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map(([k, v]) => (
        <span key={k} className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[11px]">
          {k}: <span className="font-medium">{v}</span>
        </span>
      ))}
    </span>
  );
}

export function Notice({ children, tone = 'error' }: { children: React.ReactNode; tone?: 'error' | 'info' }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : undefined}
      className={`rounded border p-3 text-sm ${
        tone === 'error' ? 'border-destructive/40 bg-destructive/5 text-destructive' : 'border-border bg-muted/40 text-muted-foreground'
      }`}
    >
      {children}
    </p>
  );
}

export function Scroll({ children }: { children: React.ReactNode }) {
  return <div className="overflow-x-auto rounded border border-border">{children}</div>;
}
