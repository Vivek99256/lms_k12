'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { friendlyError } from '@/lib/user-messages';
import {
  completeScenario,
  postH5pXapiStatement,
  submitScenarioAnswer,
  trackScenarioProgress,
  type H5pContext,
  type H5pScenario,
  type ScenarioCompletionResult,
} from '../../data/h5p';
import { InlineBanner } from '../../components/shared';
import { ProgressRail } from '../../components/game';
import {
  anchorPx,
  explorationProgress,
  isPointComplete,
  isQuestionBlock,
  isScoredBlock,
  markerCss,
  type ScenarioBlockData,
  type ScenarioPointData,
} from '@/lib/h5p/scenario-hotspots';
import { ContentBlockView } from './block-view';
import { EMPTY_ANSWER, gradeLocally, QuestionBlockView, type AnswerView } from './question-block';
import { ScenarioMarker } from './scenario-marker';
import { ScenarioPopup } from './scenario-popup';

/** Attempt ids are only ever a grouping key on the server: a plain token. */
function newRegistration(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `sc-${random}`.slice(0, 64);
}

interface LocalResult {
  correct: number;
  scored: number;
  percent: number | null;
  basis: 'questions' | 'coverage';
  passed: boolean | null;
  keys: Record<string, string>;
}

/**
 * The student's view of a scenario: the picture with numbered hotspots; a popup card opens beside the one that was
 * pressed. Nothing about a hotspot is written below the picture -- only overall progress and, at the end, a result.
 *
 * Three ways it runs:
 *   learner, server graded   answers go to the server, which grades, records and decides completion
 *   preview                  the teacher's own run of unsaved or saved content: graded here, nothing recorded
 *   before the server update  the original behaviour: open every hotspot, the browser reports the xAPI events
 */
