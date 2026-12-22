'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import { IdmsApi, type PdfExtractionWorkerStatus } from '@/app/documents/_lib/idms-api';

/**
 * Live status and one-click Start control for the dedicated `pdf-extraction` queue worker.
 *
 * Shown in the Textbooks / Curriculum screen so a user whose uploaded PDF stays in "Queued"
 * can see immediately when no worker is listening and start it without shell access.
 */
export function ExtractionWorkerBanner({
  hasQueued = false,
  alwaysShow = false,
  onStarted,
}: {
  hasQueued?: boolean;
  /** Keep a Running / Stopped line on screen even when nothing is queued. */
  alwaysShow?: boolean;
  onStarted?: () => void;
}) {
  const [status, setStatus] = useState<PdfExtractionWorkerStatus | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const res = await IdmsApi.getExtractionWorkerStatus();
      if (!alive.current) return;
      setStatus(res.data);
      setError(null);
    } catch (e) {
      if (!alive.current) return;
      setError(e instanceof Error ? e.message : 'Could not check worker status.');
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const init = setTimeout(() => void load(), 0);
    return () => {
      alive.current = false;
      clearTimeout(init);
    };
  }, [load]);

  const pollMs =
    status?.state === 'starting' ? 2000 : hasQueued || (status?.waiting ?? 0) > 0 || status?.state === 'busy' ? 4000 : 15000;

  useEffect(() => {
    const timer = setInterval(() => void load(), pollMs);
    return () => clearInterval(timer);
  }, [load, pollMs]);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const res = await IdmsApi.startExtractionWorker();
      if (!alive.current) return;
      setStatus(res.data);
      if (res.data.started) {
        toast.success('Worker started', 'Queued PDF extraction jobs will be picked up shortly.');
      } else {
        toast.info('Worker already running', 'The PDF extraction worker is active.');
      }
      onStarted?.();
      setTimeout(() => void load(), 1500);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not start the PDF extraction worker.';
      if (alive.current) setError(message);
      toast.error('Start failed', message);
    } finally {
      if (alive.current) setStarting(false);
    }
  }

  if (error && !status) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <span>Worker status unavailable: {error}</span>
      </div>
    );
  }

  if (!status || status.state === 'inline') return null;

  if (status.state === 'not_detected') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
      >
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-medium">PDF extraction worker: Stopped</p>
            <p className="mt-0.5 text-amber-800">
              {status.waiting > 0
                ? `${status.waiting} job${status.waiting === 1 ? '' : 's'} waiting in the ${status.queue} queue.`
                : `Queued textbooks and curriculum PDFs won’t be processed until the ${status.queue} worker is started.`}
            </p>
            {error && <p className="mt-1 text-red-700">{error}</p>}
          </div>
        </div>
        <Button size="sm" onClick={() => void handleStart()} disabled={starting}>
          {starting ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
          {starting ? 'Starting…' : 'Start worker'}
        </Button>
      </div>
    );
  }

  if (status.state === 'starting') {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900"
      >
        <Loader2 className="size-3.5 animate-spin text-sky-600" aria-hidden="true" />
        <span>
          PDF extraction worker: Starting…
          {status.waiting > 0 ? ` (${status.waiting} job${status.waiting === 1 ? '' : 's'} queued)` : ''}
        </span>
      </div>
    );
  }

  // Only show the healthy pill when there's active/waiting work so idle screens stay quiet.
  if (!alwaysShow && !hasQueued && status.waiting === 0 && status.reserved === 0 && status.state !== 'busy') {
    return null;
  }

  return (
    <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
      <span>
        {status.state === 'busy' ? 'PDF extraction worker: Running, processing a document' : 'PDF extraction worker: Running'}
        {status.waiting > 0 ? ` · ${status.waiting} waiting` : ''}
        {status.reserved > 0 ? ` · ${status.reserved} active` : ''}
      </span>
    </div>
  );
}
