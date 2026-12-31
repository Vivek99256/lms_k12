'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchMarkingQueue, saveMarks, type MarkingItem, type MarkingQueue } from '../data/exam-marking';

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.');
const field = 'rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring';

function Answer({ item, onSaved }: { item: MarkingItem; onSaved: (note: string) => void }) {
  const [marks, setMarks] = useState(item.marks_awarded === null ? '' : String(item.marks_awarded));
  const [feedback, setFeedback] = useState(item.feedback ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const student = [item.first_name, item.last_name].filter(Boolean).join(' ') || 'Student';
  const value = Number(marks);
  const valid = marks !== '' && Number.isInteger(value) && value >= 0 && value <= item.max_marks;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveMarks(item.id, value, feedback.trim());
      onSaved(`Marks saved for ${student}.`);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="space-y-3 rounded-md border p-4">
      <p className="text-xs text-muted-foreground">
        {[student, item.enrollment_no, item.paper_name].filter(Boolean).join(' · ')}
      </p>
      <p className="text-sm font-medium">{item.question}</p>
      <p className="whitespace-pre-wrap text-sm">{item.answer}</p>
      {item.model_answer ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Model answer</summary>
          <p className="mt-1 whitespace-pre-wrap">{item.model_answer}</p>
        </details>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block">Marks out of {item.max_marks}</span>
          <input
            type="number"
            min={0}
            max={item.max_marks}
            step={1}
            value={marks}
            onChange={(e) => setMarks(e.target.value)}
            className={`${field} w-28 tabular-nums`}
          />
        </label>
        <label className="min-w-48 flex-1 text-sm">
          <span className="mb-1 block">Feedback (optional)</span>
          <input value={feedback} maxLength={500} onChange={(e) => setFeedback(e.target.value)} className={`${field} w-full`} />
        </label>
        <Button onClick={save} disabled={busy || !valid}>
          {busy ? 'Saving' : 'Save marks'}
        </Button>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </li>
  );
}

export default function MarkingQueuePage() {
  const [page, setPage] = useState(1);
  const [marked, setMarked] = useState(false);
  const [queue, setQueue] = useState<MarkingQueue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    fetchMarkingQueue(page, marked)
      .then((data) => {
        if (!current) return;
        setQueue(data);
        setError(null);
      })
      .catch((e) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [page, marked, version]);

  const show = (nextPage: number, nextMarked: boolean) => {
    setQueue(null);
    setNotice(null);
    setPage(nextPage);
    setMarked(nextMarked);
  };

  const pages = queue ? Math.max(1, Math.ceil(queue.total / queue.per_page)) : 1;

  return (
    <main className="space-y-4 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Written answers to mark</h1>
          <p className="text-sm text-muted-foreground">
            {queue ? `${queue.total} ${marked ? 'already marked' : 'waiting'}.` : 'Loading the answers.'}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/course-master" className={buttonVariants({ variant: 'outline' })}>
            Back to courses
          </Link>
          <Button variant="outline" onClick={() => show(1, !marked)}>
            {marked ? 'Show waiting answers' : 'Show marked answers'}
          </Button>
        </div>
      </header>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {notice ? <p role="status" className="text-sm">{notice}</p> : null}
      {!queue && !error ? <Skeleton className="h-40 w-full" /> : null}
      {queue && queue.items.length === 0 ? <p className="text-sm text-muted-foreground">No answers to show.</p> : null}

      {queue && queue.items.length > 0 ? (
        <ul className="space-y-3">
          {queue.items.map((item) => (
            <Answer
              key={item.id}
              item={item}
              onSaved={(note) => {
                setNotice(note);
                setVersion((v) => v + 1);
              }}
            />
          ))}
        </ul>
      ) : null}

      {pages > 1 ? (
        <nav className="flex items-center gap-3 text-sm" aria-label="Pages">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => show(page - 1, marked)}>
            Previous
          </Button>
          Page {page} of {pages}
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => show(page + 1, marked)}>
            Next
          </Button>
        </nav>
      ) : null}
    </main>
  );
}