export function ScenarioPlayer({
  scenario,
  ctx,
  serverGraded,
  preview = false,
  points: pointsOverride,
}: {
  scenario: Pick<H5pScenario, 'id' | 'title' | 'file_path' | 'mode' | 'max_attempts' | 'pass_percentage'> & { points?: unknown };
  ctx: H5pContext;
  serverGraded: boolean;
  /** Teacher: grade here, record nothing. */
  preview?: boolean;
  points?: ScenarioPointData[];
}) {
  const points = useMemo<ScenarioPointData[]>(() => pointsOverride ?? ((scenario.points as ScenarioPointData[] | undefined) ?? []), [pointsOverride, scenario.points]);
  const mode = scenario.mode === 'assessment' ? 'assessment' : 'exploration';
  const recording = serverGraded && !preview;
  const scenarioId = scenario.id;

  const [registration, setRegistration] = useState(newRegistration);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [steps, setSteps] = useState<Record<number, number>>({});
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set());
  const [viewed, setViewed] = useState<ReadonlySet<number>>(() => new Set());
  const [answered, setAnswered] = useState<ReadonlySet<number>>(() => new Set());
  const [answers, setAnswers] = useState<Record<number, AnswerView>>({});
  const [seen, setSeen] = useState<Record<number, ReadonlySet<number>>>({});
  const [error, setError] = useState('');
  const [result, setResult] = useState<LocalResult | ScenarioCompletionResult | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const markerRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const tracked = useRef<Set<string>>(new Set());
  const finishing = useRef(false);
  const legacyCompleted = useRef(false);

  // The popup is positioned in stage pixels, so the stage's size has to be known and kept current.
  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const update = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const state = useMemo(() => ({ opened, viewed, answered }), [opened, viewed, answered]);
  const progress = useMemo(() => explorationProgress(points, state), [points, state]);
  const allDone = points.length > 0 && progress.done === progress.total;
  const active = points.find((point) => point.id === activeId) ?? null;
  const activeBlocks = active?.blocks ?? [];

  const reportAttemptError = useCallback((err: unknown) => {
    setError(friendlyError(err, 'We couldn’t save your progress. Please try again.'));
  }, []);

  const track = useCallback(
    (pointId: number, blockId?: number) => {
      if (!recording) return;
      const key = `${pointId}:${blockId ?? ''}`;
      if (tracked.current.has(key)) return;
      tracked.current.add(key);
      trackScenarioProgress(scenarioId, ctx, { pointId, blockId, registration }).catch((err: unknown) => {
        tracked.current.delete(key);
        reportAttemptError(err);
      });
    },
    [recording, scenarioId, ctx, registration, reportAttemptError]
  );

  /** A block was put in front of the learner. */
  const showBlock = useCallback(
    (point: ScenarioPointData, index: number) => {
      const block = point.blocks?.[index];
      setOpened((current) => (current.has(point.id) ? current : new Set(current).add(point.id)));
      setSeen((current) => ({ ...current, [point.id]: new Set(current[point.id] ?? []).add(index) }));
      if (block) {
        if (!isScoredBlock(block)) setViewed((current) => (current.has(block.id) ? current : new Set(current).add(block.id)));
        track(point.id, block.id);
      } else {
        track(point.id);
      }
    },
    [track]
  );

  const openPoint = (point: ScenarioPointData) => {
    setError('');
    setActiveId(point.id);
    const step = Math.min(steps[point.id] ?? 0, Math.max(0, (point.blocks?.length ?? 1) - 1));
    showBlock(point, step);
    if (!serverGraded && !preview) void postH5pXapiStatement({ objectId: `image_hotspot:${scenarioId}`, verb: 'attempted', ctx });
  };

  const closePoint = () => {
    const id = activeId;
    setActiveId(null);
    if (id !== null) window.setTimeout(() => markerRefs.current[id]?.focus({ preventScroll: true }), 0);
  };

  const goTo = (point: ScenarioPointData, index: number) => {
    setSteps((current) => ({ ...current, [point.id]: index }));
    showBlock(point, index);
  };

  const patchAnswer = (blockId: number, patch: Partial<AnswerView>) =>
    setAnswers((current) => ({ ...current, [blockId]: { ...(current[blockId] ?? EMPTY_ANSWER), ...patch } }));

  const submit = async (block: ScenarioBlockData) => {
    const selected = answers[block.id]?.selected;
    if (selected === null || selected === undefined) return;
    patchAnswer(block.id, { pending: true, error: '' });
    try {
      if (recording) {
        const r = await submitScenarioAnswer(scenarioId, ctx, { blockId: block.id, answer: selected, registration });
        patchAnswer(block.id, {
          pending: false,
          result: r.correct === null ? null : r.correct ? 'correct' : 'wrong',
          details: r.details ?? [],
          revealed: r.correctAnswer,
          feedback: r.feedback,
          selected: r.alreadyAnswered && r.selected ? r.selected : selected,
        });
      } else {
        const graded = gradeLocally(block, selected);
        patchAnswer(block.id, {
          pending: false,
          result: graded.correct === null ? null : graded.correct ? 'correct' : 'wrong',
          details: graded.details,
          revealed: block.correct_answer ?? null,
          feedback: (graded.correct ? block.feedback_correct : block.feedback_incorrect) ?? null,
        });
      }
      setAnswered((current) => new Set(current).add(block.id));
    } catch (err: unknown) {
      patchAnswer(block.id, { pending: false, error: friendlyError(err, 'We couldn’t check your answer. Please try again.') });
    }
  };

  // Finishing: the server computes the result for learners; a preview computes it here.
  useEffect(() => {
    if (!allDone || finishing.current) return;
    finishing.current = true;
    if (recording) {
      completeScenario(scenarioId, ctx, { registration })
        .then((r) => setResult(r))
        .catch((err: unknown) => {
          finishing.current = false;
          reportAttemptError(err);
        });
      return;
    }
    if (!serverGraded && !preview && !legacyCompleted.current) {
      legacyCompleted.current = true;
      void postH5pXapiStatement({ objectId: `image_hotspot:${scenarioId}`, verb: 'completed', ctx });
    }
    const scored = points.flatMap((p) => p.blocks ?? []).filter(isScoredBlock);
    const correct = scored.filter((b) => answers[b.id]?.result === 'correct').length;
    const percent = scored.length ? Math.round((correct / scored.length) * 100) : progress.percent;
    const pass = scenario.pass_percentage ?? 0;
    // Deferred so the effect does not set state synchronously (the repo's lint rule).
    queueMicrotask(() => setResult({
      correct,
      scored: scored.length,
      percent,
      basis: scored.length ? 'questions' : 'coverage',
      passed: percent >= pass,
      keys: Object.fromEntries(scored.map((b) => [String(b.id), String(b.correct_answer ?? '')])),
    }));
  }, [allDone, recording, serverGraded, preview, scenarioId, ctx, registration, points, answers, progress.percent, scenario.pass_percentage, reportAttemptError]);

  const restart = () => {
    setRegistration(newRegistration());
    setActiveId(null);
    setSteps({});
    setOpened(new Set());
    setViewed(new Set());
    setAnswered(new Set());
    setAnswers({});
    setSeen({});
    setResult(null);
    setError('');
    tracked.current = new Set();
    finishing.current = false;
    legacyCompleted.current = false;
  };

  const activeStep = active ? Math.min(steps[active.id] ?? 0, Math.max(0, activeBlocks.length - 1)) : 0;
  const block = activeBlocks[activeStep];
  const blockAnswer = block ? answers[block.id] ?? EMPTY_ANSWER : EMPTY_ANSWER;
  const mustAnswer = mode === 'assessment' && block && isScoredBlock(block) && block.is_required !== false && blockAnswer.result === null;

  const resultView = result && 'basis' in result ? result : result ? { basis: result.assessment.basis, percent: result.assessment.percent ?? null, correct: result.assessment.correct ?? 0, scored: result.assessment.scored, passed: result.assessment.passed ?? null } : null;

  return (
    <div>
      {error ? <InlineBanner kind="error" message={error} onDismiss={() => setError('')} /> : null}

      <div
        ref={stageRef}
        className="h5p-sc-stage"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && activeId !== null) closePoint();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- school-uploaded picture of unknown size */}
        <img src={scenario.file_path} alt={scenario.title} className="h5p-sc-stage__img" draggable={false} onLoad={() => stageRef.current && setSize({ width: stageRef.current.clientWidth, height: stageRef.current.clientHeight })} onClick={() => activeId !== null && closePoint()} />

        {points.map((point, index) => (
          <ScenarioMarker
            key={point.id}
            number={index + 1}
            label={`Hotspot ${index + 1}: ${point.title}`}
            position={markerCss(point)}
            active={point.id === activeId}
            done={isPointComplete(point, state)}
            pulsing={!opened.has(point.id)}
            buttonRef={(node) => {
              markerRefs.current[point.id] = node;
            }}
            onClick={() => (point.id === activeId ? closePoint() : openPoint(point))}
          />
        ))}

        {active ? (
          <ScenarioPopup
            key={active.id}
            title={active.title}
            anchor={anchorPx(active, size)}
            stage={size}
            step={activeStep}
            steps={Math.max(1, activeBlocks.length)}
            seen={seen[active.id] ?? new Set<number>()}
            canGoNext={!mustAnswer}
            nextHint="Answer this question to continue."
            onClose={closePoint}
            onPrev={() => goTo(active, Math.max(0, activeStep - 1))}
            onNext={() => goTo(active, Math.min(activeBlocks.length - 1, activeStep + 1))}
            onDone={closePoint}
          >
            {block && isQuestionBlock(block.block_type) && isScoredBlock(block) ? (
              <QuestionBlockView
                key={block.id}
                block={block}
                mode={mode}
                state={blockAnswer}
                onSelect={(value) => patchAnswer(block.id, { selected: value, error: '' })}
                onSubmit={() => void submit(block)}
                onRetry={() => patchAnswer(block.id, { ...EMPTY_ANSWER })}
              />
            ) : (
              <ContentBlockView block={block} legacyHtml={active.description ?? ''} />
            )}
          </ScenarioPopup>
        ) : null}
      </div>

      {points.length === 0 ? (
        <p className="mt-3 text-sm text-[color:var(--h5p-ink-muted)]">This scenario has no interactive points yet.</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <ProgressRail value={progress.done} max={progress.total} label="Hotspots explored" className="max-w-[14rem]" />
          <p className="text-xs text-[color:var(--h5p-ink-muted)]" aria-live="polite">
            {progress.done} of {progress.total} hotspot{progress.total === 1 ? '' : 's'} explored
            {mode === 'assessment' ? ' · Assessment: each answer is final' : ''}
            {mode === 'assessment' && (scenario.max_attempts ?? 0) > 0 ? ` · ${scenario.max_attempts} attempt${scenario.max_attempts === 1 ? '' : 's'} allowed` : ''}
          </p>
        </div>
      )}

      {allDone && resultView ? (
        <div className={`h5p-sc-result ${resultView.passed === true ? 'is-pass' : resultView.passed === false ? 'is-fail' : ''}`} role="status">
          <p>
            {mode === 'assessment' ? (
              resultView.basis === 'questions' ? (
                <>
                  <strong>
                    Score {resultView.percent ?? 0}%
                  </strong>{' '}
                  · {resultView.correct} of {resultView.scored} correct
                  {resultView.passed === null ? '' : resultView.passed ? ' · Passed' : ' · Not passed yet'}
                </>
              ) : (
                <>
                  <strong>Completed</strong> · {resultView.percent ?? 0}% of hotspots explored
                </>
              )
            ) : (
              <>
                <strong>All hotspots explored.</strong>
                {resultView.basis === 'questions' ? ` ${resultView.correct} of ${resultView.scored} questions answered correctly.` : ''}
              </>
            )}
          </p>
          {mode === 'assessment' || preview ? (
            <button type="button" onClick={restart} className="h5p-sc-nav h5p-focusable h5p-target">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {preview ? 'Start over' : 'Try again'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
