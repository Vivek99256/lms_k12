'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Dumbbell, LayoutGrid, List, Maximize, Minimize, X } from 'lucide-react';

import type { BankQuestion } from '@/lib/h5p/question-bank-h5p-map';
import { activityKey, resolveActivity } from '@/lib/study-deck/deck';
import { exampleKey, interactionKey } from '@/lib/study-deck/interactions';
import {
  deckTotals,
  loadProgress,
  progressKey,
  progressReducer,
  saveProgress,
  type ResultInput,
  type StorageLike,
} from '@/lib/study-deck/progress';
import { nextPosition, pendingHint, previousPosition, stepsOf } from '@/lib/study-deck/stage';
import { THEMES, themeOf, themeVars } from '@/lib/study-deck/theme';
import type { StudyDeck } from '@/lib/study-deck/types';
import { ImageEditButton, ImageEditingProvider, type ImageEditing } from './ImageEditing';
import { OutlineDrawer } from './OutlinePanel';
import { slidePlays } from '@/lib/study-document/play';
import { PracticeDialog } from './PracticeDialog';
import { SlideView } from './SlideView';
import { FitCanvas, MemoryContext, motion, SlideStage } from './stage-ui';
import { SummaryScreen } from './SummaryScreen';

export interface StudyDeckPlayerProps {
  deck: StudyDeck;
  /** The chapter's question-bank rows. Only the ones the deck names are used. */
  bank: BankQuestion[];
  /** Where relative image paths are served from; null when the deck's images are absolute URLs. */
  assetBase: string | null;
  /** Identifies the learner so progress is kept per learner. */
  userKey: string;
  storage?: StorageLike | null;
  /** Open on this slide instead of where the learner left off (a link from the PDF names one). Ignored if the deck has no such slide. */
  startSlide?: number | null;
  /** Show one scheduled lesson: only these slides can be reached, and the saved place in the whole chapter is left alone. */
  only?: number[] | null;
  /** Offered with `only`: leave the lesson view and open the whole deck. */
  onShowAll?: () => void;
  /**
   * Editing mode, offered only while a teacher reviews a draft: a Change image button on every slide with a picture. The player itself
   * stays read-only; it only reports which slide the teacher wants to change, and the caller opens the editor.
   */
  imageEditing?: Omit<ImageEditing, 'slide'> | null;
}

/**
 * The student's study lesson for a chapter, as a presentation.
 *
 * It fills the screen: a slim header, the slide, and a footer with Previous and Continue that are always in view.
 * Nothing on the page scrolls. A slide is shown one screen at a time - the teaching screen with its large visual and
 * any hotspots, scenario or cards, then the worked example, then the question for the class - and the outline and the
 * optional practice open over the lesson on request instead of taking space from it.
 *
 * It does not open the PPTX. Nothing is written to the database by the lesson itself: progress lives in this browser
 * (see lib/study-deck/progress.ts), and the practice questions are the existing shared players.
 */
