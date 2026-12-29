'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Clapperboard, Database, ListVideo, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fetchOfflineStatus, type OfflineStatus } from '@/lib/videoGeneration/offline/api';
import { PlanPreview } from './plan-preview';
import { SourceDataTab } from './source-data-tab';
import { SceneBuilder } from './studio/scene-builder';

interface OfflineModeSwitchProps {
  chapterId: string;
  canCreate: boolean;
  /** The AI video screen. */
  children: ReactNode;
}

/**
 * Adds the offline views beside the AI video screen, only when the server says offline mode is on for this user. With it off this renders the
 * AI screen alone. The AI screen, and the scene builder once opened, stay mounted while hidden, so switching views loses nothing.
 */
export function OfflineModeSwitch({ chapterId, canCreate, children }: OfflineModeSwitchProps) {
  const [status, setStatus] = useState<OfflineStatus | null>(null);
  const [view, setView] = useState<'ai' | 'source' | 'plan' | 'builder'>('ai');
  const [builderFor, setBuilderFor] = useState<string | null>(null);
  const enabled = status?.enabled === true;

  useEffect(() => {
    if (!/^\d+$/.test(chapterId)) return;
    const controller = new AbortController();
    fetchOfflineStatus(controller.signal).then((next) => {
      if (!controller.signal.aborted) setStatus(next);
    });
    return () => controller.abort();
  }, [chapterId]);

  const showOffline = enabled && view !== 'ai';

  return (
    <>
      {enabled ? (
        <div role="group" aria-label="Video mode" className="flex flex-wrap gap-2">
          <Button type="button" variant={view === 'ai' ? 'default' : 'outline'} aria-pressed={view === 'ai'} onClick={() => setView('ai')}>
            <Sparkles aria-hidden />
            AI video
          </Button>
          {status.can.viewSource ? (
            <Button type="button" variant={view === 'source' ? 'default' : 'outline'} aria-pressed={view === 'source'} onClick={() => setView('source')}>
              <Database aria-hidden />
              Source data (offline)
            </Button>
          ) : null}
          {status.can.viewPlans ? (
            <>
              <Button type="button" variant={view === 'plan' ? 'default' : 'outline'} aria-pressed={view === 'plan'} onClick={() => setView('plan')}>
                <ListVideo aria-hidden />
                Plan preview (offline)
              </Button>
              <Button type="button" variant={view === 'builder' ? 'default' : 'outline'} aria-pressed={view === 'builder'} onClick={() => { setBuilderFor(chapterId); setView('builder'); }}>
                <Clapperboard aria-hidden />
                Scene builder (offline)
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="space-y-6" hidden={showOffline}>
        {children}
      </div>
      {showOffline && view === 'source' ? <SourceDataTab chapterId={chapterId} canCreate={canCreate && status?.can.create === true} /> : null}
      {/* The key drops one chapter's choices and confirmations when another chapter is opened. */}
      {showOffline && view === 'plan' ? <PlanPreview key={chapterId} chapterId={chapterId} canCreate={status?.can.create === true} /> : null}
      {enabled && builderFor === chapterId ? (
        <div hidden={view !== 'builder'}>
          <SceneBuilder key={chapterId} chapterId={chapterId} can={status.can} installed={status.draftsInstalled} />
        </div>
      ) : null}
    </>
  );
}
