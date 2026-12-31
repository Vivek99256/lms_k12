'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import {
  fetchPrayogshalaActivity,
  fetchPrayogshalaReviewQueue,
  publishPrayogshalaActivities,
  type PrayogshalaActivity,
  type PrayogshalaReviewQueue,
} from '../data/prayogshala';

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.');

function Preview({ activity }: { activity: PrayogshalaActivity }) {
  const lists: [string, string[]][] = [
    ['Materials', activity.materials_required],
    ['Procedure', activity.procedure_steps],
  ];
  const texts: [string, string | null][] = [
    ['Objective', activity.objective],
    ['Description', activity.description],
    ['Observation', activity.observation],
    ['Result', activity.result],
    ['Safety', activity.safety_instructions],
  ];
  return (
    <div className="space-y-2 text-sm">
      {texts.map(([label, value]) =>
        value ? (
          <p key={label}>
            <span className="font-medium">{label}: </span>
            {value}
          </p>
        ) : null
      )}
      {lists.map(([label, rows]) =>
        rows.length ? (
          <div key={label}>
            <p className="font-medium">{label}</p>
            <ol className="list-decimal pl-5">
              {rows.map((row, index) => (
                <li key={index}>{row}</li>
              ))}
            </ol>
          </div>
        ) : null
      )}
      {activity.lab_config ? <p className="text-muted-foreground">Includes an interactive lab. Open the chapter to try it.</p> : null}
    </div>
  );
}

export default function PracticalReviewPage() {
  const [page, setPage] = useState(1);
  const [queue, setQueue] = useState<PrayogshalaReviewQueue | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [preview, setPreview] = useState<PrayogshalaActivity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    fetchPrayogshalaReviewQueue(page)
      .then((data) => {
        if (!current) return;
        setQueue(data);
        setError(null);
      })
      .catch((e) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [page, version]);

  const goTo = (next: number) => {
    setQueue(null);
    setSelected([]);
    setPreview(null);
    setPage(next);
  };

  const openPreview = useCallback(async (id: number) => {
    try {
      setPreview(await fetchPrayogshalaActivity(id));
    } catch (e) {
      setError(message(e));
    }
  }, []);

  const publish = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await publishPrayogshalaActivities(selected);
      setNotice(`${result.published} published${result.skipped ? `, ${result.skipped} skipped` : ''}.`);
      setSelected([]);
      setPreview(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const publishable = queue?.items.filter((item) => item.publishable).map((item) => item.id) ?? [];
  const pages = queue ? Math.max(1, Math.ceil(queue.total / queue.per_page)) : 1;

  return (
    <main className="space-y-4 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Practical activities to review</h1>
          <p className="text-sm text-muted-foreground">
            {queue ? `${queue.total} waiting. Nothing is published until you select it.` : 'Loading the queue.'}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/course-master" className={buttonVariants({ variant: 'outline' })}>
            Back to courses
          </Link>
          <Button onClick={publish} disabled={busy || selected.length === 0}>
            {busy ? 'Publishing' : `Publish selected (${selected.length})`}
          </Button>
        </div>
      </header>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {notice ? <p role="status" className="text-sm">{notice}</p> : null}

      {!queue && !error ? <Skeleton className="h-40 w-full" /> : null}
      {queue && queue.items.length === 0 ? <p className="text-sm text-muted-foreground">No activities are waiting for review.</p> : null}

      {queue && queue.items.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <ul className="divide-y rounded-md border">
            <li className="flex items-center gap-3 p-3 text-sm">
              <Checkbox
                aria-label="Select all on this page"
                checked={publishable.length > 0 && selected.length === publishable.length}
                onCheckedChange={(checked) => setSelected(checked === true ? publishable : [])}
              />
              Select all on this page
            </li>
            {queue.items.map((item) => (
              <li key={item.id} className="flex items-start gap-3 p-3">
                <Checkbox
                  aria-label={`Select ${item.title}`}
                  disabled={!item.publishable}
                  checked={selected.includes(item.id)}
                  onCheckedChange={(checked) =>
                    setSelected((ids) => (checked === true ? [...ids, item.id] : ids.filter((id) => id !== item.id)))
                  }
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {[item.standard_name, item.subject_name, item.chapter_name].filter(Boolean).join(' · ')}
                    {item.publishable ? '' : ' · no content yet'}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => openPreview(item.id)}>
                  Preview
                </Button>
              </li>
            ))}
          </ul>
          <section aria-live="polite" className="rounded-md border p-4">
            {preview ? (
              <>
                <h2 className="mb-2 font-semibold">{preview.title}</h2>
                <Preview activity={preview} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Choose preview to read an activity before publishing it.</p>
            )}
          </section>
        </div>
      ) : null}

      {pages > 1 ? (
        <nav className="flex items-center gap-3 text-sm" aria-label="Pages">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => goTo(page - 1)}>
            Previous
          </Button>
          Page {page} of {pages}
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => goTo(page + 1)}>
            Next
          </Button>
        </nav>
      ) : null}
    </main>
  );
}
