'use client';

import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { groupConcepts } from '@/lib/videoGeneration/offline/format';
import type { OfflineSourceData } from '@/lib/videoGeneration/offline/types';
import { Nothing, Panel } from './parts';
import { SourceConceptDetail } from './source-concept-detail';

/** Topics and their concepts on one side, the chosen concept's stored intelligence on the other. */
export function SourceConcepts({ data }: { data: OfflineSourceData }) {
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<number | null>(null);
  const groups = useMemo(() => groupConcepts(data, search), [data, search]);
  const concept = data.concepts.find((c) => c.id === chosen) ?? groups.find((g) => g.concepts.length > 0)?.concepts[0] ?? null;

  if (data.concepts.length === 0 && data.topics.length === 0) return <Nothing>This chapter has no topics or concepts.</Nothing>;

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <Panel className="self-start">
        <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a concept" aria-label="Find a concept" />
        <nav aria-label="Topics and concepts" className="mt-3 max-h-[32rem] space-y-3 overflow-auto">
          {groups.length === 0 ? <Nothing>No concept matches.</Nothing> : null}
          {groups.map((group) => (
            <div key={group.key} className={cn(group.depth === 1 && 'pl-3', group.depth > 1 && 'pl-6')}>
              <p className="text-xs font-semibold text-muted-foreground">{group.title}</p>
              {group.concepts.length === 0 ? (
                <p className="px-2 py-1 text-xs text-muted-foreground">No concepts</p>
              ) : (
                <ul className="mt-1 space-y-0.5">
                  {group.concepts.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setChosen(item.id)}
                        aria-current={concept?.id === item.id ? 'true' : undefined}
                        className={cn(
                          'w-full rounded-lg px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                          concept?.id === item.id ? 'bg-muted font-semibold text-foreground' : 'text-foreground',
                        )}
                      >
                        {item.name}
                        {item.intelligence.matched ? null : <span className="block text-xs text-muted-foreground">No intelligence</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </nav>
      </Panel>
      {concept ? <SourceConceptDetail concept={concept} data={data} /> : <Nothing>This chapter has no concepts.</Nothing>}
    </div>
  );
}
