'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { placePopup, type PopupPlacement } from '@/lib/h5p/scenario-popup-position';
import { useReducedMotion } from '../../components/game';

/** Wide enough to read on a desktop picture; the placement shrinks it to the stage when the stage is narrow. */
const PREFERRED_WIDTH = 380;
const EXIT_MS = 160;

/**
 * The floating card for one hotspot. It is a child of the stage, positioned inside it, so it can never leave the
 * picture and there is no backdrop to dim it. Only one is ever mounted (the player holds a single active id).
 *
 * Height is measured from the head, the content and the foot separately: the body scrolls when the card has been
 * shrunk to fit, so the natural height has to come from the content, not from the (possibly constrained) card.
 */
export function ScenarioPopup({
  title,
  anchor,
  stage,
  step,
  steps,
  seen,
  canGoNext,
  nextHint,
  onClose,
  onPrev,
  onNext,
  onDone,
  children,
}: {
  title: string;
  /** Marker centre in stage pixels. */
  anchor: { x: number; y: number };
  stage: { width: number; height: number };
  step: number;
  steps: number;
  /** Indexes of blocks already shown, for the progress dots. */
  seen: ReadonlySet<number>;
  /** False while a required question on this step is unanswered (assessment). */
  canGoNext: boolean;
  nextHint?: string;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onDone: () => void;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const bodyInnerRef = useRef<HTMLDivElement | null>(null);
  const footRef = useRef<HTMLDivElement | null>(null);
  const [natural, setNatural] = useState(260);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<number | null>(null);

  const measure = useCallback(() => {
    const total = (headRef.current?.offsetHeight ?? 0) + (bodyInnerRef.current?.offsetHeight ?? 0) + (footRef.current?.offsetHeight ?? 0);
    // Body padding is on the scroll box, not on the inner wrapper.
    if (total > 0) setNatural(total + 24 + 2);
  }, []);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    for (const node of [headRef.current, bodyInnerRef.current, footRef.current]) if (node) observer.observe(node);
    return () => observer.disconnect();
  }, [measure]);

  const placement: PopupPlacement = placePopup({ anchor, stage, popup: { width: PREFERRED_WIDTH, height: natural } });

  // Focus the card when it opens so a keyboard user lands in it; the player returns focus to the marker on close.
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );

  const leaveThen = (action: () => void) => {
    if (leaving) return;
    if (reduced) {
      action();
      return;
    }
    setLeaving(true);
    timer.current = window.setTimeout(action, EXIT_MS);
  };

  const style = {
    left: placement.left,
    top: placement.top,
    width: placement.width,
    maxHeight: placement.maxHeight ?? undefined,
    '--sc-arrow': `${placement.arrowOffset}px`,
    '--sc-origin-x': `${placement.origin.x}px`,
    '--sc-origin-y': `${placement.origin.y}px`,
  } as CSSProperties;

  const last = step >= steps - 1;

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-modal="false"
      aria-label={title}
      tabIndex={-1}
      data-side={placement.side}
      className={`h5p-sc-popup ${leaving ? 'is-leaving' : ''}`}
      style={style}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          leaveThen(onClose);
        }
      }}
    >
      <span className="h5p-sc-popup__arrow" aria-hidden="true" />
      <div ref={headRef} className="h5p-sc-popup__head">
        <h2 className="h5p-sc-popup__title">{title}</h2>
        {steps > 1 ? (
          <span className="h5p-sc-popup__step" aria-live="polite">
            {step + 1} of {steps}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => leaveThen(onClose)}
          aria-label="Close"
          className="h5p-tappable h5p-focusable h5p-target rounded-lg p-1 text-[color:var(--h5p-ink-muted)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="h5p-sc-popup__body">
        <div ref={bodyInnerRef}>{children}</div>
      </div>

      <div ref={footRef} className="h5p-sc-popup__foot">
        {steps > 1 ? (
          <button type="button" onClick={onPrev} disabled={step === 0} className="h5p-sc-nav h5p-focusable h5p-target" aria-label="Previous">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </button>
        ) : (
          <span />
        )}
        {steps > 1 ? (
          <span className="h5p-sc-dots" aria-hidden="true">
            {Array.from({ length: steps }, (_unused, index) => (
              <span key={index} className={`h5p-sc-dot ${index === step ? 'is-current' : seen.has(index) ? 'is-seen' : ''}`} />
            ))}
          </span>
        ) : null}
        {last ? (
          <button
            type="button"
            onClick={() => leaveThen(onDone)}
            disabled={!canGoNext}
            title={!canGoNext ? nextHint : undefined}
            className="h5p-sc-nav h5p-sc-nav--primary h5p-focusable h5p-target"
          >
            Done
          </button>
        ) : (
          <button
            type="button"
            onClick={onNext}
            disabled={!canGoNext}
            title={!canGoNext ? nextHint : undefined}
            className="h5p-sc-nav h5p-sc-nav--primary h5p-focusable h5p-target"
            aria-label="Next"
          >
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
