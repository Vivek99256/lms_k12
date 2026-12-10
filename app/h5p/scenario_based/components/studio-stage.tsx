'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { clampPercent, pointerToPercent, type StudioPoint } from '@/lib/h5p/scenario-hotspots';
import { ScenarioMarker } from './scenario-marker';

/**
 * The teacher's picture: click empty space to add a hotspot, drag a marker (or nudge it with the arrow keys) to move
 * it. Positions are stored as percentages of the picture, so what is placed here lands in the same spot on every screen.
 */
export function StudioStage({
  src,
  alt,
  points,
  selectedUid,
  onSelect,
  onMove,
  onAdd,
  onBox,
}: {
  src: string;
  alt: string;
  points: readonly StudioPoint[];
  selectedUid: string | null;
  onSelect: (uid: string) => void;
  onMove: (uid: string, x: number, y: number) => void;
  onAdd: (x: number, y: number) => void;
  /** The picture as drawn now; legacy pixel positions are converted from it. */
  onBox?: (box: { width: number; height: number }) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ uid: string; moved: boolean } | null>(null);

  const reportBox = useCallback(() => {
    const el = stageRef.current;
    if (el && onBox && el.clientWidth > 0) onBox({ width: el.clientWidth, height: el.clientHeight });
  }, [onBox]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reportBox);
    observer.observe(el);
    return () => observer.disconnect();
  }, [reportBox]);

  const rectOf = () => stageRef.current?.getBoundingClientRect() ?? null;

  const startDrag = (uid: string) => (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    dragRef.current = { uid, moved: false };
    onSelect(uid);

    const move = (e: globalThis.PointerEvent) => {
      const rect = rectOf();
      if (!rect || !dragRef.current) return;
      dragRef.current.moved = true;
      const pos = pointerToPercent(e.clientX, e.clientY, rect);
      onMove(uid, pos.x, pos.y);
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
      dragRef.current = null;
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  };

  const nudge = (point: StudioPoint) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 5 : 1;
    const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    onMove(point.uid, clampPercent((point.x ?? 50) + dx), clampPercent((point.y ?? 50) + dy));
  };

  const addAt = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget && !(event.target instanceof HTMLImageElement)) return;
    const rect = rectOf();
    if (!rect) return;
    const pos = pointerToPercent(event.clientX, event.clientY, rect);
    onAdd(pos.x, pos.y);
  };

  return (
    <div>
      <div ref={stageRef} className="h5p-sc-stage cursor-crosshair" onClick={addAt}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the teacher's own upload, drawn at its natural ratio */}
        <img src={src} alt={alt} className="h5p-sc-stage__img" draggable={false} onLoad={reportBox} />
        {points.map((point, index) =>
          point.x === null || point.y === null ? null : (
            <ScenarioMarker
              key={point.uid}
              number={index + 1}
              label={`Hotspot ${index + 1}${point.title ? `: ${point.title}` : ''}. Drag or use arrow keys to move`}
              position={{ left: `${point.x}%`, top: `${point.y}%` }}
              active={point.uid === selectedUid}
              editing
              unconfirmed={point.fromLegacy}
              onPointerDown={startDrag(point.uid)}
              onKeyDown={nudge(point)}
              onClick={() => onSelect(point.uid)}
            />
          )
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">Select the picture to add a hotspot. Drag a number to move it, or focus it and use the arrow keys.</p>
    </div>
  );
}
