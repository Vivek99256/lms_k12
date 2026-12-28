'use client';

import { useCallback, useEffect, useState } from 'react';
import { Tabs } from '@base-ui/react/tabs';
import { Check, Copy, Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchOfflineSource } from '@/lib/videoGeneration/offline/api';
import { exportFileName, exportJson } from '@/lib/videoGeneration/offline/format';
import type { OfflineSourceData } from '@/lib/videoGeneration/offline/types';
import { SourceConcepts } from './source-concepts';
import { SourceImages } from './source-images';
import { SourceLessonPlans } from './source-lesson-plans';
import { SourceOutcomes } from './source-outcomes';
import { SourceOverview } from './source-overview';
import { SourceTextbook } from './source-textbook';

interface Loaded {
  chapterId: string;
  data: OfflineSourceData;
  raw: unknown;
}

/** The chapter's source data for offline videos: everything the LMS holds, what is missing, and the JSON itself. Built on each load. */
export function SourceDataTab({ chapterId, canCreate }: { chapterId: string; canCreate: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState('overview');

  useEffect(() => {
    const controller = new AbortController();
    fetchOfflineSource(chapterId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setLoaded({ chapterId, ...result });
        setError(null);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Couldn't load the source data.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [chapterId, tick]);

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    setTick((value) => value + 1);
  }, []);

  // Never show one chapter's data under another while the next is loading.
  const current = loaded?.chapterId === chapterId ? loaded : null;
  const json = () => exportJson(current?.raw);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("The browser didn't allow copying. Use Download instead.");
    }
  };

  const download = () => {
    if (!current) return;
    const url = URL.createObjectURL(new Blob([json()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(current.data.chapter.id);
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4" data-testid="offline-source-data">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Everything stored in the LMS for this chapter. No AI is used, and nothing is added to what is stored.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={refresh} disabled={loading}>
            <RefreshCw aria-hidden />
            Refresh
          </Button>
          <Button type="button" variant="outline" onClick={copy} disabled={!current}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? 'Copied' : 'Copy JSON'}
          </Button>
          <Button type="button" variant="outline" onClick={download} disabled={!current}>
            <Download aria-hidden />
            Download JSON
          </Button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {!current ? (
        loading ? (
          <div className="space-y-3" role="status" aria-label="Loading source data">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : null
      ) : (
        <Tabs.Root value={tab} onValueChange={(value) => setTab(String(value))}>
          <Tabs.List className="flex flex-wrap gap-1 border-b border-border" aria-label="Source data views">
            {[
              ['overview', 'Availability'],
              ['concepts', `Concepts (${current.data.concepts.length})`],
              ['outcomes', 'Goals and outcomes'],
              ['textbook', 'Textbook'],
              ['images', 'Pictures'],
              ['plans', 'Lesson plans'],
              ['json', 'JSON'],
            ].map(([value, label]) => (
              <Tabs.Tab
                key={value}
                value={value}
                className="-mb-px rounded-t-lg border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[active]:border-primary data-[active]:text-foreground"
              >
                {label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <Tabs.Panel value="overview" className="pt-4">
            <SourceOverview data={current.data} />
          </Tabs.Panel>
          <Tabs.Panel value="concepts" className="pt-4">
            <SourceConcepts data={current.data} />
          </Tabs.Panel>
          <Tabs.Panel value="outcomes" className="pt-4">
            <SourceOutcomes curriculum={current.data.curriculum} />
          </Tabs.Panel>
          <Tabs.Panel value="textbook" className="pt-4">
            <SourceTextbook textbook={current.data.textbook} />
          </Tabs.Panel>
          <Tabs.Panel value="images" className="pt-4">
            <SourceImages chapterId={chapterId} images={current.data.images} canCreate={canCreate} onChanged={refresh} />
          </Tabs.Panel>
          <Tabs.Panel value="plans" className="pt-4">
            <SourceLessonPlans plans={current.data.lesson_plans} />
          </Tabs.Panel>
          <Tabs.Panel value="json" className="pt-4">
            <pre tabIndex={0} aria-label="Source data as JSON" className="max-h-[32rem] overflow-auto rounded-xl border border-border bg-muted p-4 font-mono text-xs text-foreground">
              {json()}
            </pre>
          </Tabs.Panel>
        </Tabs.Root>
      )}
    </div>
  );
}
