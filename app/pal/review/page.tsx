'use client';

import { useCallback, useEffect, useState } from 'react';
import { API_BASE_URL } from '@/app/components/utils/api_url';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

/**
 * Teacher marking for online exam and PAL answers the system cannot check (written answers and unreadable submissions). Until a
 * teacher marks one it earns nothing and is not counted against the student.
 */
interface PendingAnswer {
  answer_id: number;
  student: string;
  enrollment_no: string | null;
  question: string;
  response: string;
  model_answer: string;
  marks: number;
}

export default function PalReviewPage() {
  const [items, setItems] = useState<PendingAnswer[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/pal/review/pending`, {
          headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        });
        const body = (await response.json()) as { data?: PendingAnswer[]; message?: string };
        if (!response.ok) throw new Error(body.message || 'Could not load the answers.');
        if (!cancelled) setItems(body.data ?? []);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load the answers.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const mark = useCallback(async (answerId: number, correct: boolean) => {
    setBusy(answerId);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/api/pal/review/${answerId}`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ correct }),
      });
      const body = (await response.json()) as { message?: string };
      // 409: someone else marked it first; it leaves the list either way.
      if (!response.ok && response.status !== 409) throw new Error(body.message || 'Could not save the mark.');
      setItems((current) => (current ?? []).filter((item) => item.answer_id !== answerId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the mark.');
    } finally {
      setBusy(null);
    }
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">Answers awaiting review</h1>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!items && !error && <Spinner aria-label="Loading answers" />}
      {items?.length === 0 && <p className="text-sm text-muted-foreground">No answers are waiting for review.</p>}
      {items?.map((item) => (
        <article key={item.answer_id} className="space-y-2 rounded-lg border border-border p-4">
          <p className="text-xs text-muted-foreground">
            {item.student}
            {item.enrollment_no ? ` (${item.enrollment_no})` : ''} · {item.marks} mark{item.marks === 1 ? '' : 's'}
          </p>
          <p className="whitespace-pre-line text-sm font-medium">{item.question}</p>
          <p className="whitespace-pre-line text-sm">Student answer: {item.response || 'Nothing recorded'}</p>
          {item.model_answer && (
            <p className="whitespace-pre-line text-sm text-muted-foreground">Model answer: {item.model_answer}</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" disabled={busy !== null} onClick={() => void mark(item.answer_id, true)}>
              Mark correct
            </Button>
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void mark(item.answer_id, false)}>
              Mark incorrect
            </Button>
          </div>
        </article>
      ))}
    </div>
  );
}
