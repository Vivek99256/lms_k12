// Frame arithmetic for the board components, always through PanelTime (`at`, `dur`) so narration cues and `speed` are respected. No React.
import type {PanelTime} from '../../panel-time.ts';
import type {At} from '../../types.ts';

/** Where an animation starts (panel-local frame): the cue if it resolves, otherwise the given fallback. */
export const startFrame = (time: PanelTime, at: At | undefined, fallbackFrame: number): number => {
  const f = time.at(at);
  return f === null ? fallbackFrame : f;
};

/** Linear progress 0..1 of an animation of `ms` starting at `start` (frames), plus its end frame. */
export function span(time: PanelTime, start: number, ms: number): {p: number; start: number; end: number} {
  const d = time.dur(ms);
  return {p: Math.min(1, Math.max(0, (time.frame - start) / d)), start, end: start + d};
}

/** Frames for a pause in ms (not slowed or sped by `speed`: pauses between actions follow the pace of the voice). */
export const pauseFrames = (time: PanelTime, ms: number) => Math.round((ms / 1000) * time.fps);

/**
 * Like `span`, but if the next action has a cue that arrives before this one would finish at its natural pace, speed this one up (never beyond
 * `maxSpeedup` times) so it ends a short beat before the cue. Without a next cue it is the same as `span`.
 */
export function spanBefore(time: PanelTime, start: number, ms: number, nextStart: number | null, opts: {maxSpeedup?: number; gapMs?: number} = {}): {p: number; start: number; end: number} {
  const natural = time.dur(ms);
  let frames = natural;
  if (nextStart !== null && nextStart > start) {
    const room = nextStart - start - pauseFrames(time, opts.gapMs ?? 150);
    frames = Math.min(natural, Math.max(natural / (opts.maxSpeedup ?? 3), room));
  }
  return {p: Math.min(1, Math.max(0, (time.frame - start) / Math.max(1, frames))), start, end: start + frames};
}
