// Explicit "this sentence reveals these items" mapping. A beat may name the 1-based items of the template's main list it reveals; the template then
// shows each of them at that beat instead of spreading all items evenly over all beats. A scene whose beats name no items is drawn exactly as before.
import type {Beat} from '../schema';

/** Templates whose beats may name items, and the slot of item 1 (cause_effect keeps the cause in slot 0, so its item 0 is the cause). */
export const ITEM_SLOT_OFFSET: Record<string, number> = {
  process_flow: 0, cycle: 0, timeline: 0, labeled_diagram: 0, recap: 0, equation_walkthrough: 0, animated_illustration: 0, knowledge_check: 0, math_model: 0, cause_effect: 1,
};

/**
 * Start frame of the template slot `slot` when a beat names it, else null (the caller then uses its even spread).
 * Items named by one beat are staggered a little so a sentence that introduces three objects shows them one after another.
 */
export function explicitStart(template: string, beats: Beat[], slot: number, fps: number): number | null {
  const offset = ITEM_SLOT_OFFSET[template];
  if (offset === undefined) return null;
  const item = slot - offset + 1; // item numbers are 1-based; with an offset, item 0 is the slot before item 1 (the cause)
  for (const b of beats) {
    const items = b.items;
    if (!items || items.length === 0) continue;
    const at = items.indexOf(item);
    if (at >= 0) return Math.max(6, b.frame + at * Math.round(fps * 0.3));
  }
  return null;
}

/** Frame at which a knowledge check shows its answer: the beat the plan marks as the reveal, never before the options have had thinking time. */
export function revealFrame(beats: Beat[], earliest: number): number | null {
  const b = beats.find((x) => x.reveal === true);
  return b ? Math.max(b.frame, earliest) : null;
}
