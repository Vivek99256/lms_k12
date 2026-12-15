/**
 * Pure timing, seeking and scoring rules for the interactive video player.
 *
 * Kept free of React and the DOM so the rules that decide *when* a question
 * opens (and whether a learner may skip it) can be unit tested.
 */

export type PlayerMode = 'practice' | 'assessment';

/** Tolerance for float timestamps and the gap between two animation frames. */
export const TIME_EPSILON = 0.05;

/**
 * A playback position change larger than this between two checks is a seek,
 * not normal playback. Practice mode does not open questions the learner
 * jumped over; assessment mode does (see `nextDue`).
 */
export const CONTINUOUS_MAX_JUMP = 1.5;

/** A marker closer than this to the end can never be reached by playback. */
export const END_GUARD_SECONDS = 0.3;

export interface TimedInteraction {
  time: number | string | null | undefined;
}

export interface InteractionOutcome {
  /** The option key the learner picked; null for info cards and skips. */
  selected: string | null;
  /** null when the interaction is not scored (info card) or was skipped. */
  correct: boolean | null;
  skipped: boolean;
  /** The option key the server revealed as correct after the answer was submitted (learners only). */
  correctKey?: string | null;
}

export type OutcomeMap = ReadonlyMap<number, InteractionOutcome>;

export function interactionSeconds(interaction: TimedInteraction): number {
  const value = Number(interaction.time ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Round to one decimal, which is what a person can see on a scrubber. */
export function roundTenths(seconds: number): number {
  return Math.round(Math.max(0, seconds) * 10) / 10;
}

export interface DueInteraction {
  index: number;
  /** Where the video should sit while the question is open. */
  snapTo: number;
}

/**
 * The interaction that must open now, if any.
 *
 * Practice: only when playback crossed the timestamp continuously, so seeking
 * past a question never drags the learner back to it.
 * Assessment: any unresolved interaction at or before the current position is
 * due, whichever way the learner got there, and the video snaps back to it.
 */
export function nextDue(input: {
  prev: number;
  curr: number;
  items: readonly TimedInteraction[];
  resolved: ReadonlySet<number>;
  mode: PlayerMode;
}): DueInteraction | null {
  const { prev, curr, items, resolved, mode } = input;
  let best: DueInteraction | null = null;

  items.forEach((item, index) => {
    if (resolved.has(index)) return;
    const time = interactionSeconds(item);
    if (time > curr + TIME_EPSILON) return;
    if (mode === 'practice') {
      const continuous = curr >= prev && curr - prev <= CONTINUOUS_MAX_JUMP;
      if (!continuous || time <= prev) return;
    }
    if (!best || time < best.snapTo) best = { index, snapTo: time };
  });

  return best;
}

/**
 * Where a seek is allowed to land. Assessment mode stops at the first
 * unresolved interaction, so a learner cannot scrub past a mandatory question.
 */
export function clampSeek(input: {
  target: number;
  duration: number;
  items: readonly TimedInteraction[];
  resolved: ReadonlySet<number>;
  mode: PlayerMode;
}): number {
  const { items, resolved, mode } = input;
  const max = input.duration > 0 ? input.duration : Number.POSITIVE_INFINITY;
  let target = Math.min(Math.max(0, input.target), max);

  if (mode === 'assessment') {
    items.forEach((item, index) => {
      if (resolved.has(index)) return;
      const time = interactionSeconds(item);
      if (time < target) target = time;
    });
  }
  return target;
}

/** Time of the first interaction still to answer, or null when none is left. */
export function frontierTime(items: readonly TimedInteraction[], resolved: ReadonlySet<number>): number | null {
  let frontier: number | null = null;
  items.forEach((item, index) => {
    if (resolved.has(index)) return;
    const time = interactionSeconds(item);
    if (frontier === null || time < frontier) frontier = time;
  });
  return frontier;
}

export interface ProgressSummary {
  total: number;
  /** Interactions the learner completed (answered or acknowledged), not skipped. */
  completed: number;
  scored: number;
  correct: number;
}

export function summarize(
  items: ReadonlyArray<TimedInteraction & { interaction_type?: string | null }>,
  outcomes: OutcomeMap
): ProgressSummary {
  let completed = 0;
  let scored = 0;
  let correct = 0;
  items.forEach((item, index) => {
    const outcome = outcomes.get(index);
    if (item.interaction_type !== 'text_input') scored += 1;
    if (!outcome || outcome.skipped) return;
    completed += 1;
    if (outcome.correct === true) correct += 1;
  });
  return { total: items.length, completed, scored, correct };
}



/**
 * Convert "30", "11:50", "1:30:00" or "0:15.5" into seconds, as the Blade form
 * does. Only the last part may carry a fraction (what "add at current time"
 * produces).
 */
export function parseTimeToSeconds(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  const parts = trimmed.split(':').map((part) => part.trim());
  if (parts.length < 2 || parts.length > 3) return null;
  const last = parts[parts.length - 1];
  const head = parts.slice(0, -1);
  if (head.some((part) => !/^\d+$/.test(part)) || !/^\d+(\.\d+)?$/.test(last)) return null;
  const nums = [...head.map(Number), Number(last)];
  return nums.length === 2 ? nums[0] * 60 + nums[1] : nums[0] * 3600 + nums[1] * 60 + nums[2];
}

/** "1:05" or, with tenths, "1:05.4" (tenths are rounded, matching what is stored). */
export function formatClock(seconds: number, tenths = false): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const totalTenths = Math.round(safe * 10);
  const whole = tenths ? Math.floor(totalTenths / 10) : Math.floor(safe);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  const base = h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  return tenths ? `${base}.${totalTenths % 10}` : base;
}

/**
 * Validate a marker time against the video length. Returns an error message,
 * or '' when the time is usable. A duration of 0 means "not loaded yet".
 */
export function validateMarkerTime(seconds: number | null, duration: number): string {
  if (seconds === null) return 'Enter a time as seconds, mm:ss or hh:mm:ss.';
  if (seconds < 0) return 'Time cannot be negative.';
  if (duration > 0 && seconds > duration - END_GUARD_SECONDS) {
    return `This is past the end of the video (${formatClock(duration)}). Choose an earlier time.`;
  }
  return '';
}
