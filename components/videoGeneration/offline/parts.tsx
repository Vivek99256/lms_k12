import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Small layout pieces shared by the source data views. */

export function Panel({ title, description, actions, children, className }: { title?: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border border-border bg-card p-4 text-card-foreground', className)}>
      {title ? (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Nothing({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** Where a piece of text is stored, shown beside it so a teacher can trace it. */
export function SourceRef({ source, extra }: { source: { table: string; id: number | string }; extra?: string }) {
  return (
    <span className="font-mono text-[11px] text-muted-foreground">
      {source.table} #{source.id}
      {extra ? ` · ${extra}` : ''}
    </span>
  );
}
