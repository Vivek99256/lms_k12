'use client';

import { useEffect, useState } from 'react';
import { Download, Film } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { fetchSampleFile, fetchSampleStatus, startSample, type SampleChoice, type SampleStatus } from '@/lib/videoGeneration/offline/sample';
import { Panel } from './parts';
import { SampleChoiceSelect } from './sample-choice';

const POLL_MS = 4000;
const text = (cause: unknown) => (cause instanceof Error ? cause.message : 'Something went wrong. Try again.');

const NONE_CONFIRMED: number[] = [];

/** Makes and plays the video of one topic or concept. It follows the server while the video is being made. */
export function SampleVideoPanel({ chapterId, canCreate, confirmed = NONE_CONFIRMED }: { chapterId: string; canCreate: boolean; confirmed?: number[] }) {
  const [choice, setChoice] = useState<SampleChoice | null>(null);
  const [sample, setSample] = useState<SampleStatus | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [tick, setTick] = useState(0);
  const state = sample?.state;
  const working = state === 'queued' || state === 'running';

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      fetchSampleStatus(chapterId, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return;
          setSample(next);
          setError(null);
          if (next.state === 'queued' || next.state === 'running') timer = setTimeout(check, POLL_MS);
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) setError(text(cause));
        });
    };
    check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [chapterId, tick]);

  useEffect(() => {
    if (state !== 'done') return;
    const controller = new AbortController();
    let url: string | null = null;
    fetchSampleFile(chapterId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setVideo(url);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(text(cause));
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
      setVideo(null);
    };
  }, [chapterId, state]);

  const make = () => {
    if (!choice) return;
    setStarting(true);
    setError(null);
    startSample(chapterId, choice, confirmed)
      .then((next) => {
        setSample(next);
        setTick((n) => n + 1);
      })
      .catch((cause: unknown) => setError(text(cause)))
      .finally(() => setStarting(false));
  };

  return (
    <Panel title="Topic or concept video">
      <p className="text-sm text-muted-foreground">
        A short video of the topic or concept you choose, read by a voice on the school&apos;s own computer. No AI service is used, and it is not saved to the course or published.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {canCreate ? <SampleChoiceSelect chapterId={chapterId} value={choice} onChange={setChoice} disabled={starting || working} /> : null}
        {canCreate ? (
          <Button type="button" onClick={make} disabled={!choice || starting || working}>
            <Film aria-hidden />
            Make video
          </Button>
        ) : null}
        {working ? (
          <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            {sample?.stage ?? 'Starting'}
            {sample && sample.percent > 0 ? ` (${sample.percent}%)` : ''}
          </span>
        ) : null}
      </div>
      {error || state === 'failed' ? (
        <p role="alert" className="mt-3 text-sm text-destructive">{error ?? sample?.message}</p>
      ) : null}
      {video ? (
        <div className="mt-3 space-y-2">
          <video controls src={video} className="aspect-video w-full max-w-3xl rounded-lg border border-border" aria-label="Topic or concept video" />
          <a href={video} download={`chapter-${chapterId}-video.mp4`} className="inline-flex items-center gap-2 rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
            <Download aria-hidden className="size-4" />
            Download video
          </a>
        </div>
      ) : null}
    </Panel>
  );
}
