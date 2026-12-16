'use client';

import React, { useEffect, useRef } from 'react';
import { DashboardError } from '@/app/dashboard/_components/DashboardPrimitives';
import { PanelsSkeleton } from '@/app/dashboard/_components/PremiumKit';

/** The nearest ancestor that scrolls, so the "near the viewport" margin works inside an app shell that scrolls its own content. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const overflow = window.getComputedStyle(p).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return p;
  }
  return null;
}

/** Calls `onNear` once, when the element is within `margin` pixels of being on screen. Attach the returned ref to it. */
function useNear<T extends HTMLElement>(onNear: () => void, margin = 700) {
  const ref = useRef<T>(null);
  const latest = useRef(onNear);
  useEffect(() => { latest.current = onNear; });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      latest.current();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        latest.current();
      },
      { root: scrollParent(el), rootMargin: `${margin}px 0px` },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [margin]);

  return ref;
}

/**
 * A part of the page whose data is fetched only when the user scrolls close to it.
 * Until the data is in, a placeholder holds the spot (so nothing jumps); `quiet` keeps that placeholder invisible
 * for parts at the very bottom that may turn out to have nothing to show.
 */
export function LazyGroup({
  status, onNear, label, quiet, children,
}: {
  status: 'idle' | 'loading' | 'done' | 'error';
  onNear: () => void;
  label: string;
  quiet?: boolean;
  children: React.ReactNode;
}) {
  const ref = useNear<HTMLDivElement>(onNear);

  if (status === 'done') return <>{children}</>;
  if (status === 'error') {
    return quiet ? null : <DashboardError message={`We couldn't load ${label}.`} onRetry={onNear} />;
  }
  return (
    <div ref={ref} aria-busy="true" aria-label={`Loading ${label}`}>
      {quiet ? <div className="h-px" /> : <PanelsSkeleton />}
    </div>
  );
}

/** Renders `children` (and so starts whatever they fetch) only once the user is near this spot. */
export function LazyMount({ children }: { children: React.ReactNode }) {
  const [near, setNear] = React.useState(false);
  const ref = useNear<HTMLDivElement>(() => setNear(true));
  if (near) return <>{children}</>;
  return <div ref={ref} className="min-h-40" aria-hidden />;
}
