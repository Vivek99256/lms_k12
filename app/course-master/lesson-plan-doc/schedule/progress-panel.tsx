'use client';

import { useCallback, useEffect, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/result/toast';
import {
  fetchChecks,
  fetchClassProgress,
  fetchPlanSchedule,
  recordCheckResult,
} from '../../data/lessonSchedule';
import {
  parsePercent,
  progressLabel,
  studentName,
  type ClassProgress,
  type DivisionSchedule,
  type LessonCheck,
} from '@/lib/course-master/lesson-schedule';
import { getCurriculumSession } from '../../data/curriculum';

/** Lesson checks and class progress for one division. Results are typed by the lesson's teacher; only a recorded result changes mastery (teaching a lesson never does). */
export function ProgressPanel({ lessonPlanId }: { lessonPlanId: number }) {
  const [divisions, setDivisions] = useState<DivisionSchedule[]>([]);
  const [divisionId, setDivisionId] = useState<number | null>(null);
  const [progress, setProgress] = useState<ClassProgress | null>(null);
  const [checks, setChecks] = useState<LessonCheck[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    const session = getCurriculumSession();
    if (!session) return;
    fetchPlanSchedule(session, lessonPlanId)
      .then((plan) => {
        setDivisions(plan.divisions);
        setDivisionId((current) => current ?? plan.divisions[0]?.division_id ?? null);
        setLoading(false);
      })
      .catch((e: Error) => {
        setError(e.message);
        setLoading(false);
      });
  }, [lessonPlanId]);

  const load = useCallback(async () => {
    const session = getCurriculumSession();
    const division = divisions.find((d) => d.division_id === divisionId);
    if (!session || !division) return;
    try {
      setProgress(await fetchClassProgress(session, lessonPlanId, division.division_id));
      // One lesson check per teaching period of this division; the lessons already taught are the ones a teacher records against.
      const periods = division.periods.filter((p) => p.status === 'completed' || p.status === 'in_progress');
      const lists = await Promise.all(periods.map((p) => fetchChecks(session, p.id).catch(() => [] as LessonCheck[])));
      setChecks(lists.flat());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the class progress.');
    }
  }, [divisions, divisionId, lessonPlanId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(check: LessonCheck, studentId: number) {
    const key = `${check.id}:${studentId}`;
    const percent = parsePercent(drafts[key] ?? '');
    if (percent === null) {
      toast.error('Enter a result from 0 to 100.');
      return;
    }
    const session = getCurriculumSession();
    if (!session) return;
    setSaving(key);
    try {
      toast.success(await recordCheckResult(session, check.id, studentId, percent));
      setDrafts((d) => ({ ...d, [key]: '' }));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save this result. Try again.');
    } finally {
      setSaving(null);
    }
  }

  if (loading) return <Skeleton className="mt-4 h-24 w-full" />;
  if (divisions.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" aria-labelledby="lesson-progress-title" data-testid="lesson-progress">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-muted-foreground" aria-hidden />
          <h2 id="lesson-progress-title" className="text-[16px] font-semibold text-foreground">Lesson checks and class progress</h2>
        </div>
        <div className="flex gap-1">
          {divisions.map((d) => (
            <Button key={d.division_id} size="sm" variant={d.division_id === divisionId ? 'default' : 'outline'} onClick={() => setDivisionId(d.division_id)}>
              Division {d.division}
            </Button>
          ))}
        </div>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {progress ? (
        <>
          <p className="mb-2 text-xs text-muted-foreground">
            {progress.students} students · {progress.reinforce} need reinforcement · {progress.pending} concepts not checked yet. Teaching a lesson does not count as mastery.
          </p>
          <ul className="space-y-2" data-testid="concept-progress">
            {progress.concepts.map((c) => (
              <li key={c.concept_id} className="rounded-lg border border-border px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{c.concept}</span>
                  <span className="text-xs text-muted-foreground">{progressLabel(c.status)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {c.taught ? 'Taught' : 'Not taught'} · checked {c.assessed} of {c.students} · mastered {c.mastered}{c.average_percent !== null ? ` · class average ${Math.round(c.average_percent)}%` : ''}
                </p>
                {c.needs_reinforcement.length > 0 ? (
                  <p className="mt-1 text-xs text-foreground" data-testid="reinforce">
                    Needs reinforcement: {c.needs_reinforcement.map((id) => studentName(progress.names, id)).join(', ')}
                    {c.remedial.length > 0 ? ` Remedial resource: ${c.remedial.map((r) => `${r.title}${r.status === 'requires_review' ? ' (publish it under Resources first)' : ''}`).join(', ')}.` : ' No remedial resource is linked to this plan yet.'}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {checks.map((check) => (
        <div key={check.id} className="mt-4" data-testid="lesson-check">
          <h3 className="text-sm font-semibold text-foreground">{check.title}</h3>
          <ul className="mt-1 divide-y divide-border">
            {check.students.map((s) => {
              const key = `${check.id}:${s.id}`;
              return (
                <li key={s.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                  <span>{s.name}{s.percent !== null ? <span className="ml-2 text-xs text-muted-foreground">recorded {Math.round(s.percent)}%</span> : null}</span>
                  <span className="flex items-center gap-1">
                    <Input
                      aria-label={`Result for ${s.name}`}
                      className="h-8 w-20"
                      inputMode="decimal"
                      placeholder="0 to 100"
                      value={drafts[key] ?? ''}
                      onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                    />
                    <Button size="sm" variant="outline" disabled={saving === key} onClick={() => void save(check, s.id)}>Save result</Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
