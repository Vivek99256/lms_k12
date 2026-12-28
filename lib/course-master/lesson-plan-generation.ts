/**
 * What the Course Master shows for a chapter whose lesson plan is built automatically from the stored curriculum and textbook.
 * Pure (no fetch, no React) so the wording and the polling rule are testable. The backend decides the state; this only words it.
 */

import { isProtection, type Protection } from './lesson-plan-revision';

export type GenerationState = 'completed' | 'generating' | 'pending' | 'failed' | 'not_generated';

export interface BlockedConcept {
  id: number;
  name: string;
  topic: string;
  /** Concept Intelligence sections that are still empty */
  sections: string[];
}

export interface GenerationBlocker {
  code: string;
  message: string;
  /** the concepts behind an incomplete-intelligence blocker, with their empty sections */
  concepts?: BlockedConcept[];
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
  /** completed only: who may still change the plan; null when the backend did not say */
  protection?: Protection | null;
  /** completed only: suggested revisions waiting for a decision */
  pending_revisions?: number;
  /** completed + generated only: periods the curriculum time allows vs periods the stored content fills */
  periods?: { required: number; planned: number } | null;
}

export interface GenerationView {
  title: string;
  description: string;
  tone: 'neutral' | 'progress' | 'danger';
  /** one line per affected concept (name and its empty sections), when the backend named them */
  details: string[];
  /** label of the action button, or null when there is nothing to start */
  action: string | null;
  /** keep asking the server until the state changes */
  polling: boolean;
}

export function isGenerationState(value: unknown): value is GenerationState {
  return value === 'completed' || value === 'generating' || value === 'pending' || value === 'failed' || value === 'not_generated';
}

/** The duration advisory codes the backend raises when allowed time and planned days differ. */
export const DURATION_ADVISORY_CODES = ['periods_exceed_stored_content', 'curriculum_hours_far_from_content', 'hours_estimated_from_unit_share'];

function parsePeriods(v: unknown): { required: number; planned: number } | null {
  if (typeof v !== 'object' || v === null) return null;
  const p = v as Record<string, unknown>;
  return typeof p.required === 'number' && typeof p.planned === 'number' ? { required: p.required, planned: p.planned } : null;
}

export function describeGeneration(status: GenerationStatus | null, chapterName: string): GenerationView {
  const name = chapterName ? `"${chapterName}"` : 'this chapter';
  if (!status) {
    return { title: 'No lesson plan yet', description: `A lesson plan has not been authored for ${name} yet.`, tone: 'neutral', details: [], action: null, polling: false };
  }
  switch (status.state) {
    case 'generating':
      return { title: 'Generating the lesson plan', description: `The lesson plan for ${name} is being built from the stored curriculum and textbook.`, tone: 'progress', details: [], action: null, polling: true };
    case 'pending':
      if (status.queued || status.blockers.length === 0) {
        return { title: 'Lesson plan queued', description: `The lesson plan for ${name} is waiting to be built.`, tone: 'progress', details: [], action: status.can_retry ? 'Generate now' : null, polling: true };
      }
      if (status.blockers.some((b) => b.code === 'intelligence_incomplete')) {
        const blocker = status.blockers.find((b) => b.code === 'intelligence_incomplete');
        const details = (blocker?.concepts ?? []).map((c) => `${c.name || 'Unnamed concept'}${c.topic ? ` (${c.topic})` : ''}: missing ${c.sections.join(', ')}`);
        return {
          title: 'Concept details are incomplete',
          description: `The lesson plan for ${name} is not built on partial data. ${blocker?.message ?? ''}`,
          tone: 'neutral',
          details,
          action: null,
          polling: false,
        };
      }
      return {
        title: 'Waiting for textbook data',
        description: `The lesson plan for ${name} is created automatically once the textbook content is stored (the curriculum theme and hours are matched or estimated for you): ${status.blockers.map((b) => b.message).join(' ')}`,
        tone: 'neutral',
        details: [],
        action: null,
        polling: false,
      };
    case 'failed':
      return { title: 'Lesson plan could not be generated', description: status.error || 'The generation stopped unexpectedly.', tone: 'danger', details: [], action: 'Retry generation', polling: false };
    case 'not_generated':
      return { title: 'Lesson plan not generated yet', description: `The stored curriculum and textbook for ${name} are ready. Generate the lesson plan, or write one by hand.`, tone: 'neutral', details: [], action: 'Generate lesson plan', polling: false };
    default:
      return { title: 'No lesson plan yet', description: `A lesson plan has not been authored for ${name} yet.`, tone: 'neutral', details: [], action: null, polling: false };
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
          if (!o || typeof o.message !== 'string') return [];
          const concepts = Array.isArray(o.concepts)
            ? o.concepts.flatMap((x): BlockedConcept[] => {
                const c = x as Record<string, unknown> | null;
                if (!c || typeof c.name !== 'string') return [];
                return [{ id: typeof c.id === 'number' ? c.id : 0, name: c.name, topic: typeof c.topic === 'string' ? c.topic : '', sections: Array.isArray(c.sections) ? c.sections.filter((s): s is string => typeof s === 'string') : [] }];
              })
            : undefined;
          return [{ code: typeof o.code === 'string' ? o.code : '', message: o.message, ...(concepts && concepts.length > 0 ? { concepts } : {}) }];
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
    protection: isProtection(r.protection) ? r.protection : null,
    pending_revisions: typeof r.pending_revisions === 'number' && r.pending_revisions > 0 ? Math.floor(r.pending_revisions) : 0,
    periods: parsePeriods(r.periods),
  };
}
