'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import {
  fetchEvaluationWorkerStatus,
  startEvaluationWorker,
  type ExamEvaluationWorkerStatus,
} from './api';

/**
 * Live status and one-click Start fallback for the dedicated `exam-evaluation` queue worker.
 *
 * The backend auto-starts the worker when an evaluation job is dispatched, and this banner
 * lets authorized staff see pending jobs, confirm health, or manually start the worker if
 * the environment stopped it.
 */
export default function EvaluationWorkerBanner({
  hasQueued = false,
  onStarted,
}: {
  hasQueued?: boolean;
  onStarted?: () => void;
}) {
  const [status, setStatus] = useState<ExamEvaluationWorkerStatus | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const data = await fetchEvaluationWorkerStatus();
      if (!alive.current) return;
      setStatus(data);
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
    status?.state === 'starting'
      ? 2000
      : hasQueued || (status?.waiting ?? 0) > 0 || status?.state === 'busy'
        ? 4000
        : 15000;

  useEffect(() => {
    const timer = setInterval(() => void load(), pollMs);
    return () => clearInterval(timer);
  }, [load, pollMs]);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const data = await startEvaluationWorker();
      if (!alive.current) return;
      setStatus(data);
      if (data.started) {
        toast.success('Worker started', 'Queued answer sheets will be processed shortly.');
      } else {
        toast.info('Worker already running', 'The exam evaluation worker is active.');
      }
      onStarted?.();
      setTimeout(() => void load(), 1500);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not start the exam evaluation worker.';
      if (alive.current) setError(message);
      toast.error('Start failed', message);
    } finally {
      if (alive.current) setStarting(false);
    }
  }

  if (error && !status) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
        <span>Evaluation worker status unavailable: {error}</span>
      </div>
    );
  }

  if (!status || status.state === 'inline') return null;

  if (status.state === 'not_detected') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
      >
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-medium">Exam evaluation worker is not running</p>
            <p className="mt-0.5 text-amber-800">
              {status.waiting > 0
                ? `${status.waiting} job${status.waiting === 1 ? '' : 's'} waiting in the ${status.queue} queue.`
                : `Queued answer sheets won’t be read or marked until the ${status.queue} worker is started.`}
            </p>
            {error ? <p className="mt-1 text-red-700">{error}</p> : null}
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
        className="flex items-center gap-2 rounded-[12px] border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs text-sky-900"
      >
        <Loader2 className="size-3.5 animate-spin text-sky-600" aria-hidden="true" />
        <span>
          Starting exam evaluation worker…
          {status.waiting > 0 ? ` (${status.waiting} job${status.waiting === 1 ? '' : 's'} queued)` : ''}
        </span>
      </div>
    );
  }

  // Keep idle screens quiet when nothing is queued or processing.
  if (!hasQueued && status.waiting === 0 && status.reserved === 0 && status.state !== 'busy') {
    return null;
  }

  return (
    <div className="flex items-center gap-2 rounded-[12px] border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900">
      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
      <span>
        {status.state === 'busy'
          ? 'Exam evaluation worker is processing'
          : 'Exam evaluation worker is running'}
        {status.waiting > 0 ? ` · ${status.waiting} waiting` : ''}
        {status.reserved > 0 ? ` · ${status.reserved} active` : ''}
      </span>
    </div>
  );
}
