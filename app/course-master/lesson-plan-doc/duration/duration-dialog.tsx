'use client';

import { useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  chapterStateLabel,
  curriculumKindLabel,
  formatMinutes,
  sourceLabel,
  type DurationResult,
  type DurationView,
} from '@/lib/course-master/lesson-plan-duration';
import { getCurriculumSession } from '../../data/curriculum';
import { fetchLessonPlanDuration } from '../../data/lessonPlanDuration';

interface Props {
  subjectId: string;
  standardId: string;
  chapterId: string;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold text-foreground">{value}</dd>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Body({ view }: { view: DurationView }) {
  const e = view.estimated;
  const c = view.curriculum;
  const s = view.schedule;
  return (
    <div className="space-y-5">
      <Section title="Why this many periods">
        <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
          {view.explanation.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Section>

      {view.conflicts.length > 0 ? (
        <Section title="Allocation conflicts">
          <ul className="space-y-1">
            {view.conflicts.map((x) => (
              <li key={x.code} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {x.message}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Estimated teaching time (what the content needs)">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Total estimated" value={formatMinutes(e.total_minutes)} />
          <Stat label="Explanation" value={formatMinutes(e.explanation_minutes)} hint="Includes shared prerequisite recall and misconceptions" />
          <Stat label="Demonstration" value={formatMinutes(e.demonstration_minutes)} />
          <Stat label="Numerical and guided practice" value={formatMinutes(e.numerical_practice_minutes)} />
          <Stat label="Learning activities" value={formatMinutes(e.activity_minutes)} hint="One common activity per topic" />
          <Stat label="Revision" value={formatMinutes(e.revision_minutes)} />
          <Stat label="Assessment" value={formatMinutes(e.assessment_minutes)} />
          <Stat label="Topics" value={String(view.counts.topics)} />
          <Stat label="Concepts" value={String(view.counts.concepts)} />
        </dl>
      </Section>

      <Section title="Available curriculum time (what the unit allows)">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Curriculum unit" value={c.unit ?? 'No unit matched'} />
          <Stat label="Unit duration" value={c.unit_minutes !== null ? formatMinutes(c.unit_minutes) : 'Not stored'} hint={curriculumKindLabel(c.kind)} />
          <Stat label="Allocated to this chapter" value={c.chapter_allocated_minutes !== null ? formatMinutes(c.chapter_allocated_minutes) : 'Not stored'} hint={sourceLabel(c.source)} />
          <Stat label="Recommended time left unused" value={c.remaining_recommended_minutes !== null ? formatMinutes(c.remaining_recommended_minutes) : 'Not applicable'} />
        </dl>
      </Section>

      <Section title="Periods and days">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="School period" value={`${s.period_minutes} min`} hint={s.period_minutes_source === 'timetable' ? 'From the school timetable' : 'Default length'} />
          <Stat label="Required periods" value={String(s.required_periods)} hint={formatMinutes(s.scheduled_minutes)} />
          <Stat label="Teaching days" value={s.teaching_days !== null ? String(s.teaching_days) : 'Not estimated'} hint={s.teaching_days !== null ? `${s.periods_per_week} periods a week` : s.note} />
          {s.completion_date ? <Stat label="Expected completion" value={s.completion_date} /> : null}
        </dl>
      </Section>

      {view.shared_unit ? (
        <Section title="Shared unit allocation">
          <p className="text-xs text-muted-foreground">
            {formatMinutes(view.shared_unit.unit_minutes)} shared by workload{view.shared_unit.provisional ? ' (provisional until the rest of the unit is known)' : ''}.
            {view.shared_unit.unused_minutes > 0 ? ` ${formatMinutes(view.shared_unit.unused_minutes)} of the unit is not needed by the content and stays unused.` : ''}
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Chapter</TableHead>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Content need</TableHead>
                <TableHead className="text-right">Share</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.shared_unit.chapters.map((ch) => (
                <TableRow key={ch.chapter_id}>
                  <TableCell className="font-medium">{ch.name}</TableCell>
                  <TableCell>{chapterStateLabel(ch.state)}</TableCell>
                  <TableCell className="text-right tabular-nums">{ch.fixed_minutes !== null ? `${formatMinutes(ch.fixed_minutes)} (planned)` : formatMinutes(ch.need_minutes)}</TableCell>
                  <TableCell className="text-right tabular-nums">{ch.share_minutes !== null ? formatMinutes(ch.share_minutes) : 'None'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      ) : null}

      <Section title="Topic-wise minutes">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Topic</TableHead>
              <TableHead className="text-right">Concepts</TableHead>
              <TableHead className="text-right">Minutes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.topics.map((t) => (
              <TableRow key={t.topic}>
                <TableCell className="font-medium">{t.topic}</TableCell>
                <TableCell className="text-right tabular-nums">{t.concepts}</TableCell>
                <TableCell className="text-right tabular-nums">{Math.round(t.minutes)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section title="Concept-wise minutes">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Concept</TableHead>
              <TableHead>How it was worked out</TableHead>
              <TableHead className="text-right">Minutes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.concepts.map((x, i) => (
              <TableRow key={`${x.id ?? i}`}>
                <TableCell className="font-medium">{x.name}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{x.reason}</TableCell>
                <TableCell className="text-right tabular-nums">{Math.round(x.minutes)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}

/** "View duration calculation": loads the read-only calculation when opened and words every figure. */
export function DurationDialog({ subjectId, standardId, chapterId }: Props) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<DurationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const controllerRef = useRef<AbortController | null>(null);

  // Loaded from the open event (not an effect), and cancelled on close, so a closed dialog never keeps a request running.
  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    controllerRef.current?.abort();
    if (!next) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    const session = getCurriculumSession();
    setLoading(true);
    setError(null);
    (session
      ? fetchLessonPlanDuration(session, { subjectId, standardId, chapterId, subInstituteId: session.subInstituteId }, controller.signal)
      : Promise.reject(new Error('Your session is missing or expired. Please sign in again.'))
    )
      .then((r) => setResult(r))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Could not read the duration calculation.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  };
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Clock className="h-4 w-4" />
          View duration calculation
        </Button>
      </DialogTrigger>
      {/* grid-cols-1 lets the column shrink below its longest line, and cells wrap, so the dialog never scrolls sideways. */}
      <DialogContent className="max-h-[85vh] max-w-3xl grid-cols-1 overflow-y-auto overflow-x-hidden break-words [&_td]:whitespace-normal [&_th]:whitespace-normal">
        <DialogHeader>
          <DialogTitle>
            Duration calculation
            {result?.available ? <Badge variant="outline" className="ml-2">{result.chapter.name}</Badge> : null}
          </DialogTitle>
          <DialogDescription>
            Estimated teaching time is what the content needs. Available curriculum time is what the unit allows. They are shown apart and never mixed.
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : result && !result.available ? (
          <p className="text-sm text-muted-foreground">{result.message}</p>
        ) : result ? (
          <Body view={result} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
