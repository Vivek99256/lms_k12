/**
 * Academic scope handed from Classroom Resource to AI Stack → Automations (Stage 1).
 *
 * The scope travels as database ids in the URL (never names). It is only a preselection: AI Stack applies each id once its
 * own catalogue lists have loaded, and only if that id exists there; the teacher can change every selection.
 */
export const AI_STACK_AUTOMATIONS_ROUTE = '/teach-learn/ai-stack';

/** What AI Stack can be asked to make for a lesson. 'Assessment' is the chapter assessment option. */
export const AI_STACK_RESOURCES = ['Presentation', 'Revision Notes', 'Classroom Activity', 'Remedial Class', 'Assessment'] as const;
export type AiStackResource = (typeof AI_STACK_RESOURCES)[number];

export interface AiStackScopeHint {
  standardId: number | null;
  subjectId: number | null;
  chapterId: number | null;
  /** When the teacher picked content elsewhere, AI Stack lists only these. Null = the normal page. */
  resources: AiStackResource[] | null;
}

function resourceList(value: string | null | undefined): AiStackResource[] | null {
  const asked = String(value ?? '').split(',');
  const known = AI_STACK_RESOURCES.filter((r) => asked.includes(r));
  return known.length > 0 ? known : null;
}

function positiveInt(value: unknown): number | null {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function buildAiStackScopeHref(scope: { standardId?: unknown; subjectId?: unknown; chapterId?: unknown; resources?: readonly AiStackResource[] }): string {
  const params = new URLSearchParams({ tab: 'automations' });
  const standard = positiveInt(scope.standardId);
  const subject = positiveInt(scope.subjectId);
  const chapter = positiveInt(scope.chapterId);
  if (standard) params.set('standardId', String(standard));
  if (subject) params.set('subjectId', String(subject));
  if (chapter) params.set('chapterId', String(chapter));
  if (scope.resources?.length) params.set('resources', scope.resources.join(','));
  return `${AI_STACK_AUTOMATIONS_ROUTE}?${params.toString()}`;
}

/** URL params are untrusted input: anything that is not a positive integer id is ignored. */
export function parseAiStackScope(params: { get(name: string): string | null } | null | undefined): AiStackScopeHint {
  return {
    standardId: positiveInt(params?.get('standardId')),
    subjectId: positiveInt(params?.get('subjectId')),
    chapterId: positiveInt(params?.get('chapterId')),
    resources: resourceList(params?.get('resources')),
  };
}
