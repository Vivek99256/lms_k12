'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, FileText, Loader2, Search, TriangleAlert } from 'lucide-react';

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { IntelligenceContext } from '@/lib/intelligence/client';
import { EXAM_ASSESSMENT_AI_STACK_ROUTE } from '@/lib/exam-assessment/exam-assessment-ai-stack';
import {
  PaperAgentError,
  createQuestionPaper,
  getQuestionPaperPool,
  previewQuestionPaper,
  type CreatedPaper,
  type PaperAgentGate,
  type PaperAgentStep,
  type PaperCreatedReport,
  type PaperDistribution,
  type PaperPool,
  type PaperPoolQuestion,
  type PaperPreviewReport,
  type PaperSelection,
} from '@/lib/exam-assessment/question-paper-agent-client';

/** Where the Exam & Assessment module lists question papers. */
export const EXAM_MODULE_PAPERS_HREF = '/lms/exam';

type Stage = 'loading' | 'select' | 'checking' | 'review' | 'creating' | 'done';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chapterId: number;
  chapterName: string;
  readContext: () => IntelligenceContext;
  /** Called once the agents have made the paper (or found the identical one that already exists). */
  onCreated?: (paper: CreatedPaper) => void;
}

const ALL = '__all__';

function Chip({ children, tone = 'slate' }: { children: React.ReactNode; tone?: 'slate' | 'indigo' | 'emerald' | 'amber' | 'rose' }) {
  const tones = {
    slate: 'border-slate-200 bg-slate-50 text-slate-700',
    indigo: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    rose: 'border-rose-200 bg-rose-50 text-rose-800',
  } as const;
  return <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${tones[tone]}`}>{children}</span>;
}

function difficultyTone(d: string | null): 'emerald' | 'amber' | 'rose' | 'slate' {
  const v = (d ?? '').toLowerCase();
  if (v === 'easy') return 'emerald';
  if (v === 'medium' || v === 'average') return 'amber';
  if (v === 'hard' || v === 'difficult') return 'rose';
  return 'slate';
}

function Spread({ title, counts }: { title: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts);
  if (entries.length === 0) return null;
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="text-[11px] leading-4 text-slate-700">{entries.map(([k, v]) => `${k} ${v}`).join(' · ')}</p>
    </div>
  );
}

/** The agents' work as it stands: each one, what it did and how long it took. A call is one request, so while it runs they show as working. */
function AgentSteps({ steps, gates, working }: { steps: PaperAgentStep[]; gates: PaperAgentGate[]; working?: string[] }) {
  return (
    <ol className="space-y-1.5" aria-label="Paper Validator & Publisher steps">
      {working?.map((name) => (
        <li key={name} className="flex items-start gap-2 text-[11px] text-slate-700">
          <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-sky-600 motion-reduce:animate-none" aria-hidden="true" />
          <span>
            <span className="font-bold">{name}</span> is working…
          </span>
        </li>
      ))}
      {steps.map((s) => {
        const gate = gates.find((g) => g.gate === s.step);
        const ok = s.status === 'success' && gate?.status !== 'failed';
        return (
          <li key={s.step} className="flex items-start gap-2 text-[11px] text-slate-700">
            {ok ? (
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-rose-600" aria-hidden="true" />
            )}
            <span>
              <span className="font-bold">
                {s.agent_name} · step {s.step}: {s.step_name}
              </span>{' '}
              <span className="text-slate-500">({Math.max(1, Math.round(s.duration_ms))} ms)</span>
              <br />
              {s.output_summary}
              {gate ? <span className="text-slate-500"> · Gate {gate.gate} {gate.name}: {gate.status}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function QuestionPaperBuilder({ open, onOpenChange, chapterId, chapterName, readContext, onCreated }: Props) {
  const [stage, setStage] = useState<Stage>('loading');
  const [pool, setPool] = useState<PaperPool | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState(ALL);
  const [bloom, setBloom] = useState(ALL);
  const [difficulty, setDifficulty] = useState(ALL);
  const [concept, setConcept] = useState(ALL);
  const [name, setName] = useState('');
  const [examType, setExamType] = useState('offline');
  const [minutes, setMinutes] = useState('');
  const [review, setReview] = useState<PaperPreviewReport | null>(null);
  const [done, setDone] = useState<PaperCreatedReport | null>(null);

  const defaultName = `${chapterName} - Question Paper`;

  // The parent may hand over a new function on every render; reading it through a ref means a re-render can never reload the list
  // and wipe the teacher's selection.
  const contextRef = useRef(readContext);
  useEffect(() => {
    contextRef.current = readContext;
  });

  // Starts in the "loading" stage (see the state above), so reading the pool needs no state change before it answers.
  const load = useCallback(async () => {
    try {
      const p = await getQuestionPaperPool(contextRef.current(), chapterId);
      setPool(p);
      setStage('select');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The questions could not be loaded.');
      setStage('select');
    }
  }, [chapterId]);

  // Each time it is opened, read the Question Master again: what can be chosen is what the database holds now. (The parent mounts this
  // dialog fresh for each use, so every other piece of state starts at its default.)
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const options = useMemo(() => {
    const uniq = (values: Array<string | null>) => Array.from(new Set(values.filter((v): v is string => !!v))).sort();
    const questions = pool?.questions ?? [];
    return {
      formats: uniq(questions.map((q) => q.format_label ?? q.format_code)),
      blooms: uniq(questions.map((q) => q.bloom)),
      difficulties: uniq(questions.map((q) => q.difficulty)),
      concepts: uniq(questions.map((q) => q.concept)),
    };
  }, [pool]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (pool?.questions ?? []).filter(
      (q) =>
        (format === ALL || (q.format_label ?? q.format_code) === format) &&
        (bloom === ALL || q.bloom === bloom) &&
        (difficulty === ALL || q.difficulty === difficulty) &&
        (concept === ALL || q.concept === concept) &&
        (term === '' || q.question.toLowerCase().includes(term))
    );
  }, [pool, search, format, bloom, difficulty, concept]);

  const chosen = useMemo(() => (pool?.questions ?? []).filter((q) => selected.has(q.id)), [pool, selected]);
  const chosenMarks = chosen.reduce((sum, q) => sum + q.marks, 0);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const selectVisible = () => setSelected((prev) => new Set([...prev, ...visible.map((q) => q.id)]));
  const clearVisible = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      visible.forEach((q) => next.delete(q.id));
      return next;
    });

  const selection = (): PaperSelection => ({
    chapter_id: chapterId,
    question_ids: chosen.map((q) => q.id),
    paper_name: name.trim() || undefined,
    exam_type: examType,
    time_allowed: minutes.trim() && Number(minutes) > 0 ? Math.round(Number(minutes)) : undefined,
  });

  const check = async () => {
    setError(null);
    setStage('checking');
    try {
      setReview(await previewQuestionPaper(contextRef.current(), selection()));
      setStage('review');
    } catch (e) {
      setError(e instanceof PaperAgentError && e.failedAtGate ? `Stopped at gate ${e.failedAtGate}: ${e.message}` : e instanceof Error ? e.message : 'The selection could not be checked.');
      setStage('select');
    }
  };

  const create = async () => {
    if (!review) return;
    setError(null);
    setStage('creating');
    try {
      const report = await createQuestionPaper(contextRef.current(), selection(), review.confirmation.token, review.run_id);
      setDone(report);
      setStage('done');
      onCreated?.(report.paper);
    } catch (e) {
      setError(e instanceof PaperAgentError && e.failedAtGate ? `Stopped at gate ${e.failedAtGate}: ${e.message}` : e instanceof Error ? e.message : 'The paper could not be created.');
      // The confirmation is single-use: whatever happened, the selection has to be checked again before another try.
      setReview(null);
      setStage('select');
    }
  };

  const selectClass = 'h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto" data-testid="question-paper-builder">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="size-4 text-indigo-600" aria-hidden="true" /> Create question paper
          </DialogTitle>
          <DialogDescription className="text-xs">
            {chapterName}. Choose questions from the Question Master; the Paper Validator & Publisher checks your selection and, after you confirm, creates the paper in the Exam module.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-4 text-rose-800">
            {error}
          </p>
        ) : null}

        {stage === 'loading' ? (
          <p className="flex items-center gap-2 text-xs text-slate-600" role="status">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Paper Validator & Publisher · step 1: reading this chapter&apos;s Question Master…
          </p>
        ) : null}

        {(stage === 'select' || stage === 'checking') && pool && !pool.ready ? (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-4 text-amber-900" data-testid="pool-not-ready">
            The Question Master has {pool.valid_questions} of {pool.target} valid questions for this chapter. A paper can be made once Teach/Learn has generated the remaining{' '}
            {pool.shortfall}.
          </p>
        ) : null}

        {(stage === 'select' || stage === 'checking') && pool && pool.ready ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter the questions">
              <label className="relative">
                <span className="sr-only">Search the questions</span>
                <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-slate-400" aria-hidden="true" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search questions"
                  className="h-8 w-52 rounded-lg border border-slate-300 bg-white pl-7 pr-2 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
                />
              </label>
              <label>
                <span className="sr-only">Format</span>
                <select value={format} onChange={(e) => setFormat(e.target.value)} className={selectClass}>
                  <option value={ALL}>All formats</option>
                  {options.formats.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Bloom level</span>
                <select value={bloom} onChange={(e) => setBloom(e.target.value)} className={selectClass}>
                  <option value={ALL}>All Bloom levels</option>
                  {options.blooms.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Difficulty</span>
                <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={selectClass}>
                  <option value={ALL}>All difficulties</option>
                  {options.difficulties.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="sr-only">Concept</span>
                <select value={concept} onChange={(e) => setConcept(e.target.value)} className={`${selectClass} max-w-[14rem]`}>
                  <option value={ALL}>All concepts</option>
                  {options.concepts.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={selectVisible} className="h-8 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100">
                Select shown ({visible.length})
              </button>
              <button type="button" onClick={clearVisible} className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
                Clear shown
              </button>
            </div>

            <p className="text-xs font-semibold text-slate-800" role="status" aria-live="polite" data-testid="selection-summary">
              {chosen.length} of {pool.valid_questions} questions selected · {chosenMarks} marks
            </p>

            <ul className="max-h-[38vh] space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-1.5" data-testid="question-list">
              {visible.length === 0 ? <li className="p-3 text-xs text-slate-500">No question matches these filters.</li> : null}
              {visible.map((q: PaperPoolQuestion) => (
                <li key={q.id}>
                  <label className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-2.5 py-2 text-xs ${selected.has(q.id) ? 'border-indigo-300 bg-indigo-50/60' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                    <input type="checkbox" checked={selected.has(q.id)} onChange={() => toggle(q.id)} className="mt-0.5 size-4 shrink-0 accent-indigo-600" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 leading-4 text-slate-900">{q.question}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        {q.format_label || q.format_code ? <Chip tone="indigo">{q.format_label ?? q.format_code}</Chip> : null}
                        {q.bloom ? <Chip>{q.bloom}</Chip> : null}
                        {q.difficulty ? <Chip tone={difficultyTone(q.difficulty)}>{q.difficulty}</Chip> : null}
                        <Chip>{q.marks} mark{q.marks === 1 ? '' : 's'}</Chip>
                        {q.concept ? <span className="text-[10px] text-slate-500">{q.concept}</span> : null}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>

            <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 sm:grid-cols-3">
              <label className="text-[11px] font-semibold text-slate-700">
                Paper name
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder={defaultName} maxLength={250} className="mt-1 h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500" />
              </label>
              <label className="text-[11px] font-semibold text-slate-700">
                Paper type
                <select value={examType} onChange={(e) => setExamType(e.target.value)} className={`${selectClass} mt-1 w-full font-normal`}>
                  {(pool.exam_types.length ? pool.exam_types : ['offline']).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <span className="mt-0.5 block text-[10px] font-normal text-slate-500">&ldquo;offline&rdquo; is a printed paper and is not shown to students.</span>
              </label>
              <label className="text-[11px] font-semibold text-slate-700">
                Time allowed (minutes)
                <input value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="Worked out from the marks" className="mt-1 h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500" />
              </label>
            </div>

            {stage === 'checking' ? (
              <AgentSteps steps={[]} gates={[]} working={['Paper Validator & Publisher: Read the question pool', 'Paper Validator & Publisher: Check the selection']} />
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={() => onOpenChange(false)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void check()}
                disabled={chosen.length === 0 || stage === 'checking'}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {stage === 'checking' ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                Review with the Paper Validator & Publisher
              </button>
            </div>
          </div>
        ) : null}

        {stage === 'select' && !pool && error ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStage('loading');
                void load();
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Try again
            </button>
          </div>
        ) : null}

        {(stage === 'review' || stage === 'creating') && review ? (
          <div className="space-y-3" data-testid="paper-review">
            <AgentSteps steps={review.pipeline_execution.steps} gates={review.validation_gates} working={stage === 'creating' ? ['Paper Validator & Publisher: Create the paper'] : undefined} />

            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-sm font-bold text-slate-900">{review.preview.paper.name}</p>
              <p className="text-xs text-slate-700">
                {review.preview.question_count} questions · {review.preview.total_marks} marks · {review.preview.paper.time_allowed} minutes · type {review.preview.paper.exam_type}
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Spread title="Bloom level" counts={review.preview.distribution.bloom} />
                <Spread title="Difficulty" counts={review.preview.distribution.difficulty} />
                <Spread title="Format" counts={review.preview.distribution.format} />
              </div>
            </div>

            {review.preview.duplicate ? (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-4 text-amber-900" data-testid="duplicate-warning">
                An identical question paper already exists: &ldquo;{review.preview.duplicate.name}&rdquo; (#{review.preview.duplicate.id}). Confirming will not create another copy.
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={() => setStage('select')} disabled={stage === 'creating'} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Back to the selection
              </button>
              <button
                type="button"
                onClick={() => void create()}
                disabled={stage === 'creating'}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {stage === 'creating' ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {review.preview.duplicate ? 'Confirm (no new copy)' : 'Confirm and create the question paper'}
              </button>
            </div>
          </div>
        ) : null}

        {stage === 'done' && done ? (
          <div className="space-y-3" data-testid="paper-done">
            <p className="flex items-center gap-2 text-sm font-bold text-emerald-800" role="status">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              {done.pipeline_status === 'already_exists' ? 'This question paper already exists in the Exam & Assessment module.' : 'The question paper was created in the Exam & Assessment module.'}
            </p>
            <AgentSteps steps={[...(review?.pipeline_execution.steps ?? []), ...done.pipeline_execution.steps]} gates={[...(review?.validation_gates ?? []), ...done.validation_gates]} />
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs leading-5 text-slate-800">
              <p className="font-bold">{done.paper.paper_name ?? done.paper.name}</p>
              <p>
                Paper #{done.paper.paper_id} · {done.paper.question_count} questions · {done.paper.total_marks} marks · {done.paper.time_allowed} minutes · type {done.paper.exam_type}
              </p>
              <p className="text-slate-600">
                {done.paper.pdf_status === 'ready'
                  ? 'The PDF is ready.'
                  : done.paper.pdf_status === 'failed'
                    ? 'The paper is saved; its PDF could not be made just now and is made again when the paper is opened.'
                    : 'The paper is saved; its PDF is being prepared and is also made when the paper is opened.'}
              </p>
            </div>
            <DistributionNote distribution={review?.preview.distribution ?? null} />
            <p className="text-[11px] leading-4 text-slate-600">
              To follow every agent step, open{' '}
              <a href={`${EXAM_ASSESSMENT_AI_STACK_ROUTE}?tab=automations`} className="font-bold text-indigo-700 hover:underline">
                Exam &amp; Assessment → AI Stack → Automations → Question paper workflow
              </a>
              . The selected questions are listed there, and the paper itself is in the Exam module.
            </p>
            <div className="flex justify-end gap-2">
              <a
                href={EXAM_MODULE_PAPERS_HREF}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700"
              >
                Open in Exam &amp; Assessment <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
              <button type="button" onClick={() => onOpenChange(false)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
                Close
              </button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function DistributionNote({ distribution }: { distribution: PaperDistribution | null }) {
  if (!distribution) return null;
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <Spread title="Bloom level" counts={distribution.bloom} />
      <Spread title="Difficulty" counts={distribution.difficulty} />
      <Spread title="Format" counts={distribution.format} />
    </div>
  );
}
