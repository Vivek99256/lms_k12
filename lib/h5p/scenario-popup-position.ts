/**
 * Where a hotspot's popup goes.
 *
 * Pure geometry, no DOM: the stage measures itself and the popup and asks this where to put the card. Everything is
 * in pixels relative to the stage's top-left corner (the popup is absolutely positioned inside the stage, never in
 * a full-screen layer, so the picture stays visible and the card cannot leave it).
 *
 * Rules, in order:
 *   1. On a narrow stage the card spans the stage width and sits above or below the marker, wherever there is more
 *      room. Wide enough to read, never wider than the stage.
 *   2. Otherwise try the right of the marker, then the left, then below, then above; take the first side where the
 *      whole card fits.
 *   3. If no side fits, take the side with the most room and shrink the card to it (`maxHeight`), so the card
 *      scrolls inside itself instead of clipping.
 *   4. The card is always clamped into the stage; the arrow keeps pointing at the marker.
 */

export type PopupSide = 'right' | 'left' | 'bottom' | 'top';

export interface PopupInput {
  /** Marker centre. */
  anchor: { x: number; y: number };
  stage: { width: number; height: number };
  /** Natural size of the card (its content size at `preferredWidth`). */
  popup: { width: number; height: number };
  /** Marker diameter. */
  marker?: number;
  /** Space between the marker and the card. */
  gap?: number;
  /** Space kept free along the stage edge. */
  margin?: number;
  /** Below this stage width the card spans the stage. */
  narrow?: number;
  /** Keep the card at least this tall when it has to shrink. */
  minHeight?: number;
}

export interface PopupPlacement {
  left: number;
  top: number;
  width: number;
  /** Set when the card does not fit whole: it must scroll inside this height. */
  maxHeight: number | null;
  side: PopupSide;
  /** Where the arrow sits along the card edge facing the marker, px from the card's left (top/bottom) or top (left/right). */
  arrowOffset: number;
  /** For the open animation: where on the card the marker is, so the card grows from it. */
  origin: { x: number; y: number };
}

export const POPUP_DEFAULTS = { marker: 36, gap: 12, margin: 8, narrow: 520, minHeight: 160 } as const;

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), Math.max(min, max));

export function placePopup(input: PopupInput): PopupPlacement {
  const marker = input.marker ?? POPUP_DEFAULTS.marker;
  const gap = input.gap ?? POPUP_DEFAULTS.gap;
  const margin = input.margin ?? POPUP_DEFAULTS.margin;
  const narrow = input.narrow ?? POPUP_DEFAULTS.narrow;
  const minHeight = input.minHeight ?? POPUP_DEFAULTS.minHeight;
  const { stage, anchor } = input;

  const usableW = Math.max(0, stage.width - margin * 2);
  const usableH = Math.max(0, stage.height - margin * 2);
  const isNarrow = stage.width < narrow;
  const width = isNarrow ? usableW : Math.min(input.popup.width, usableW);
  const height = input.popup.height;
  const offset = marker / 2 + gap;

  // Room on each side of the marker, measured from the marker's edge to the stage margin.
  const room = {
    right: stage.width - margin - (anchor.x + offset),
    left: anchor.x - offset - margin,
    bottom: stage.height - margin - (anchor.y + offset),
    top: anchor.y - offset - margin,
  };

  const fits = (side: PopupSide): boolean =>
    side === 'right' || side === 'left' ? room[side] >= width && height <= usableH : room[side] >= height && width <= usableW;

  let side: PopupSide;
  if (isNarrow) {
    side = room.bottom >= room.top ? 'bottom' : 'top';
  } else {
    side = (['right', 'left', 'bottom', 'top'] as const).find(fits) ?? (Object.keys(room) as PopupSide[]).reduce((best, s) => (room[s] > room[best] ? s : best), 'right');
  }

  let left: number;
  let top: number;
  let maxHeight: number | null = null;

  if (side === 'right' || side === 'left') {
    left = side === 'right' ? anchor.x + offset : anchor.x - offset - width;
    left = clamp(left, margin, stage.width - margin - width);
    // Centre on the marker, then keep inside the stage.
    const available = usableH;
    const cardHeight = Math.min(height, available);
    if (height > available) maxHeight = Math.max(minHeight, available);
    top = clamp(anchor.y - cardHeight / 2, margin, stage.height - margin - cardHeight);
  } else {
    const available = clamp(room[side], 0, usableH);
    let cardHeight = height;
    if (height > available) {
      // Shrink to the room on this side, but never to nothing: below minHeight the card may cover the marker's row.
      cardHeight = Math.max(Math.min(height, usableH), 0);
      maxHeight = Math.max(Math.min(available, height), Math.min(minHeight, usableH));
      cardHeight = maxHeight;
    }
    left = clamp(anchor.x - width / 2, margin, stage.width - margin - width);
    top = side === 'bottom' ? anchor.y + offset : anchor.y - offset - cardHeight;
    top = clamp(top, margin, stage.height - margin - cardHeight);
  }

  const cardH = maxHeight ?? Math.min(height, usableH);
  const arrowOffset =
    side === 'right' || side === 'left'
      ? clamp(anchor.y - top, 14, cardH - 14)
      : clamp(anchor.x - left, 14, width - 14);

  return {
    left,
    top,
    width,
    maxHeight,
    side,
    arrowOffset,
    origin: { x: clamp(anchor.x - left, 0, width), y: clamp(anchor.y - top, 0, cardH) },
  };
}

/** Whether the whole card is inside the stage. Used by tests and by a dev-time guard. */
export function isInsideStage(placement: PopupPlacement, popupHeight: number, stage: { width: number; height: number }): boolean {
  const h = placement.maxHeight ?? popupHeight;

  return placement.left >= 0 && placement.top >= 0 && placement.left + placement.width <= stage.width && placement.top + h <= stage.height;
}
