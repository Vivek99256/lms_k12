'use client';

import { useCallback, useEffect, useState, type RefObject } from 'react';

/**
 * Fullscreen for a container (not the <video>), so the question overlay and
 * controls stay in the fullscreen layer. Where the element Fullscreen API is
 * missing (iPhone Safari) it falls back to a fixed, viewport-filling layout.
 */

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function currentFullscreenElement(): Element | null {
  const doc = document as WebkitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export function useFullscreen(containerRef: RefObject<HTMLElement | null>) {
  const [native, setNative] = useState(false);
  const [pseudo, setPseudo] = useState(false);

  useEffect(() => {
    const sync = () => setNative(currentFullscreenElement() === containerRef.current);
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, [containerRef]);

  const enter = useCallback(() => {
    const el = containerRef.current as WebkitElement | null;
    if (!el) return;
    const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
    if (!request) {
      setPseudo(true);
      return;
    }
    try {
      void Promise.resolve(request.call(el)).catch(() => setPseudo(true));
    } catch {
      setPseudo(true);
    }
  }, [containerRef]);

  const exit = useCallback(() => {
    setPseudo(false);
    if (!currentFullscreenElement()) return;
    const doc = document as WebkitDocument;
    void Promise.resolve((doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc)).catch(() => undefined);
  }, []);

  const isFullscreen = native || pseudo;
  const toggle = useCallback(() => (isFullscreen ? exit() : enter()), [isFullscreen, enter, exit]);

  return { isFullscreen, isPseudo: pseudo && !native, toggle };
}