export function StudyDeckPlayer({ deck, bank, assetBase, userKey, storage: chapterStorage = null, startSlide = null, only = null, onShowAll, imageEditing = null }: StudyDeckPlayerProps) {
  // The lesson view is the same deck with the other slides out of reach; positions and totals are counted within it.
  const view = useMemo(() => (only ? { ...deck, slides: deck.slides.filter((s) => only.includes(s.n)) } : deck), [deck, only]);
  const storage = only ? null : chapterStorage;
  const router = useRouter();
  const chapterId = deck.chapter.id;
  const storeKey = progressKey(userKey, chapterId);
  // A link that names a slide (the PDF links each activity to its slide) opens there instead of where the learner left off.
  const [progress, dispatch] = useReducer(progressReducer, undefined, () => {
    const saved = loadProgress(storage, storeKey, chapterId);

    const open = startSlide !== null && view.slides.some((s) => s.n === startSlide) ? startSlide : only ? view.slides[0]?.n ?? null : null;

    return open !== null ? progressReducer(saved, { type: 'goto', n: open }) : saved;
  });
  const [finished, setFinished] = useState(false);
  const [step, setStep] = useState(0);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  // Which way the learner is travelling, so the next screen arrives from that side.
  const [direction, setDirection] = useState<'next' | 'back'>('next');
  const stageRef = useRef<HTMLDivElement>(null);
  // Where the learner has been, in order, so Back returns to the question they came from rather than to the previous slide number.
  const [trail, setTrail] = useState<number[]>([]);
  const currentRef = useRef(1);
  // Browser full screen (the lesson already fills the window; this also hides the browser's own bars). The browser can leave it
  // by itself (Esc), so the button follows the document rather than its own click.
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    const sync = () => setFullScreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);

    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  // A deck that opens on a choice of products (the professional look) can always be returned to it.
  const hubSlide = deck.slides.find((s) => s.interaction?.kind === 'hub')?.n ?? null;
  const toggleFullScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  // What the learner has opened on each screen, kept while the lesson is open.
  const [memory] = useState(() => new Map<string, unknown>());

  const bankMap = useMemo(() => new Map(bank.map((q) => [Number(q.id), q])), [bank]);

  // Which practice activities can really be played, so an unplayable one never counts in the totals.
  const playable = useMemo(() => {
    const keys = new Set<string>();
    deck.slides.forEach((slide) =>
      slide.activities.forEach((activity, index) => {
        if (resolveActivity(activity, bankMap).ok) keys.add(activityKey(slide, index));
      })
    );
    return keys;
  }, [deck, bankMap]);

  const lastIndex = deck.slides.length - 1;
  const index = Math.min(Math.max(progress.current - 1, 0), lastIndex);
  const slide = deck.slides[index];
  const steps = stepsOf(slide);
  const stepIndex = Math.min(step, steps.length - 1);

  useEffect(() => {
    currentRef.current = slide.n;
  }, [slide.n]);

  // Opening a slide marks it visited. The reducer ignores a repeat.
  useEffect(() => {
    if (!finished && !progress.visited.includes(slide.n)) {
      dispatch({ type: 'goto', n: slide.n });
    }
  }, [finished, slide.n, progress.visited]);

  useEffect(() => {
    saveProgress(storage, storeKey, progress);
  }, [storage, storeKey, progress]);

  // A new screen takes focus so a keyboard or screen-reader user lands on it.
  useEffect(() => {
    stageRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [slide.n, stepIndex, finished]);

  const goto = useCallback((n: number) => {
    if (only && !only.includes(n)) return;
    if (n !== currentRef.current) setTrail((previous) => [...previous, currentRef.current]);
    setDirection('next');
    setFinished(false);
    setOutlineOpen(false);
    setStep(0);
    dispatch({ type: 'goto', n });
  }, [only]);

  const onResult = useCallback((key: string, result: ResultInput, conceptId: number | null, questionId: number | null) => {
    dispatch({ type: 'result', key, result, conceptId, questionId });
  }, []);

  const stepKind = steps[stepIndex];
  const exploredDone = Boolean(progress.activities[(stepKind === 'example' ? exampleKey : interactionKey)(slide)]?.done);
  const waiting = !finished && slide.next === -1;
  const hint = finished ? null : pendingHint(slide, stepKind, exploredDone) ?? (waiting ? 'Choose an answer to continue.' : null);
  const totals = deckTotals(view, progress, playable);
  // The lesson wears the colours of the topic on screen: the chrome around the slide follows it.
  const brand = deck.theme === 'professional' ? THEMES.navy : THEMES.brand;
  const theme = finished ? brand : themeOf(deck, slide);

  const forward = useCallback(() => {
    if (finished || slide.next === -1) return;
    // A slide may name where Continue goes (the branches of a story); otherwise it is the next screen.
    if (typeof slide.next === 'number' && slide.next > 0 && view.slides.some((s) => s.n === slide.next)) {
      goto(slide.next);
      return;
    }
    setDirection('next');
    const next = nextPosition(view, { n: slide.n, step: stepIndex });
    if (!next) {
      setFinished(true);
      return;
    }
    if (next.n !== slide.n) {
      setTrail((previous) => [...previous, slide.n]);
      dispatch({ type: 'goto', n: next.n });
    }
    setStep(next.step);
  }, [view, finished, goto, slide.n, slide.next, stepIndex]);

  const back = useCallback(() => {
    setDirection('back');
    if (finished) {
      setFinished(false);
      setStep(stepsOf(slide).length - 1);
      return;
    }
    if (trail.length > 0) {
      const previous = trail[trail.length - 1];
      setTrail(trail.slice(0, -1));
      setOutlineOpen(false);
      setStep(0);
      dispatch({ type: 'goto', n: previous });
      return;
    }
    const before = previousPosition(view, { n: slide.n, step: stepIndex });
    if (!before) return;
    if (before.n !== slide.n) dispatch({ type: 'goto', n: before.n });
    setStep(before.step);
  }, [view, finished, slide, stepIndex, trail]);

  const exit = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push('/student');
  };

  // Arrow keys move through the lesson, unless the learner is typing or a window is open over it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (outlineOpen || practiceOpen) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.key === 'ArrowRight') forward();
      if (event.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [forward, back, outlineOpen, practiceOpen]);

  const place = view.slides.findIndex((s) => s.n === slide.n);
  const atStart = !finished && place === 0 && stepIndex === 0 && trail.length === 0;
  const last = !finished && slide.next === undefined && nextPosition(view, { n: slide.n, step: stepIndex }) === null;
  // The end of a path leads back to the choice of products, and says so.
  const toProducts = typeof slide.next === 'number' && deck.slides.find((s) => s.n === slide.next)?.interaction?.kind === 'hub';
  const nav =
    'inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-semibold shadow-sm transition active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sd-accent';

  return (
    <ImageEditingProvider value={imageEditing ? { ...imageEditing, slide: slide.n } : null}>
    <section
      aria-label="Study lesson"
      data-sd-theme={theme.key}
      className="fixed inset-0 z-[200] flex h-dvh flex-col overflow-hidden bg-sd-soft/60 transition-colors"
      style={{ ...themeVars(theme), backgroundColor: theme.softer } as CSSProperties}
    >
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-sd-line bg-white px-3">
        <button type="button" onClick={exit} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sd-accent">
          <X className="h-4 w-4" aria-hidden="true" />
          Exit
        </button>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-sd-strong">{deck.title ?? deck.chapter.name}</p>
        <p className="shrink-0 text-xs font-medium text-slate-700">{finished ? 'Finished' : only ? `Slide ${slide.n} · ${place + 1} of ${view.slides.length} in this lesson` : `Slide ${slide.n} of ${deck.slides.length}`}</p>
        {only && onShowAll ? (
          <button type="button" onClick={onShowAll} className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sd-accent">
            All slides
          </button>
        ) : null}
        {!finished ? <ImageEditButton target={{ slide: slide.n }} /> : null}
        {!finished && (slide.activities.length > 0 || slidePlays(deck.concepts, slide).length > 0) ? (
          <button
            type="button"
            onClick={() => setPracticeOpen(true)}
            aria-label="Practice"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sd-accent"
          >
            <Dumbbell className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Practice</span>
          </button>
        ) : null}
        {!only && hubSlide !== null && !finished && slide.n !== hubSlide ? (
          <button
            type="button"
            onClick={() => goto(hubSlide)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sd-accent"
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Products</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={toggleFullScreen}
          aria-label={fullScreen ? 'Exit full screen' : 'Full screen'}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sd-accent"
        >
          {fullScreen ? <Minimize className="h-4 w-4" aria-hidden="true" /> : <Maximize className="h-4 w-4" aria-hidden="true" />}
          <span className="hidden sm:inline">{fullScreen ? 'Exit full screen' : 'Full screen'}</span>
        </button>
        {only ? null : (
          <button
            type="button"
            onClick={() => setOutlineOpen(true)}
            aria-label="Outline"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sd-accent"
          >
            <List className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Outline</span>
          </button>
        )}
      </header>
      <div
        role="progressbar"
        aria-label="Chapter progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={totals.percent}
        className="h-1.5 shrink-0 bg-sd-soft"
      >
        <div className="h-full rounded-r-full bg-sd-accent transition-[width] duration-500" style={{ width: `${totals.percent}%` }} />
      </div>

      <div ref={stageRef} className="flex min-h-0 flex-1 flex-col">
        <FitCanvas resetKey={`${slide.n}:${stepIndex}:${finished}`}>
          <MemoryContext.Provider value={memory}>
          <div key={`${slide.n}:${stepIndex}:${finished}`} className={`h-full ${direction === 'back' ? motion.enterPrev : motion.enterNext}`}>
          {finished ? (
            <SlideStage theme={brand}>
            <SummaryScreen
              deck={view}
              progress={progress}
              playable={playable}
              onRestart={() => {
                dispatch({ type: 'reset' });
                if (only) dispatch({ type: 'goto', n: view.slides[0].n });
                memory.clear();
                setFinished(false);
                setStep(0);
              }}
              onReview={goto}
            />
            </SlideStage>
          ) : (
            <SlideView
              key={`${slide.n}:${stepIndex}`}
              deck={deck}
              slide={slide}
              step={steps[stepIndex]}
              progress={progress}
              assetBase={assetBase}
              onResult={onResult}
              onGoto={goto}
              onNext={forward}
              onBack={back}
            />
          )}
          </div>
          </MemoryContext.Provider>
        </FitCanvas>
      </div>

      <footer className="grid h-16 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-t border-sd-line bg-white px-3">
        <button
          type="button"
          onClick={back}
          disabled={atStart}
          className={`${nav} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40`}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Previous
        </button>

        <div className="min-w-0 text-center">
          {hint ? (
            <p role="status" className="line-clamp-2 text-xs font-medium leading-tight text-sd-strong sm:text-sm">
              {hint}
            </p>
          ) : (
            <div className="flex items-center justify-center gap-2" aria-label={`Screen ${stepIndex + 1} of ${steps.length}`}>
              {steps.length > 1 && !finished
                ? steps.map((_, i) => <span key={i} aria-hidden="true" className={`h-2 w-2 rounded-full ${i === stepIndex ? 'bg-sd-accent' : 'bg-slate-300'}`} />)
                : null}
              <span className="truncate text-xs text-slate-600">{finished ? 'Well done' : `${totals.percent}% complete`}</span>
            </div>
          )}
        </div>

        {finished ? (
          <button type="button" onClick={exit} className={`${nav} bg-sd-accent text-white hover:bg-sd-strong`}>
            Exit lesson
          </button>
        ) : (
          <button
            type="button"
            onClick={forward}
            disabled={waiting}
            className={`${nav} disabled:cursor-not-allowed disabled:opacity-40 ${hint ? 'border border-sd-line bg-white text-sd-strong hover:bg-sd-softer' : 'bg-sd-accent text-white hover:bg-sd-strong'}`}
          >
            {last ? 'Finish' : toProducts ? 'Back to products' : 'Continue'}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </footer>

      {outlineOpen ? <OutlineDrawer deck={deck} progress={progress} currentSlide={finished ? -1 : slide.n} onGoto={goto} onClose={() => setOutlineOpen(false)} /> : null}
      {practiceOpen ? (
        <PracticeDialog deck={deck} slide={slide} bank={bankMap} progress={progress} onResult={onResult} onClose={() => setPracticeOpen(false)} />
      ) : null}
    </section>
    </ImageEditingProvider>
  );
}
