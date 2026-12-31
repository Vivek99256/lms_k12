'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { fetchReportCardExams, sendToReportCard, type ReportCardExam, type ReportCardSummary } from './api';

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.');

/** Sends a published batch to a report-card exam: check first, then send. */
export default function ReportCardPanel({ batchId }: { batchId: number }) {
  const [exams, setExams] = useState<ReportCardExam[] | null>(null);
  const [examId, setExamId] = useState('');
  const [preview, setPreview] = useState<ReportCardSummary | null>(null);
  const [overwrite, setOverwrite] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    fetchReportCardExams(batchId)
      .then((data) => {
        if (!current) return;
        setExams(data.exams);
        setExamId(data.selected ? String(data.selected) : '');
      })
      .catch((e) => current && setError(message(e)));
    return () => {
      current = false;
    };
  }, [batchId]);

  const run = async (dryRun: boolean) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await sendToReportCard(batchId, Number(examId), { dryRun, overwrite });
      if (dryRun) {
        setPreview(result);
      } else {
        setPreview(null);
        setOverwrite([]);
        setNotice(
          `${result.added} added, ${result.updated} updated, ${result.unchanged} unchanged, ${result.kept.length} left as typed.`
        );
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-md border p-4 text-sm" aria-label="Report card">
      <h3 className="font-semibold">Report card</h3>
      {error ? <p role="alert" className="text-destructive">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {exams && exams.length === 0 ? (
        <p className="text-muted-foreground">No report-card exam exists for this class and subject yet.</p>
      ) : null}
      {exams && exams.length > 0 ? (
        <div className="flex flex-wrap items-end gap-3">
          <label>
            <span className="mb-1 block">Report-card exam</span>
            <select
              value={examId}
              onChange={(e) => {
                setExamId(e.target.value);
                setPreview(null);
                setOverwrite([]);
              }}
              className="rounded-md border border-input bg-background px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Choose an exam</option>
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.title} (out of {exam.points})
                </option>
              ))}
            </select>
          </label>
          <Button variant="outline" disabled={busy || !examId} onClick={() => run(true)}>
            Check marks
          </Button>
          <Button disabled={busy || !preview} onClick={() => run(false)}>
            Send to report card
          </Button>
        </div>
      ) : null}
      {preview ? (
        <div className="space-y-2">
          <p>
            {preview.added} to add, {preview.updated} to update, {preview.unchanged} unchanged.
            {preview.kept.length > 0 ? ' These students already have a different mark. Tick the ones to replace.' : ''}
          </p>
          <ul className="space-y-1">
            {preview.kept.map((row) => (
              <li key={row.student_id} className="flex items-center gap-2">
                <Checkbox
                  aria-label={`Replace the mark of ${row.name}`}
                  checked={overwrite.includes(row.student_id)}
                  onCheckedChange={(checked) =>
                    setOverwrite((ids) =>
                      checked === true ? [...ids, row.student_id] : ids.filter((id) => id !== row.student_id)
                    )
                  }
                />
                <span className="tabular-nums">
                  {row.name}: report card {row.current}, scan {row.scanned}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
