'use client';

import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Validation } from '@/lib/videoGeneration/offline/studio/types';
import { Panel } from '../parts';

interface CoveragePanelProps {
  coverage: Validation['coverage'];
  readOnly: boolean;
  onAddForConcept: (concept: { id: number; name: string }) => void;
}

const STATUS = {
  covered: 'Covered', partial: 'Partly covered', missing: 'Missing', held_back: 'Held back', teacher_supplied: 'Teacher supplied',
  unverified: 'Unverified', not_applicable: 'Not applicable',
} as const;

/** What the enabled scenes cover, from each scene's type and concept links. */
export function CoveragePanel({ coverage, readOnly, onAddForConcept }: CoveragePanelProps) {
  return (
    <Panel title="Educational coverage" description="A concept counts only when a scene explains it. A name in a title does not count.">
      <div className="space-y-1">
        {coverage.map((group) => {
          const done = group.items.filter((item) => item.status === 'covered' || item.status === 'teacher_supplied').length;
          const applicable = group.items.filter((item) => item.status !== 'not_applicable').length;
          return (
            <details key={group.key} className="rounded-lg border border-border p-2" open={group.key === 'concepts'}>
              <summary className="cursor-pointer text-sm font-medium text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                {group.label} <span className="font-normal text-muted-foreground">· {applicable ? `${done} of ${applicable} covered` : 'Not applicable'}</span>
              </summary>
              {group.note ? <p className="mt-1 text-xs text-muted-foreground">{group.note}</p> : null}
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto" tabIndex={0} aria-label={group.label}>
                {group.items.map((item, index) => (
                  <li key={item.id ?? index} className="text-sm text-foreground">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{item.name || 'Unnamed'}</span>
                      <span className="text-xs text-muted-foreground">{STATUS[item.status]}{item.flagged ? ' · flagged' : ''}{item.placeholder ? ' · stored text is template filler' : ''}</span>
                    </div>
                    {group.key === 'concepts' && item.stored_definition ? (
                      <p className="text-xs text-muted-foreground">Stored text (check it, and do not copy textbook sentences): {item.stored_definition}</p>
                    ) : null}
                    {group.key === 'concepts' && !readOnly && item.id !== null && (item.status === 'missing' || item.status === 'held_back') ? (
                      <Button type="button" variant="outline" size="xs" onClick={() => onAddForConcept({ id: item.id as number, name: item.name })}>
                        <Plus aria-hidden />
                        Write a scene for it
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </Panel>
  );
}
