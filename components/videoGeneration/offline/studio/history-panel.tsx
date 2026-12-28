'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { listVersions } from '@/lib/videoGeneration/offline/studio/api';
import type { DraftVersion } from '@/lib/videoGeneration/offline/studio/types';
import { Panel } from '../parts';

interface HistoryPanelProps {
  draftId: number;
  current: number;
  approved: number | null;
  canRestore: boolean;
  onRestore: (number: number) => void;
}

/** Saved versions, newest first. Restoring one adds it on top; newer versions stay. */
export function HistoryPanel({ draftId, current, approved, canRestore, onRestore }: HistoryPanelProps) {
  const [versions, setVersions] = useState<DraftVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listVersions(draftId, controller.signal)
      .then((rows) => !controller.signal.aborted && setVersions(rows))
      .catch((cause: unknown) => !controller.signal.aborted && setError(cause instanceof Error ? cause.message : 'Could not load the history.'));
    return () => controller.abort();
  }, [draftId, current]);

  return (
    <Panel title="Version history" description="The last 50 saves are kept, and every version named in a review.">
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {!versions && !error ? <Spinner /> : null}
      <ol className="max-h-72 space-y-2 overflow-y-auto">
        {versions?.map((version) => (
          <li key={version.number} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2">
            <div>
              <p className="text-sm text-foreground">
                Version {version.number}
                {version.number === current ? ' · current' : ''}
                {version.number === approved ? ' · approved' : ''}
              </p>
              <p className="text-xs text-muted-foreground">
                {version.created_by} · {version.created_at}
                {version.summary ? ` · ${version.summary}` : ''}
              </p>
            </div>
            {canRestore && version.number !== current ? (
              <Button type="button" variant="outline" size="xs" onClick={() => onRestore(version.number)} aria-label={`Restore version ${version.number}`}>
                Restore
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
    </Panel>
  );
}
