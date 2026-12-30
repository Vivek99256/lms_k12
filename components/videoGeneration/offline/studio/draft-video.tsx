'use client';

import { useEffect, useState } from 'react';
import { Download, Film, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { cancelDraftVideo, DEFAULT_VOICE, fetchDraftVideoFile, fetchDraftVideoStatus, startDraftVideo, type SampleStatus } from '@/lib/videoGeneration/offline/sample';
import { Panel } from '../parts';
import { VoiceControls } from '../voice-controls';

const POLL_MS = 4000;
const text = (cause: unknown) => (cause instanceof Error ? cause.message : 'Something went wrong. Try again.');

interface DraftVideoPanelProps {
  chapterId: string;
  draftId: number;
  /** The draft is approved, saved and not archived. */
  ready: boolean;
  canCreate: boolean;
}

/** Makes and plays the video of an approved draft. It follows the server while the video is being made. */
export function DraftVideoPanel({ chapterId, draftId, ready, canCreate }: DraftVideoPanelProps) {
  const [status, setStatus] = useState<SampleStatus | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [tick, setTick] = useState(0);
  const [voice, setVoice] = useState(DEFAULT_VOICE);
  const state = status?.state;
  const working = state === 'queued' || state === 'running';

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      fetchDraftVideoStatus(draftId, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return;
          setStatus(next);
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
  }, [draftId, tick]);

  useEffect(() => {
    if (state !== 'done') return;
    const controller = new AbortController();
    let url: string | null = null;
    fetchDraftVideoFile(draftId, controller.signal)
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
  }, [draftId, state]);

  const make = () => {
    setStarting(true);
    setError(null);
    startDraftVideo(draftId, voice)
      .then((next) => {
        setStatus(next);
        setTick((n) => n + 1);
      })
      .catch((cause: unknown) => setError(text(cause)))
      .finally(() => setStarting(false));
  };

  const cancel = () => {
    cancelDraftVideo(draftId)
      .then((next) => {
        setStatus(next);
        setTick((n) => n + 1);
      })
      .catch((cause: unknown) => setError(text(cause)));
  };

  return (
    <Panel title="Draft video">
      <p className="text-sm text-muted-foreground">
        The approved scenes, read by a voice on the school&apos;s own computer. No AI service is used. The finished video is saved to the course library, hidden from students. A full chapter can take a long time.
      </p>
      {canCreate ? (
        <div className="mt-3">
          <VoiceControls chapterId={chapterId} value={voice} onChange={setVoice} disabled={starting || working} />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {canCreate ? (
          <Button type="button" onClick={make} disabled={!ready || starting || working}>
            <Film aria-hidden />
            Make video
          </Button>
        ) : null}
        {working && canCreate ? (
          <Button type="button" variant="outline" onClick={cancel}>
            <X aria-hidden />
            Cancel
          </Button>
        ) : null}
        {working ? (
          <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            {status?.stage ?? 'Starting'}
            {status && status.percent > 0 ? ` (${status.percent}%)` : ''}
          </span>
        ) : null}
      </div>
      {canCreate && !ready ? <p className="mt-2 text-xs text-muted-foreground">Save and approve the draft to make its video.</p> : null}
      {error || state === 'failed' ? (
        <p role="alert" className="mt-3 text-sm text-destructive">{error ?? status?.message}</p>
      ) : null}
      {state === 'done' && status?.content_id ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">Saved to the course library as item {status.content_id}. It is hidden from students.</p>
      ) : null}
      {state === 'done' && status?.message ? <p role="alert" className="mt-3 text-sm text-destructive">{status.message}</p> : null}
      {video ? (
        <div className="mt-3 space-y-2">
          <video controls src={video} className="aspect-video w-full max-w-3xl rounded-lg border border-border" aria-label="Draft video" />
          <a href={video} download={`draft-${draftId}-video.mp4`} className="inline-flex items-center gap-2 rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
            <Download aria-hidden className="size-4" />
            Download video
          </a>
        </div>
      ) : null}
    </Panel>
  );
}
