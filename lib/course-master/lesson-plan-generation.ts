/**
 * What the Course Master shows for a chapter whose lesson plan is built automatically from the stored curriculum and textbook.
 * Pure (no fetch, no React) so the wording and the polling rule are testable. The backend decides the state; this only words it.
 */

export type GenerationState = 'completed' | 'generating' | 'pending' | 'failed' | 'not_generated';

export interface GenerationBlocker {
  code: string;
  message: string;
}

export interface GenerationStatus {
  state: GenerationState;
  /** completed only: 'generated' (built automatically) or 'manual' (a person wrote it) */
  source: 'generated' | 'manual' | null;
  lesson_plan_id: number | null;
  blockers: GenerationBlocker[];
  advisories: GenerationBlocker[];
  error: string | null;
  can_retry: boolean;
  queued?: boolean;
}

export interface GenerationView {
  title: string;
  description: string;
  tone: 'neutral' | 'progress' | 'danger';
  /** label of the action button, or null when there is nothing to start */
  action: string | null;
  /** keep asking the server until the state changes */
  polling: boolean;
}

export function isGenerationState(value: unknown): value is GenerationState {
  return value === 'completed' || value === 'generating' || value === 'pending' || value === 'failed' || value === 'not_generated';
}

export function describeGeneration(status: GenerationStatus | null, chapterName: string): GenerationView {
  const name = chapterName ? `"${chapterName}"` : 'this chapter';
  if (!status) {
    return { title: 'No lesson plan yet', description: `A lesson plan has not been authored for ${name} yet.`, tone: 'neutral', action: null, polling: false };
  }
  switch (status.state) {
    case 'generating':
      return { title: 'Generating the lesson plan', description: `The lesson plan for ${name} is being built from the stored curriculum and textbook.`, tone: 'progress', action: null, polling: true };
    case 'pending':
      if (status.queued || status.blockers.length === 0) {
        return { title: 'Lesson plan queued', description: `The lesson plan for ${name} is waiting to be built.`, tone: 'progress', action: status.can_retry ? 'Generate now' : null, polling: true };
      }
      return {
        title: 'Waiting for curriculum and textbook data',
        description: `The lesson plan for ${name} is created automatically once this is stored: ${status.blockers.map((b) => b.message).join(' ')}`,
        tone: 'neutral',
        action: null,
        polling: false,
      };
    case 'failed':
      return { title: 'Lesson plan could not be generated', description: status.error || 'The generation stopped unexpectedly.', tone: 'danger', action: 'Retry generation', polling: false };
    case 'not_generated':
      return { title: 'Lesson plan not generated yet', description: `The stored curriculum and textbook for ${name} are ready. Generate the lesson plan, or write one by hand.`, tone: 'neutral', action: 'Generate lesson plan', polling: false };
    default:
      return { title: 'No lesson plan yet', description: `A lesson plan has not been authored for ${name} yet.`, tone: 'neutral', action: null, polling: false };
  }
}

/** Narrow an untrusted API payload to a GenerationStatus, or null when it is not one. */
export function parseGenerationStatus(raw: unknown): GenerationStatus | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!isGenerationState(r.state)) return null;
  const list = (v: unknown): GenerationBlocker[] =>
    Array.isArray(v)
      ? v.flatMap((i) => {
          const o = i as Record<string, unknown> | null;
          return o && typeof o.message === 'string' ? [{ code: typeof o.code === 'string' ? o.code : '', message: o.message }] : [];
        })
      : [];
  return {
    state: r.state,
    source: r.source === 'generated' || r.source === 'manual' ? r.source : null,
    lesson_plan_id: typeof r.lesson_plan_id === 'number' ? r.lesson_plan_id : null,
    blockers: list(r.blockers),
    advisories: list(r.advisories),
    error: typeof r.error === 'string' ? r.error : null,
    can_retry: r.can_retry === true,
    queued: r.queued === true,
  };
}
