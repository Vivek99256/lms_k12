'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Download, FileText, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchOfflinePlan } from '@/lib/videoGeneration/offline/api';
import { DEFAULT_PLAN_OPTIONS, planOptionsSchema, type OfflinePlan, type PlanOptions } from '@/lib/videoGeneration/offline/types';
import { Panel } from './parts';
import { PlanScenes } from './plan-scenes';
import { PlanWarnings } from './plan-warnings';
import { SampleVideoPanel } from './sample-video';

const LANGUAGES = [['auto', 'Same as the stored text'], ['en', 'English'], ['hi', 'Hindi'], ['gu', 'Gujarati']] as const;
const LENGTHS = [['concise', 'Concise (6 to 10 min)'], ['standard', 'Standard (10 to 16 min)'], ['detailed', 'Detailed (16 to 24 min)'], ['custom', 'Set minutes']] as const;
const READINESS: Record<OfflinePlan['readiness']['class'], string> = {
  READY: 'Ready: a full draft could be planned',
  PARTIAL: 'Partial: a draft with gaps',
  NOT_READY: 'Not ready: headings only',
};
const FIELD = 'h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50';

export const minutes = (seconds: number) => `${Math.max(1, Math.round(seconds / 60))} min`;

/** A read-only draft of the offline video: scenes made by fixed rules from stored data, each sentence with its source. */
export function PlanPreview({ chapterId, canCreate = false }: { chapterId: string; canCreate?: boolean }) {
  const [form, setForm] = useState<PlanOptions>(DEFAULT_PLAN_OPTIONS);
  const [request, setRequest] = useState<{ options: PlanOptions; confirmed: number[]; tick: number }>({ options: DEFAULT_PLAN_OPTIONS, confirmed: [], tick: 0 });
  const [loaded, setLoaded] = useState<{ plan: OfflinePlan; raw: unknown } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showScript, setShowScript] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchOfflinePlan(chapterId, request.options, request.confirmed, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setLoaded(result);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded(null);
        setError(cause instanceof Error ? cause.message : "Couldn't make the plan.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [chapterId, request]);

  const ask = (options: PlanOptions, confirmed: number[]) => {
    setLoading(true);
    setError(null);
    setRequest((last) => ({ options, confirmed, tick: last.tick + 1 }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = planOptionsSchema.safeParse(form);
    setProblem(parsed.success ? null : parsed.error.issues[0].message);
    if (parsed.success) ask(parsed.data, request.confirmed);
  };

  const download = () => {
    if (!loaded) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(loaded.raw, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `chapter-${loaded.plan.chapter_id}-draft-plan.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const plan = loaded?.plan;

  return (
    <div className="space-y-4" data-testid="offline-plan-preview">
      <SampleVideoPanel chapterId={chapterId} canCreate={canCreate} confirmed={request.confirmed} />

      <Button type="button" variant="outline" aria-expanded={showScript} onClick={() => setShowScript((shown) => !shown)}>
        <FileText aria-hidden />
        {showScript ? 'Hide script' : 'Show script'}
      </Button>

      {/* Hidden rather than removed, so that what was chosen and loaded stays. */}
      <div className={showScript ? 'space-y-4' : 'hidden'}>
      <p className="text-sm text-muted-foreground">
        The script of the whole chapter, made by fixed rules from what is stored. No AI is used. It is not saved.
      </p>

      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" noValidate>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Language
          <select className={FIELD} value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value as PlanOptions['language'] })}>
            {LANGUAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Length
          <select className={FIELD} value={form.length} onChange={(e) => setForm({ ...form, length: e.target.value as PlanOptions['length'] })}>
            {LENGTHS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {form.length === 'custom' ? (
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Minutes
            <input type="number" min={3} max={60} className={`${FIELD} w-24`} value={form.minutes} aria-invalid={problem !== null}
              onChange={(e) => setForm({ ...form, minutes: e.target.value })} />
          </label>
        ) : null}
        <Button type="submit" disabled={loading}>
          <RefreshCw aria-hidden />
          Update preview
        </Button>
        <Button type="button" variant="outline" onClick={download} disabled={!loaded}>
          <Download aria-hidden />
          Download JSON
        </Button>
        {problem ? <p role="alert" className="w-full text-sm text-destructive">{problem}</p> : null}
      </form>

      {error ? (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3" role="status" aria-label="Making the draft plan">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : plan ? (
        <>
          <Panel title={READINESS[plan.readiness.class]}>
            <p className="text-sm text-foreground">
              {plan.scenes.length} {plan.scenes.length === 1 ? 'scene' : 'scenes'}, about {minutes(plan.duration.estimated_seconds)}
              {plan.parts.length > 0 ? `, in ${plan.parts.length} parts` : ''}.
            </p>
            {plan.readiness.missing.length > 0 ? (
              <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
                {plan.readiness.missing.map((item) => <li key={item.rule}>{item.message}</li>)}
              </ul>
            ) : null}
          </Panel>
          <PlanWarnings plan={plan} confirmed={request.confirmed} onConfirm={(ids) => ask(request.options, ids)} />
          <PlanScenes plan={plan} />
        </>
      ) : null}
      </div>
    </div>
  );
}
