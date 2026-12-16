import { API_BASE_URL } from '@/app/components/utils/api_url';
import type { DragDropImageFit } from '@/lib/h5p/drag-drop-canvas';
import type { TextActivityType } from '@/lib/h5p/text-activity-markup';
import type { ScenarioBlockData, WirePoint } from '@/lib/h5p/scenario-hotspots';
import { getRequestContext, getSyear } from '@/app/course-master/request-context';

/**
 * H5P content module data layer.
 *
 * Mirrors the Laravel ERP endpoints under `/h5p/*` (routes/lms.php):
 *  - GET  /h5p/html_contents            hub (static cards)
 *  - CRUD /h5p/scenario_based           image hotspot scenarios
 *  - CRUD /h5p/h5p_interactive_video    interactive videos
 *  - GET  /h5p/h5p_mcq                  MCQ levels + quiz payload
 *  - CRUD /h5p/h5p_flashacard           flashcards (Laravel slug kept verbatim)
 *  - POST /get-h5p-ai-scenario          AI scenario generation
 *
 * All GET endpoints return JSON when `type=API` is sent. Writes are
 * web-middleware routes, so multipart updates must use POST + `_method`
 * spoofing exactly like the Blade forms do.
 */

// ---------------------------------------------------------------------------
// Context (chapter / subject / standard) threaded through every H5P page
// ---------------------------------------------------------------------------

export interface H5pContext {
  chapter_id: string;
  standard_id: string;
  subject_id: string;
  chapter_name?: string;
  subject_name?: string;
  standard_name?: string;
}

export function readH5pContext(searchParams: URLSearchParams): H5pContext {
  return {
    chapter_id: searchParams.get('chapter_id') ?? '',
    standard_id: searchParams.get('standard_id') ?? '',
    subject_id: searchParams.get('subject_id') ?? '',
    chapter_name: searchParams.get('chapter_name') ?? undefined,
    subject_name: searchParams.get('subject_name') ?? undefined,
    standard_name: searchParams.get('standard_name') ?? undefined,
  };
}

export function hasH5pContext(ctx: H5pContext): boolean {
  return Boolean(ctx.chapter_id && ctx.standard_id && ctx.subject_id);
}

/** Build the query string forwarded between H5P pages (ids + display names). */
export function h5pContextQuery(ctx: H5pContext, extra?: Record<string, string>): string {
  const params = new URLSearchParams();
  params.set('chapter_id', ctx.chapter_id);
  params.set('standard_id', ctx.standard_id);
  params.set('subject_id', ctx.subject_id);
  if (ctx.chapter_name) params.set('chapter_name', ctx.chapter_name);
  if (ctx.subject_name) params.set('subject_name', ctx.subject_name);
  if (ctx.standard_name) params.set('standard_name', ctx.standard_name);
  for (const [key, value] of Object.entries(extra ?? {})) {
    params.set(key, value);
  }
  return params.toString();
}

/**
 * Laravel gates edit/delete UI with
 * `in_array(session('user_profile_name'), ['student','Student','STUDENT'])`.
 */
export function isStudentProfile(): boolean {
  const profile = getRequestContext()?.user_profile_name ?? '';
  return profile.toLowerCase() === 'student';
}

/** Identity fields the Laravel MCQ certificate reads from the session. */
export function getUserIdentity(): { name: string; schoolName: string; schoolLogo: string } {
  if (typeof window === 'undefined') return { name: '', schoolName: '', schoolLogo: '' };
  try {
    const userData = JSON.parse(localStorage.getItem('userData') || '{}') as Record<string, unknown>;
    const auth = JSON.parse(localStorage.getItem('auth') || '{}') as Record<string, unknown>;
    const name = String(userData.name ?? auth.name ?? '');
    const schoolName = String(userData.school_name ?? '');
    const logo = String(userData.school_logo ?? userData.logo ?? '');
    return { name, schoolName, schoolLogo: logo };
  } catch {
    return { name: '', schoolName: '', schoolLogo: '' };
  }
}

// ---------------------------------------------------------------------------
// Shared request plumbing
// ---------------------------------------------------------------------------

/*
 * The helpers from here down to `buildFormData`, plus `postH5pJson` and
 * `methodOverride` further on, are EXPORTED because `h5p-content-types.ts`
 * builds the four 2026-09-21 types on them.
 *
 * They were private while this file was the only caller. They are the
 * session, header, error-unwrapping and URL rules every H5P endpoint in this
 * ERP shares, and a second copy of the tenancy plumbing is the last thing
 * this module needs.
 */
export interface SessionParams {
  sub_institute_id: number;
  user_id: number;
  user_profile_name: string;
  syear: string;
}

export function requireSession(): SessionParams {
  const ctx = getRequestContext();
  if (!ctx) {
    throw new Error('Your session has expired. Please log in again.');
  }
  return {
    sub_institute_id: ctx.sub_institute_id,
    user_id: ctx.user_id,
    user_profile_name: ctx.user_profile_name,
    syear: getSyear(),
  };
}

export function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (typeof window !== 'undefined') {
    try {
      const userData = JSON.parse(localStorage.getItem('userData') || '{}') as Record<string, unknown>;
      const token = userData.user_token ?? userData.token;
      if (token) headers.Authorization = `Bearer ${String(token)}`;
    } catch {
      // Ignore malformed localStorage; endpoints are session-exempt for type=API.
    }
  }
  return headers;
}

export async function readApiJson(res: Response, fallback: string): Promise<Record<string, unknown>> {
  const text = await res.text();
  const trimmed = text.trim();

  if (!trimmed) return {};

  const contentType = res.headers.get('content-type') ?? '';
  const looksLikeJson =
    contentType.toLowerCase().includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[');

  if (looksLikeJson) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return { data: parsed };
    } catch {
      // Fall through so HTML error pages become readable messages.
    }
  }

  // The scenario store action can return the bare string "Invalid file".
  if (trimmed.length < 200 && !trimmed.startsWith('<')) {
    throw new Error(`${fallback}: ${trimmed}`);
  }

  throw new Error(`${fallback}. Please try again later.`);
}

export function getApiErrorMessage(raw: Record<string, unknown>, fallback: string): string {
  const errors = raw.errors;
  if (errors && typeof errors === 'object') {
    for (const value of Object.values(errors as Record<string, unknown>)) {
      if (Array.isArray(value) && value.length > 0) return String(value[0]);
      if (typeof value === 'string' && value.trim()) return value;
    }
  }
  return (raw.message as string) || fallback;
}

/** Laravel responses in this module mix `{status: 1}`, `{status: true}` and `{status_code: 1}`. */
export function isApiSuccess(raw: Record<string, unknown>): boolean {
  const status = raw.status ?? raw.status_code;
  return status === 1 || status === '1' || status === true;
}

export function contextParams(ctx: H5pContext): Record<string, string> {
  return {
    chapter_id: ctx.chapter_id,
    standard_id: ctx.standard_id,
    subject_id: ctx.subject_id,
  };
}

export function buildGetUrl(path: string, params: Record<string, string | number | undefined>): string {
  const url = new URL(`${API_BASE_URL}${path}`);
  url.searchParams.set('type', 'API');
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }
  return url.toString();
}

export function buildFormData(fields: Record<string, string | number | undefined>): FormData {
  const fd = new FormData();
  fd.append('type', 'API');
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) fd.append(key, String(value));
  }
  return fd;
}

// ---------------------------------------------------------------------------
// Types (mirroring the Laravel migrations)
// ---------------------------------------------------------------------------

export interface H5pScenarioPoint {
  id: number;
  scenario_id: number;
  title: string;
  description: string | null;
  /** Legacy pixels while `coord_unit` is 'px'; the rounded percent otherwise. Use `x_pct` / `y_pct` for converted hotspots. */
  position_x: number;
  position_y: number;
  /** Percent of the picture (0-100). Null until a teacher saves the hotspot in the popup studio. */
  x_pct?: number | null;
  y_pct?: number | null;
  coord_unit?: 'px' | 'pct' | string;
  sort_order?: number;
  /** The popup's content and questions. Absent on servers that predate the popup hotspots. */
  blocks?: ScenarioBlockData[];
}

export interface H5pScenario {
  id: number;
  standard_id: number | null;
  subject_id: number | null;
  chapter_id: number | null;
  title: string;
  description: string | null;
  file_path: string;
  sub_institute_id: number | null;
  created_by?: number | null;
  points?: H5pScenarioPoint[];
  /** Absent on servers that predate the popup hotspots; treat as published / exploration. */
  status?: 'draft' | 'published';
  mode?: 'exploration' | 'assessment';
  max_attempts?: number;
  pass_percentage?: number;
  ai_generated?: boolean;
  image_width?: number | null;
  image_height?: number | null;
}

/** Payload shape the Laravel store/update actions expect in the `points` JSON string. */
export interface ScenarioPointInput {
  id: number | null;
  title: string;
  description: string;
  x: number;
  y: number;
}

export type VideoInteractionType =
  | 'multiple_choice'
  | 'true_false'
  | 'text_input'
  | 'fill_blanks'
  | 'drag_words'
  | 'match_pairs';

export interface H5pVideoInteraction {
  id: number;
  video_id: number;
  time: number | null;
  interaction_type: VideoInteractionType | string | null;
  question: string | null;
  /** JSON object keyed "1".."n", stored as a string. */
  options: string | null;
  /** Absent for learners: the server only reveals it after the learner has submitted an answer. */
  correct_answer?: string | null;
}

export interface H5pInteractiveVideo {
  id: number;
  title: string | null;
  video_path: string | null;
  standard_id: number | null;
  subject_id: number | null;
  chapter_id: number | null;
  syear: string | null;
  sub_institute_id: number;
  created_by?: number | null;
  interactions?: H5pVideoInteraction[];
  interactions_count?: number;
  /** True when the server grades answers for this viewer (learners); teachers get the keys and grade locally. */
  server_graded?: boolean;
}

export interface VideoInteractionInput {
  /** Seconds (the Laravel form converts mm:ss / hh:mm:ss client-side). */
  time: number;
  interaction_type: VideoInteractionType;
  question: string;
  /** Multiple choice options in order; ignored for other types. */
  options: string[];
  /** MC: 1-based option index as string. TF: "1" (true) | "2" (false). Text: optional answer. */
  correct_answer: string;
}

export interface H5pFlashcard {
  id: number;
  standard_id: number | null;
  subject_id: number | null;
  chapter_id: number | null;
  content: string | null;
  question: string | null;
  correct_answer: string | null;
  hint: string | null;
  sub_institute_id: number | null;
}

export interface FlashcardInput {
  question: string;
  content: string;
  correct_answer: string;
  hint: string;
}

export interface McqLevel {
  id: number;
  name: string;
}

export interface McqQuestion {
  question_id: number;
  question_text: string;
}

export interface McqAnswer {
  id: number;
  question_id: number;
  answer: string;
  feedback: string | null;
  /** 1 marks the correct option. */
  correct_answer: number | string;
}

export interface McqIndexPayload {
  mcq_levels: McqLevel[];
  selectedLevel: string | null;
  question_arr: McqQuestion[];
  answer_arr: Record<string, McqAnswer[]>;
}

export interface AiScenarioPoint {
  title: string;
  description: string;
  /** Percentages 0-100; converted to pixels by the caller (as the Blade JS does). */
  x: number;
  y: number;
}

export interface AiScenarioResult {
  description: string;
  points: AiScenarioPoint[];
}

export interface MutationResult {
  status: boolean;
  message: string;
}

// ---------------------------------------------------------------------------
// Hub API
// ---------------------------------------------------------------------------

export interface H5pHubModule {
  id: number;
  title: string;
  description: string;
  /** Legacy icon class from the backend (fa/mdi) — mapped to lucide client-side. */
  icon: string;
  /** Laravel route name, e.g. "scenario_based.index". */
  route: string;
}

/** Laravel route names → Next.js routes for the H5P sub-modules. */
export const H5P_ROUTE_MAP: Record<string, string> = {
  'html_contents.index': '/h5p/html_contents',
  'scenario_based.index': '/h5p/scenario_based',
  'h5p_interactive_video.index': '/h5p/h5p_interactive_video',
  'h5p_mcq.index': '/h5p/h5p_mcq',
  'h5p_flashacard.index': '/h5p/h5p_flashacard',
  'h5p_drag_drop.index': '/h5p/h5p_drag_drop',
  'h5p_drag_text.index': '/h5p/h5p_drag_text',
  'h5p_blanks.index': '/h5p/h5p_blanks',
  'h5p_mark_the_words.index': '/h5p/h5p_mark_the_words',

  // 2026-09-21 vertical. `image_hotspots` is the new H5P.ImageHotspots type;
  // `scenario_based.index` above is the older, simpler image-hotspot type over
  // h5p_scenarios, and is unchanged.
  'h5p_image_hotspots.index': '/h5p/h5p_image_hotspots',
  'h5p_memory_game.index': '/h5p/h5p_memory_game',
  'h5p_course_presentation.index': '/h5p/h5p_course_presentation',
  'h5p_arithmetic_quiz.index': '/h5p/h5p_arithmetic_quiz',

  // 2026-09-21, second vertical: the two question types. `h5p_mcq.index`
  // above is the chapter question bank's multiple-choice slice and is a
  // different thing entirely -- it has no draft state and no package
  // exchange, and it is unchanged.
  'h5p_single_choice_set.index': '/h5p/h5p_single_choice_set',
  'h5p_true_false.index': '/h5p/h5p_true_false',

  // 2026-10-10: Branching Scenario. A native type over its own tables, played
  // by this product's player; see docs/h5p-branching-scenario.md.
  'h5p_branching_scenario.index': '/h5p/h5p_branching_scenario',
};

export async function fetchHubModules(ctx: H5pContext): Promise<H5pHubModule[]> {
  const url = buildGetUrl('/h5p/html_contents', contextParams(ctx));
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load H5P modules');
  if (!res.ok) throw new Error(getApiErrorMessage(raw, 'Couldn’t load H5P modules'));
  return (raw.contentLists as H5pHubModule[]) ?? [];
}

// ---------------------------------------------------------------------------
// Scenario API
// ---------------------------------------------------------------------------

export async function fetchScenarios(ctx: H5pContext): Promise<H5pScenario[]> {
  const session = requireSession();
  const url = buildGetUrl('/h5p/scenario_based', {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_profile_name: session.user_profile_name,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load scenarios');
  if (!res.ok) throw new Error(getApiErrorMessage(raw, 'Couldn’t load scenarios'));
  return (raw.scenarioLists as H5pScenario[]) ?? [];
}

/** Uses the resource `show` endpoint; the payload key is `scenario`. */
export async function fetchScenario(id: number | string, ctx: H5pContext): Promise<H5pScenario> {
  const url = buildGetUrl(`/h5p/scenario_based/${id}`, contextParams(ctx));
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load scenario');
  if (!res.ok || !raw.scenario) {
    throw new Error(getApiErrorMessage(raw, (raw.error as string) || 'Scenario not found'));
  }
  return raw.scenario as H5pScenario;
}

export interface ScenarioSavePayload {
  title: string;
  description: string;
  points: ScenarioPointInput[];
  image?: File | null;
}

export async function createScenario(ctx: H5pContext, payload: ScenarioSavePayload): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    title: payload.title,
    description: payload.description,
    points: JSON.stringify(payload.points),
  });
  if (payload.image) fd.append('image', payload.image);

  const res = await fetch(`${API_BASE_URL}/h5p/scenario_based`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t create scenario');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t create scenario'));
  }
  return { status: true, message: (raw.message as string) || 'Scenario created successfully' };
}

/**
 * Backend quirk: `scenario_based.update` has no JSON response path — it always
 * redirects to the index route. A 2xx/redirected response is treated as success.
 */
export async function updateScenario(
  id: number | string,
  ctx: H5pContext,
  payload: ScenarioSavePayload
): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    _method: 'PUT',
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    title: payload.title,
    description: payload.description,
    points: JSON.stringify(payload.points),
  });
  if (payload.image) fd.append('image', payload.image);

  const res = await fetch(`${API_BASE_URL}/h5p/scenario_based/${id}`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  if (!res.ok && !res.redirected) {
    throw new Error("We couldn’t update the scenario. Please try again.");
  }
  return { status: true, message: 'Scenario updated successfully!' };
}

export async function deleteScenario(id: number | string, ctx: H5pContext): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    _method: 'DELETE',
    ...contextParams(ctx),
    user_id: session.user_id,
  });
  const res = await fetch(`${API_BASE_URL}/h5p/scenario_based/${id}`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t delete scenario');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t delete scenario'));
  }
  return { status: true, message: (raw.message as string) || 'Scenario deleted successfully!' };
}

// --- Popup hotspots: studio, media, AI draft, learner attempts ----------------

/** A scenario and whether this learner's answers are graded by the server (always false for teachers). */
export async function fetchScenarioDetail(
  id: number | string,
  ctx: H5pContext
): Promise<{ scenario: H5pScenario; serverGraded: boolean }> {
  const url = buildGetUrl(`/h5p/scenario_based/${id}`, contextParams(ctx));
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load scenario');
  if (!res.ok || !raw.scenario) {
    throw new Error(getApiErrorMessage(raw, (raw.error as string) || 'Scenario not found'));
  }
  return { scenario: raw.scenario as H5pScenario, serverGraded: raw.server_graded === true };
}

export interface ScenarioStudioPayload {
  title: string;
  description: string;
  status: 'draft' | 'published';
  mode: 'exploration' | 'assessment';
  maxAttempts: number;
  passPercentage: number;
  aiGenerated: boolean;
  /** The teacher ticked "I have reviewed this". Required by the server to publish AI-generated content. */
  teacherReviewed: boolean;
  points: WirePoint[];
  image?: File | null;
}

/** Create (no id) or update a scenario from the popup studio. The server validates everything again. */
export async function saveScenarioStudio(
  ctx: H5pContext,
  payload: ScenarioStudioPayload,
  id?: number | string
): Promise<{ id: number; message: string }> {
  const session = requireSession();
  const fd = buildFormData({
    ...(id ? { _method: 'PUT' } : {}),
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    studio: 1,
    title: payload.title,
    description: payload.description,
    status: payload.status,
    mode: payload.mode,
    max_attempts: payload.maxAttempts,
    pass_percentage: payload.passPercentage,
    ai_generated: payload.aiGenerated ? 1 : 0,
    teacher_reviewed: payload.teacherReviewed ? 1 : 0,
    points: JSON.stringify(payload.points),
  });
  if (payload.image) fd.append('image', payload.image);

  const res = await fetch(`${API_BASE_URL}/h5p/scenario_based${id ? `/${id}` : ''}`, { method: 'POST', headers: authHeaders(), body: fd });
  const raw = await readApiJson(res, 'Couldn’t save the scenario');
  if (!res.ok || !isApiSuccess(raw)) throw new Error(getApiErrorMessage(raw, 'Couldn’t save the scenario'));
  return { id: Number(raw.id ?? id), message: (raw.message as string) || 'Scenario saved' };
}

/** Uploads one image, audio or video file for a block; returns the URL to store in it. */
export async function uploadScenarioMedia(ctx: H5pContext, kind: 'image' | 'audio' | 'video', file: File): Promise<string> {
  const session = requireSession();
  const fd = buildFormData({ ...contextParams(ctx), sub_institute_id: session.sub_institute_id, user_id: session.user_id, kind });
  fd.append('file', file);
  const res = await fetch(`${API_BASE_URL}/h5p/scenario_based/media`, { method: 'POST', headers: authHeaders(), body: fd });
  const raw = await readApiJson(res, 'Couldn’t upload the file');
  if (!res.ok || !isApiSuccess(raw) || typeof raw.url !== 'string') throw new Error(getApiErrorMessage(raw, 'Couldn’t upload the file'));
  return raw.url;
}

export interface ScenarioAiDraftResult {
  title: string;
  description: string;
  points: Array<{ title: string; concept: string; x_pct: number | null; y_pct: number | null; blocks: Array<Record<string, unknown>> }>;
  warnings: string[];
  positionsSuggested: boolean;
}

/** A PROPOSAL grounded in the chapter's textbook and concept intelligence. Nothing is saved. */
export async function requestScenarioAiDraft(
  ctx: H5pContext,
  input: { title: string; hotspots: number; image?: File | null }
): Promise<ScenarioAiDraftResult> {
  const session = requireSession();
  const fd = buildFormData({ ...contextParams(ctx), sub_institute_id: session.sub_institute_id, user_id: session.user_id, title: input.title, hotspots: input.hotspots });
  if (input.image) fd.append('image', input.image);
  const res = await fetch(`${API_BASE_URL}/h5p/scenario_based/ai-draft`, { method: 'POST', headers: authHeaders(), body: fd });
  const raw = await readApiJson(res, 'The AI draft failed');
  const draft = raw.draft as Omit<ScenarioAiDraftResult, 'positionsSuggested'> | undefined;
  if (!res.ok || !isApiSuccess(raw) || !draft) throw new Error(getApiErrorMessage(raw, 'The AI draft failed'));
  return { ...draft, positionsSuggested: raw.positions_suggested === true };
}

export interface ScenarioProgress {
  mode: 'exploration' | 'assessment';
  exploration: { done: number; total: number; percent: number; points: Record<string, boolean> };
  /** While an assessment runs this holds counts only; the score arrives with the final result. */
  assessment: { basis: 'questions' | 'coverage'; scored: number; answered?: number; correct?: number; percent?: number | null; passed?: boolean | null; complete: boolean };
}

export interface ScenarioAnswerResult extends ScenarioProgress {
  correct: boolean | null;
  details: boolean[] | null;
  /** Null while an assessment is still running: the key is shown only once the attempt is over. */
  correctAnswer: string | null;
  feedback: string | null;
  selected: string | null;
  alreadyAnswered: boolean;
  canRetry: boolean;
}

export interface ScenarioCompletionResult extends ScenarioProgress {
  completed: boolean;
  /** The key per scored block, revealed now that the attempt is over. */
  answers: Record<string, string>;
}

async function postScenarioAttempt(
  id: number | string,
  segment: 'answer' | 'progress' | 'complete',
  ctx: H5pContext,
  fields: Record<string, string>
): Promise<Record<string, unknown>> {
  const session = requireSession();
  const fd = buildFormData({ ...contextParams(ctx), sub_institute_id: session.sub_institute_id, user_id: session.user_id, syear: session.syear, ...fields });
  const res = await fetch(`${API_BASE_URL}/h5p/scenario_based/${id}/${segment}`, { method: 'POST', headers: authHeaders(), body: fd });
  const raw = await readApiJson(res, 'Couldn’t check your answer');
  if (!res.ok || !isApiSuccess(raw)) {
    // A refused attempt (no attempts left, not finished) still carries a plain message and the progress so far.
    const error = new Error(getApiErrorMessage(raw, 'Couldn’t check your answer')) as Error & { payload?: Record<string, unknown> };
    error.payload = raw;
    throw error;
  }
  return raw;
}

/** The server grades; the key comes back only after the learner has submitted (and, in an assessment, only when the attempt is over). */
export async function submitScenarioAnswer(
  id: number | string,
  ctx: H5pContext,
  input: { blockId: number; answer: string; registration: string }
): Promise<ScenarioAnswerResult> {
  const raw = await postScenarioAttempt(id, 'answer', ctx, { block_id: String(input.blockId), answer: input.answer, registration: input.registration });
  return {
    ...(raw as unknown as ScenarioProgress),
    correct: typeof raw.correct === 'boolean' ? raw.correct : null,
    details: Array.isArray(raw.details) ? (raw.details as boolean[]) : null,
    correctAnswer: raw.correct_answer == null ? null : String(raw.correct_answer),
    feedback: raw.feedback == null ? null : String(raw.feedback),
    selected: raw.selected == null ? null : String(raw.selected),
    alreadyAnswered: raw.already_answered === true,
    canRetry: raw.can_retry === true,
  };
}

/** A hotspot was opened / a content block was shown. Exploration progress; never a score. */
export async function trackScenarioProgress(
  id: number | string,
  ctx: H5pContext,
  input: { pointId: number; blockId?: number; registration: string }
): Promise<ScenarioProgress> {
  const raw = await postScenarioAttempt(id, 'progress', ctx, {
    point_id: String(input.pointId),
    registration: input.registration,
    ...(input.blockId ? { block_id: String(input.blockId) } : {}),
  });
  return raw as unknown as ScenarioProgress;
}

export async function completeScenario(id: number | string, ctx: H5pContext, input: { registration: string }): Promise<ScenarioCompletionResult> {
  const raw = await postScenarioAttempt(id, 'complete', ctx, { registration: input.registration });
  return { ...(raw as unknown as ScenarioProgress), completed: raw.completed === true, answers: (raw.answers as Record<string, string>) ?? {} };
}

export interface AiScenarioRequest {
  prompt: string;
  /** Base64 data URL of the uploaded image (forwarded like the Blade form does). */
  image: string;
  title: string;
  standard: string;
  chapter: string;
  subject: string;
}

// ---------------------------------------------------------------------------
// xAPI telemetry — feeds PAL's real BKT mastery / misconception pipeline
// ---------------------------------------------------------------------------

/**
 * The H5P xAPI ingest pipeline (App\Services\PAL\H5P\H5PXapiPipeline, POST
 * /api/pal/h5p/xapi) is real, working backend infrastructure that genuinely
 * updates BKT mastery and runs misconception detection on the 'answered'
 * verb (config/pal_h5p.php `xapi_verbs.answered.jobs`) -- but until now no
 * H5P player in this frontend ever called it, so it received zero traffic.
 * This is the wiring, not a new pipeline.
 *
 * Best-effort: never throws, never blocks the player. A telemetry failure
 * must not be able to break a student's practice session.
 */
export type H5pXapiVerb = 'answered' | 'completed' | 'attempted' | 'progressed';

export interface H5pXapiStatementInput {
  /** "<h5p_type>:<content_id>", e.g. "flash_cards:123" -- see config/pal_h5p.php h5p_types. */
  objectId: string;
  verb: H5pXapiVerb;
  ctx: H5pContext;
  success?: boolean;
  response?: string;
  durationSeconds?: number;
}

const XAPI_VERB_IRI: Record<H5pXapiVerb, string> = {
  answered: 'http://adlnet.gov/expapi/verbs/answered',
  completed: 'http://adlnet.gov/expapi/verbs/completed',
  attempted: 'http://adlnet.gov/expapi/verbs/attempted',
  progressed: 'http://adlnet.gov/expapi/verbs/progressed',
};

export async function postH5pXapiStatement(input: H5pXapiStatementInput): Promise<void> {
  let session: SessionParams;
  try {
    session = requireSession();
  } catch {
    return;
  }

  const statement: Record<string, unknown> = {
    verb: { id: XAPI_VERB_IRI[input.verb] },
    object: { id: input.objectId },
    timestamp: new Date().toISOString(),
    context: {
      extensions: {
        chapter_id: input.ctx.chapter_id || undefined,
        subject_id: input.ctx.subject_id || undefined,
        standard_id: input.ctx.standard_id || undefined,
      },
    },
  };

  if (input.success !== undefined || input.response !== undefined || input.durationSeconds !== undefined) {
    statement.result = {
      ...(input.success !== undefined ? { success: input.success } : {}),
      ...(input.response !== undefined ? { response: input.response } : {}),
      ...(input.durationSeconds !== undefined
        ? { duration: `PT${Math.max(0, Math.round(input.durationSeconds))}S` }
        : {}),
    };
  }

  try {
    await fetch(`${API_BASE_URL}/api/pal/h5p/xapi`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        learner_id: session.user_id,
        statement,
      }),
    });
  } catch {
    // Best-effort telemetry -- a network failure here must never surface to
    // the student or interrupt the activity they're doing.
  }
}

export async function generateScenarioAI(request: AiScenarioRequest): Promise<AiScenarioResult> {
  const res = await fetch(`${API_BASE_URL}/get-h5p-ai-scenario`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  const raw = await readApiJson(res, 'AI generation failed');
  if (!res.ok || Number(raw.status_code) !== 1) {
    throw new Error(getApiErrorMessage(raw, 'AI generation failed'));
  }
  return {
    description: String(raw.description ?? ''),
    points: (raw.points as AiScenarioPoint[]) ?? [],
  };
}

// ---------------------------------------------------------------------------
// Interactive video API
// ---------------------------------------------------------------------------

export async function fetchVideos(ctx: H5pContext): Promise<H5pInteractiveVideo[]> {
  const session = requireSession();
  const url = buildGetUrl('/h5p/h5p_interactive_video', {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load videos');
  if (!res.ok) throw new Error(getApiErrorMessage(raw, 'Couldn’t load videos'));
  return (raw.videolists as H5pInteractiveVideo[]) ?? [];
}

/** `show` returns the video under `videos`; `edit` under `video` — both include interactions. */
export async function fetchVideo(id: number | string, ctx: H5pContext): Promise<H5pInteractiveVideo> {
  const url = buildGetUrl(`/h5p/h5p_interactive_video/${id}`, contextParams(ctx));
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load video');
  const video = (raw.videos ?? raw.video) as H5pInteractiveVideo | undefined;
  if (!res.ok || !video) {
    throw new Error(getApiErrorMessage(raw, 'Interactive video not found'));
  }
  return { ...video, server_graded: raw.server_graded === true };
}

export interface VideoSavePayload {
  title: string;
  interactions: VideoInteractionInput[];
  /** New upload (required on create, optional on update). */
  videoFile?: File | null;
  /** Existing URL — required by the update validation (`video_path => required|string`). */
  existingVideoPath?: string;
}

function appendInteractions(fd: FormData, interactions: VideoInteractionInput[]): void {
  interactions.forEach((interaction, i) => {
    fd.append(`interactions[${i}][time]`, String(interaction.time));
    fd.append(`interactions[${i}][interaction_type]`, interaction.interaction_type);
    fd.append(`interactions[${i}][question]`, interaction.question);
    // text_input carries the optional title, drag_words the word bank; match_pairs sends its pairs in correct_answer.
    if (['multiple_choice', 'text_input', 'drag_words'].includes(interaction.interaction_type)) {
      for (const option of interaction.options) {
        fd.append(`interactions[${i}][options][]`, option);
      }
    }
    if (interaction.correct_answer !== '') {
      fd.append(`interactions[${i}][correct_answer]`, interaction.correct_answer);
    }
  });
}

export async function createVideo(ctx: H5pContext, payload: VideoSavePayload): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    syear: session.syear,
    title: payload.title,
  });
  if (payload.videoFile) fd.append('video_path', payload.videoFile);
  appendInteractions(fd, payload.interactions);

  const res = await fetch(`${API_BASE_URL}/h5p/h5p_interactive_video`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t create video');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t create video'));
  }
  return { status: true, message: (raw.message as string) || 'Video created successfully' };
}

export async function updateVideo(
  id: number | string,
  ctx: H5pContext,
  payload: VideoSavePayload
): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    _method: 'PUT',
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    syear: session.syear,
    title: payload.title,
    // Validation requires video_path as a string; a replacement file may
    // additionally be sent under the same name (PHP reads them separately).
    video_path: payload.existingVideoPath ?? '',
  });
  if (payload.videoFile) fd.append('video_path', payload.videoFile);
  appendInteractions(fd, payload.interactions);

  const res = await fetch(`${API_BASE_URL}/h5p/h5p_interactive_video/${id}`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t update video');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t update video'));
  }
  return { status: true, message: (raw.message as string) || 'Video updated successfully' };
}

export async function deleteVideo(id: number | string, ctx: H5pContext): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    _method: 'DELETE',
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    syear: session.syear,
  });
  const res = await fetch(`${API_BASE_URL}/h5p/h5p_interactive_video/${id}`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t delete video');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t delete video'));
  }
  return { status: true, message: (raw.message as string) || 'Video deleted successfully' };
}

export interface VideoAnswerResult {
  correct: boolean | null;
  /** The option key the server holds as correct, revealed only in reply to a submitted answer. */
  correctAnswer: string | null;
  alreadyAnswered: boolean;
}

export interface VideoCompletionResult {
  completed: boolean;
  correct: number;
  scored: number;
  answered: number;
  percent: number | null;
}

type AttemptMode = 'practice' | 'assessment';

async function postVideoAttempt(
  videoId: number | string,
  segment: 'answer' | 'complete',
  ctx: H5pContext,
  fields: Record<string, string>
): Promise<Record<string, unknown>> {
  const session = requireSession();
  const fd = buildFormData({
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    syear: session.syear,
    ...fields,
  });
  const res = await fetch(`${API_BASE_URL}/h5p/h5p_interactive_video/${videoId}/${segment}`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t check your answer');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t check your answer'));
  }
  return raw;
}

/** The server grades the answer, records it, and only then reveals the correct key. */
export async function submitVideoAnswer(
  videoId: number | string,
  ctx: H5pContext,
  input: { interactionId: number; answer: string; registration: string; mode: AttemptMode }
): Promise<VideoAnswerResult> {
  const raw = await postVideoAttempt(videoId, 'answer', ctx, {
    interaction_id: String(input.interactionId),
    answer: input.answer,
    registration: input.registration,
    mode: input.mode,
  });
  return {
    correct: typeof raw.correct === 'boolean' ? raw.correct : null,
    correctAnswer: raw.correct_answer == null ? null : String(raw.correct_answer),
    alreadyAnswered: raw.already_answered === true,
  };
}

/** The score comes back from the server; an assessment cannot be completed with a scored question unanswered. */
export async function completeVideo(
  videoId: number | string,
  ctx: H5pContext,
  input: { registration: string; mode: AttemptMode }
): Promise<VideoCompletionResult> {
  const raw = await postVideoAttempt(videoId, 'complete', ctx, { registration: input.registration, mode: input.mode });
  return {
    completed: raw.completed === true,
    correct: Number(raw.correct ?? 0),
    scored: Number(raw.scored ?? 0),
    answered: Number(raw.answered ?? 0),
    percent: raw.percent == null ? null : Number(raw.percent),
  };
}

// Lives in lib/ so the authoring rules around it can be unit tested without this browser-only module.
export { parseTimeToSeconds } from '@/lib/h5p/interactive-video';

export function formatSeconds(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Parse the stored interaction `options` JSON ("1".."n" keyed object). */
export function parseInteractionOptions(
  interaction: Pick<H5pVideoInteraction, 'interaction_type' | 'options'>
): Array<{ key: string; label: string }> {
  if (interaction.interaction_type === 'true_false') {
    const fallback = [
      { key: '1', label: 'True' },
      { key: '2', label: 'False' },
    ];
    if (!interaction.options) return fallback;
    try {
      const parsed = JSON.parse(interaction.options) as Record<string, string>;
      const entries = Object.entries(parsed);
      return entries.length > 0 ? entries.map(([key, label]) => ({ key, label: String(label) })) : fallback;
    } catch {
      return fallback;
    }
  }
  if (!interaction.options) return [];
  try {
    const parsed = JSON.parse(interaction.options) as Record<string, string>;
    return Object.entries(parsed).map(([key, label]) => ({ key, label: String(label) }));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// MCQ API
// ---------------------------------------------------------------------------

/** An H5P type that can be served questions straight from the bank. */
export type H5pBankType =
  | 'h5p_mcq'
  | 'h5p_single_choice_set'
  | 'h5p_true_false'
  | 'h5p_blanks'
  | 'h5p_drag_text'
  | 'h5p_mark_the_words'
  | 'h5p_memory_game'
  | 'h5p_drag_drop'
  | 'h5p_arithmetic_quiz'
  | 'h5p_course_presentation';

/** One question as `/h5p/question_bank/{type}` returns it. */
export interface BankSourcedQuestion {
  question_id: number;
  question_text: string;
  /** The `question_type_catalog` code the server resolved for this row. */
  question_type_code: string | null;
  marks: number | null;
  difficulty: string | null;
  bloom: string | null;
  model_answer: string | null;
  chapter_id: number | null;
  subject_id: number | null;
  standard_id: number | null;
  topic_id: number | null;
  concept_id: number | null;
}

export interface H5pBankPayload {
  h5p_type: string;
  /** The catalogue codes this H5P type can carry. */
  codes: string[];
  selectedLevel: string | null;
  levels: McqLevel[];
  questions: BankSourcedQuestion[];
  answers: Record<string, McqAnswer[]>;
}

/**
 * Questions for any H5P type, read from `lms_question_master`.
 *
 * ONE ENDPOINT FOR EVERY TYPE. Which `question_type_catalog` forms a type can
 * carry is a table in the server's `QuestionBankSource`, not a route, so there
 * is one URL and the type is a path segment. Nothing is authored, nothing is
 * stored -- the rows come back and the shared players in
 * `components/h5p/players` render them.
 *
 * `take` of 0 asks for every match, which is what a library listing wants; a
 * quiz leaves it at the default ten.
 */
export async function fetchH5pQuestionBank(
  h5pType: H5pBankType,
  ctx: H5pContext,
  options: { selectedLevel?: string; take?: number; random?: boolean } = {}
): Promise<H5pBankPayload> {
  const session = requireSession();
  const url = buildGetUrl(`/h5p/question_bank/${h5pType}`, {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    selectedLevel: options.selectedLevel,
    take: options.take,
    random: options.random === false ? 0 : undefined,
  });

  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load question bank content');
  if (!res.ok) throw new Error(getApiErrorMessage(raw, 'Couldn’t load question bank content'));

  return {
    h5p_type: (raw.h5p_type as string) ?? h5pType,
    codes: (raw.codes as string[]) ?? [],
    selectedLevel: (raw.selectedLevel as string | null) ?? null,
    levels: (raw.levels as McqLevel[]) ?? [],
    questions: (raw.questions as BankSourcedQuestion[]) ?? [],
    answers: (raw.answers as Record<string, McqAnswer[]>) ?? {},
  };
}

export async function fetchMcqIndex(ctx: H5pContext, selectedLevel?: string): Promise<McqIndexPayload> {
  const session = requireSession();
  const url = buildGetUrl('/h5p/h5p_mcq', {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    selectedLevel,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load MCQ data');
  if (!res.ok) throw new Error(getApiErrorMessage(raw, 'Couldn’t load MCQ data'));
  return {
    mcq_levels: (raw.mcq_levels as McqLevel[]) ?? [],
    selectedLevel: (raw.selectedLevel as string | null) ?? null,
    question_arr: (raw.question_arr as McqQuestion[]) ?? [],
    answer_arr: (raw.answer_arr as Record<string, McqAnswer[]>) ?? {},
  };
}

// ---------------------------------------------------------------------------
// Flashcard API
// ---------------------------------------------------------------------------

export async function fetchFlashcards(ctx: H5pContext): Promise<H5pFlashcard[]> {
  const session = requireSession();
  const url = buildGetUrl('/h5p/h5p_flashacard', {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load flashcards');
  if (!res.ok) throw new Error(getApiErrorMessage(raw, 'Couldn’t load flashcards'));
  return (raw.flashCards as H5pFlashcard[]) ?? [];
}

/** The edit endpoint validates a request `id` field in addition to the route param. */
export async function fetchFlashcard(id: number | string, ctx: H5pContext): Promise<H5pFlashcard> {
  const session = requireSession();
  const url = buildGetUrl(`/h5p/h5p_flashacard/${id}/edit`, {
    ...contextParams(ctx),
    id,
    sub_institute_id: session.sub_institute_id,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load flashcard');
  if (!res.ok || !raw.card) {
    throw new Error(getApiErrorMessage(raw, 'Flashcard not found'));
  }
  return raw.card as H5pFlashcard;
}

export async function createFlashcards(ctx: H5pContext, cards: FlashcardInput[]): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
  });
  cards.forEach((card, i) => {
    fd.append(`cards[${i}][question]`, card.question);
    fd.append(`cards[${i}][content]`, card.content);
    fd.append(`cards[${i}][correct_answer]`, card.correct_answer);
    fd.append(`cards[${i}][hint]`, card.hint);
  });

  const res = await fetch(`${API_BASE_URL}/h5p/h5p_flashacard`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t create flashcards');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t create flashcards'));
  }
  return { status: true, message: (raw.message as string) || 'Flashcards created successfully!' };
}

export async function updateFlashcard(
  id: number | string,
  ctx: H5pContext,
  card: FlashcardInput
): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    _method: 'PUT',
    ...contextParams(ctx),
    id,
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
  });
  fd.append('cards[0][question]', card.question);
  fd.append('cards[0][content]', card.content);
  fd.append('cards[0][correct_answer]', card.correct_answer);
  fd.append('cards[0][hint]', card.hint);

  const res = await fetch(`${API_BASE_URL}/h5p/h5p_flashacard/${id}`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t update flashcard');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t update flashcard'));
  }
  return { status: true, message: (raw.message as string) || 'Flashcard updated successfully!' };
}

export async function deleteFlashcard(id: number | string, ctx: H5pContext): Promise<MutationResult> {
  const session = requireSession();
  const fd = buildFormData({
    _method: 'DELETE',
    ...contextParams(ctx),
    id,
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
  });
  const res = await fetch(`${API_BASE_URL}/h5p/h5p_flashacard/${id}`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t delete flashcard');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t delete flashcard'));
  }
  // The Laravel destroy response message says "updated"; show the intended copy.
  return { status: true, message: 'Flashcard deleted successfully!' };
}

// ---------------------------------------------------------------------------
// Drag and drop API (H5P.DragQuestion)
// ---------------------------------------------------------------------------

/**
 * Unlike the other types in this module, drag and drop writes JSON rather than
 * multipart. A task is a background plus two arrays of positioned children that
 * reference each other, and flattening that into `elements[0][drop_zone_refs][1]`
 * form keys would be unreadable on both sides. Images are uploaded once by
 * `uploadDragDropImage` and carried as URLs afterwards, so a save -- including
 * an autosave -- costs no image traffic.
 *
 * Geometry is a PERCENTAGE of the canvas everywhere: in this file, in the
 * database, and in H5P.DragQuestion's own params. Nothing converts to pixels
 * until the editor or the player measures its container, which is what lets one
 * authored task render correctly at any width.
 */

export type DragDropElementType = 'text' | 'image';
export type { DragDropImageFit };

export interface H5pDragDropElement {
  id: number;
  drag_drop_id: number;
  element_type: DragDropElementType;
  text: string | null;
  image_path: string | null;
  image_alt: string | null;
  position_x: number;
  position_y: number;
  width: number;
  height: number;
  multiple: boolean;
  /** Zones this draggable may be dropped into. Empty means it is a distractor. */
  drop_zone_ids: number[] | null;
  sort_order: number;
}

export interface H5pDragDropZone {
  id: number;
  drag_drop_id: number;
  label: string | null;
  tip: string | null;
  position_x: number;
  position_y: number;
  width: number;
  height: number;
  /** true = one-to-one (accepts a single draggable); false = one-to-many. */
  single: boolean;
  auto_align: boolean;
  show_label: boolean;
  /** Draggables that are correct here. This is what scoring checks. */
  correct_element_ids: number[] | null;
  sort_order: number;
}

export interface H5pDragDrop {
  id: number;
  standard_id: number | null;
  subject_id: number | null;
  chapter_id: number | null;
  title: string;
  description: string | null;
  task_description: string | null;
  background_image: string | null;
  /**
   * How the background meets the canvas: contain (default, nothing cropped),
   * cover, original or stretch. Rows written before this column existed read
   * back as null and are treated as contain.
   */
  image_fit: DragDropImageFit | null;
  canvas_width: number;
  canvas_height: number;
  pass_percentage: number;
  enable_retry: boolean;
  enable_show_solution: boolean;
  enable_check: boolean;
  single_point: boolean;
  apply_penalties: boolean;
  background_opacity_full: boolean;
  status: 'draft' | 'published' | string;
  published_at: string | null;
  library: string;
  sub_institute_id: number | null;
  zones?: H5pDragDropZone[];
  elements?: H5pDragDropElement[];
}

/**
 * Save payloads address children by `ref`, not id.
 *
 * A ref is a client-side string that is stable for as long as the editor is
 * open. The server inserts elements, maps ref -> real id, then writes the zones
 * with those ids -- so a brand new zone can reference a brand new element in
 * the same save, which is the normal case when authoring from scratch.
 */
export interface DragDropElementInput {
  ref: string;
  element_type: DragDropElementType;
  text: string;
  image_path: string;
  image_alt: string;
  position_x: number;
  position_y: number;
  width: number;
  height: number;
  multiple: boolean;
  drop_zone_refs: string[];
}

export interface DragDropZoneInput {
  ref: string;
  label: string;
  tip: string;
  position_x: number;
  position_y: number;
  width: number;
  height: number;
  single: boolean;
  auto_align: boolean;
  show_label: boolean;
  correct_element_refs: string[];
}

export interface DragDropSavePayload {
  title: string;
  description: string;
  task_description: string;
  background_image: string;
  image_fit: DragDropImageFit;
  canvas_width: number;
  canvas_height: number;
  pass_percentage: number;
  enable_retry: boolean;
  enable_show_solution: boolean;
  enable_check: boolean;
  single_point: boolean;
  apply_penalties: boolean;
  elements: DragDropElementInput[];
  zones: DragDropZoneInput[];
}

/**
 * POST a JSON document to an H5P endpoint that takes one.
 *
 * Shared by drag and drop and by the three text-passage types: both save a
 * document rather than a form, and both need the `type: API` marker and the
 * same success/error unwrapping.
 */
export async function postH5pJson(
  path: string,
  body: Record<string, unknown>,
  fallback: string
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'API', ...body }),
  });
  const raw = await readApiJson(res, fallback);
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, fallback));
  }
  return raw;
}

/**
 * `_method` goes in the QUERY STRING, not the body.
 *
 * Laravel reads the override from the request bag or the query string, and a
 * JSON body populates neither -- so the usual `fd.append('_method', 'PUT')`
 * trick the other types in this file use silently does nothing here and the
 * update arrives as a POST with no matching route.
 */
export function methodOverride(path: string, method: 'PUT' | 'DELETE'): string {
  return `${path}${path.includes('?') ? '&' : '?'}_method=${method}`;
}

export async function fetchDragDrops(ctx: H5pContext): Promise<H5pDragDrop[]> {
  const session = requireSession();
  const url = buildGetUrl('/h5p/h5p_drag_drop', {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_profile_name: session.user_profile_name,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load drag and drop activities');
  if (!res.ok) throw new Error(getApiErrorMessage(raw, 'Couldn’t load drag and drop activities'));
  return (raw.dragDropLists as H5pDragDrop[]) ?? [];
}

export async function fetchDragDrop(id: number | string, ctx: H5pContext): Promise<H5pDragDrop> {
  const session = requireSession();
  const url = buildGetUrl(`/h5p/h5p_drag_drop/${id}`, {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_profile_name: session.user_profile_name,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load activity');
  if (!res.ok || !raw.dragDrop) {
    throw new Error(getApiErrorMessage(raw, 'Activity not found'));
  }
  return raw.dragDrop as H5pDragDrop;
}

export async function createDragDrop(
  ctx: H5pContext,
  payload: DragDropSavePayload
): Promise<MutationResult & { id: number }> {
  const session = requireSession();
  const raw = await postH5pJson(
    '/h5p/h5p_drag_drop',
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
      syear: session.syear,
      ...payload,
    },
    'Couldn’t create activity'
  );
  return {
    status: true,
    message: (raw.message as string) || 'Activity created successfully!',
    id: Number(raw.id ?? 0),
  };
}

export async function updateDragDrop(
  id: number | string,
  ctx: H5pContext,
  payload: DragDropSavePayload
): Promise<MutationResult> {
  const session = requireSession();
  const raw = await postH5pJson(
    methodOverride(`/h5p/h5p_drag_drop/${id}`, 'PUT'),
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
      ...payload,
    },
    'Couldn’t update activity'
  );
  return { status: true, message: (raw.message as string) || 'Activity updated successfully!' };
}

export async function deleteDragDrop(id: number | string, ctx: H5pContext): Promise<MutationResult> {
  const session = requireSession();
  const raw = await postH5pJson(
    methodOverride(`/h5p/h5p_drag_drop/${id}`, 'DELETE'),
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
    },
    'Couldn’t delete activity'
  );
  return { status: true, message: (raw.message as string) || 'Activity deleted successfully!' };
}

/**
 * Publish or return to draft.
 *
 * The server refuses to publish a task nothing can score (no draggable, no
 * zone, or no zone with a correct answer). That error is worth showing
 * verbatim -- it names the specific thing the author still has to do.
 */
export async function publishDragDrop(
  id: number | string,
  ctx: H5pContext,
  published: boolean
): Promise<MutationResult> {
  const session = requireSession();
  const raw = await postH5pJson(
    `/h5p/h5p_drag_drop/${id}/publish`,
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
      published,
    },
    published ? 'Couldn’t publish activity' : 'Couldn’t unpublish activity'
  );
  return { status: true, message: (raw.message as string) || 'Saved.' };
}

/** Upload one image and get its URL back. Multipart, because it is a file. */
export async function uploadDragDropImage(file: File, role: 'background' | 'element'): Promise<string> {
  const session = requireSession();
  const fd = buildFormData({
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    role,
  });
  fd.append('image', file);

  const res = await fetch(`${API_BASE_URL}/h5p/h5p_drag_drop/media`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t upload image');
  if (!res.ok || !isApiSuccess(raw) || !raw.url) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t upload image'));
  }
  return String(raw.url);
}

/**
 * Download this activity as a .h5p package.
 *
 * Fetched as a blob rather than navigated to, so the Authorization header goes
 * with the request -- a plain `window.open` on a token-protected endpoint gets
 * an HTML login page saved as a .h5p file, which looks like a corrupt export.
 */
export async function exportDragDropPackage(id: number | string, ctx: H5pContext): Promise<void> {
  const session = requireSession();
  const url = buildGetUrl(`/h5p/h5p_drag_drop/${id}/export`, {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  if (!res.ok) {
    const raw = await readApiJson(res, 'Couldn’t export package');
    throw new Error(getApiErrorMessage(raw, 'Couldn’t export package'));
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? `drag-and-drop-${id}.h5p`;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export interface DragDropImportResult extends MutationResult {
  id: number;
  warnings: string[];
}

/** Create a new draft from an uploaded .h5p package. */
export async function importDragDropPackage(ctx: H5pContext, file: File): Promise<DragDropImportResult> {
  const session = requireSession();
  const fd = buildFormData({
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    syear: session.syear,
  });
  fd.append('package', file);

  const res = await fetch(`${API_BASE_URL}/h5p/h5p_drag_drop/import`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t import package');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t import package'));
  }
  return {
    status: true,
    message: (raw.message as string) || 'Package imported as a draft.',
    id: Number(raw.id ?? 0),
    warnings: ((raw.warnings as string[]) ?? []).map(String),
  };
}

// ---------------------------------------------------------------------------
// Drag and drop scoring
// ---------------------------------------------------------------------------

/**
 * Scoring lives in lib/h5p/drag-drop-scoring.ts so it can be unit-tested
 * without a browser or a fetch stub -- this module cannot be imported outside
 * Next.js. Re-exported here so callers still have one import for the type.
 *
 * The row types above are structurally compatible with the ScorableTask the
 * scorer takes, so nothing converts between them.
 */
export {
  dragDropSolution,
  scoreDragDropAttempt,
  type DragDropAttemptResult,
  type DragDropPlacements,
} from '@/lib/h5p/drag-drop-scoring';

// ---------------------------------------------------------------------------
// Text-passage activities: Drag the Words, Fill in the Blanks, Mark the Words
// ---------------------------------------------------------------------------

/**
 * The three types share one API surface because they share one table and one
 * controller on the server -- see the `h5p_text_activity` migration for why.
 * Every function below takes the type as its first argument and resolves the
 * route from it, so there is one implementation of "save an activity" rather
 * than three that drift.
 */
export type { TextActivityType };

/** Type -> Laravel route prefix. The one place the mapping lives. */
const TEXT_ACTIVITY_ROUTES: Record<TextActivityType, string> = {
  drag_text: 'h5p_drag_text',
  fill_in_the_blanks: 'h5p_blanks',
  mark_the_words: 'h5p_mark_the_words',
};

/** Type -> the words shown to a user. Sentence case, per the design system. */
export const TEXT_ACTIVITY_LABELS: Record<TextActivityType, string> = {
  drag_text: 'Drag the words',
  fill_in_the_blanks: 'Fill in the blanks',
  mark_the_words: 'Mark the words',
};

/** Type -> what the activity asks a learner to do, for page descriptions. */
export const TEXT_ACTIVITY_DESCRIPTIONS: Record<TextActivityType, string> = {
  drag_text: 'Students drag words into the correct blanks within a sentence or paragraph',
  fill_in_the_blanks: 'Students type the correct answers into missing blanks',
  mark_the_words: 'Students identify and mark the correct words within a text passage',
};

/** Type -> the official H5P library it exports as. */
export const TEXT_ACTIVITY_LIBRARIES: Record<TextActivityType, string> = {
  drag_text: 'H5P.DragText',
  fill_in_the_blanks: 'H5P.Blanks',
  mark_the_words: 'H5P.MarkTheWords',
};

export function textActivityRoute(type: TextActivityType): string {
  return `/h5p/${TEXT_ACTIVITY_ROUTES[type]}`;
}

/** One answer slot, as the server derived it from the passage. */
export interface H5pTextActivityBlank {
  id: number;
  text_activity_id: number;
  blank_index: number;
  solution: string | null;
  alternatives: string[] | null;
  tip: string | null;
  is_distractor: boolean;
}

export interface H5pTextActivity {
  id: number;
  content_type: TextActivityType;
  standard_id: number | null;
  subject_id: number | null;
  chapter_id: number | null;

  title: string | null;
  description: string | null;
  task_description: string | null;
  /** The passage WITH its `*answer*` markup. The authored artefact. */
  passage: string | null;
  /** Drag the Words only: spare draggable words. */
  distractors: string | null;

  media_image: string | null;
  media_alt: string | null;

  enable_retry: boolean;
  enable_show_solution: boolean;
  enable_check: boolean;
  case_sensitive: boolean;
  accept_spelling_errors: boolean;
  instant_feedback: boolean;
  show_score_points: boolean;
  separate_lines: boolean;
  solution_requires_input: boolean;

  points_per_blank: number;
  pass_percentage: number;
  feedback_bands: Array<{ from: number; to: number; feedback?: string }> | null;

  status: 'draft' | 'published';
  published_at: string | null;
  library: string | null;

  blanks?: H5pTextActivityBlank[];

  /**
   * Computed server-side and sent with every row. Deliberately NOT recomputed
   * here: a list page, the player and the analytics pipeline have to agree on
   * what an activity is worth, and three independent counts is three chances
   * to disagree.
   */
  label?: string;
  machine_name?: string;
  blank_count?: number;
  distractor_count?: number;
  max_score?: number;

  created_at?: string | null;
}

/** What the editor sends. The answer key is derived server-side, never sent. */
export interface TextActivitySavePayload {
  title: string;
  description?: string;
  task_description?: string;
  passage: string;
  distractors?: string;
  media_image?: string | null;
  media_alt?: string | null;

  enable_retry: boolean;
  enable_show_solution: boolean;
  enable_check: boolean;
  case_sensitive: boolean;
  accept_spelling_errors: boolean;
  instant_feedback: boolean;
  show_score_points: boolean;
  separate_lines: boolean;
  solution_requires_input: boolean;

  points_per_blank: number;
  pass_percentage: number;
  feedback_bands: Array<{ from: number; to: number; feedback: string }>;
}

export async function fetchTextActivities(
  type: TextActivityType,
  ctx: H5pContext
): Promise<H5pTextActivity[]> {
  const session = requireSession();
  const url = buildGetUrl(textActivityRoute(type), {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_profile_name: session.user_profile_name,
  });
  const fallback = `Couldn’t load ${TEXT_ACTIVITY_LABELS[type].toLowerCase()} activities`;
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, fallback);
  if (!res.ok) throw new Error(getApiErrorMessage(raw, fallback));
  return (raw.activityLists as H5pTextActivity[]) ?? [];
}

export async function fetchTextActivity(
  type: TextActivityType,
  id: number | string,
  ctx: H5pContext
): Promise<H5pTextActivity> {
  const session = requireSession();
  const url = buildGetUrl(`${textActivityRoute(type)}/${id}`, {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_profile_name: session.user_profile_name,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  const raw = await readApiJson(res, 'Couldn’t load activity');
  if (!res.ok || !raw.activity) {
    throw new Error(getApiErrorMessage(raw, 'Activity not found'));
  }
  return raw.activity as H5pTextActivity;
}

export async function createTextActivity(
  type: TextActivityType,
  ctx: H5pContext,
  payload: TextActivitySavePayload
): Promise<MutationResult & { id: number }> {
  const session = requireSession();
  const raw = await postH5pJson(
    textActivityRoute(type),
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
      syear: session.syear,
      ...payload,
    },
    'Couldn’t create activity'
  );
  return {
    status: true,
    message: (raw.message as string) || 'Activity created successfully!',
    id: Number(raw.id ?? 0),
  };
}

export async function updateTextActivity(
  type: TextActivityType,
  id: number | string,
  ctx: H5pContext,
  payload: TextActivitySavePayload
): Promise<MutationResult> {
  const session = requireSession();
  const raw = await postH5pJson(
    methodOverride(`${textActivityRoute(type)}/${id}`, 'PUT'),
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
      ...payload,
    },
    'Couldn’t update activity'
  );
  return { status: true, message: (raw.message as string) || 'Activity updated successfully!' };
}

export async function deleteTextActivity(
  type: TextActivityType,
  id: number | string,
  ctx: H5pContext
): Promise<MutationResult> {
  const session = requireSession();
  const raw = await postH5pJson(
    methodOverride(`${textActivityRoute(type)}/${id}`, 'DELETE'),
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
    },
    'Couldn’t delete activity'
  );
  return { status: true, message: (raw.message as string) || 'Activity deleted successfully!' };
}

/**
 * Publish or return to draft.
 *
 * The server refuses to publish an activity nothing can score (an empty
 * passage, or one that marks no answers). That error is worth showing verbatim
 * -- it names the specific thing the author still has to do.
 */
export async function publishTextActivity(
  type: TextActivityType,
  id: number | string,
  ctx: H5pContext,
  published: boolean
): Promise<MutationResult> {
  const session = requireSession();
  const raw = await postH5pJson(
    `${textActivityRoute(type)}/${id}/publish`,
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
      published,
    },
    published ? 'Couldn’t publish activity' : 'Couldn’t unpublish activity'
  );
  return { status: true, message: (raw.message as string) || 'Saved.' };
}

/** Copy an activity into a new draft in the same chapter. */
export async function duplicateTextActivity(
  type: TextActivityType,
  id: number | string,
  ctx: H5pContext
): Promise<MutationResult & { id: number }> {
  const session = requireSession();
  const raw = await postH5pJson(
    `${textActivityRoute(type)}/${id}/duplicate`,
    {
      ...contextParams(ctx),
      sub_institute_id: session.sub_institute_id,
      user_id: session.user_id,
    },
    'Couldn’t duplicate activity'
  );
  return {
    status: true,
    message: (raw.message as string) || 'Copied to a new draft.',
    id: Number(raw.id ?? 0),
  };
}

/** Upload the optional illustration and get its URL back. */
export async function uploadTextActivityImage(type: TextActivityType, file: File): Promise<string> {
  const session = requireSession();
  const fd = buildFormData({
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
  });
  fd.append('image', file);

  const res = await fetch(`${API_BASE_URL}${textActivityRoute(type)}/media`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t upload image');
  if (!res.ok || !isApiSuccess(raw) || !raw.url) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t upload image'));
  }
  return String(raw.url);
}

export interface TextActivityExportResult {
  /**
   * Answer detail the target library could not express, or media that could
   * not be bundled. Surfaced rather than swallowed: an export that quietly
   * drops an alternative produces a package that marks answers wrong.
   */
  warningCount: number;
}

/**
 * Download this activity as a .h5p package.
 *
 * Fetched as a blob rather than navigated to, so the Authorization header goes
 * with the request -- a plain `window.open` on a token-protected endpoint gets
 * an HTML login page saved as a .h5p file, which looks like a corrupt export.
 */
export async function exportTextActivityPackage(
  type: TextActivityType,
  id: number | string,
  ctx: H5pContext
): Promise<TextActivityExportResult> {
  const session = requireSession();
  const url = buildGetUrl(`${textActivityRoute(type)}/${id}/export`, {
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
  });
  const res = await fetch(url, { headers: authHeaders(), cache: 'no-store' });
  if (!res.ok) {
    const raw = await readApiJson(res, 'Couldn’t export package');
    throw new Error(getApiErrorMessage(raw, 'Couldn’t export package'));
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? `${TEXT_ACTIVITY_ROUTES[type]}-${id}.h5p`;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);

  return { warningCount: Number(res.headers.get('X-H5P-Export-Warnings') ?? 0) };
}

export interface TextActivityImportResult extends MutationResult {
  id: number;
  warnings: string[];
}

/** Create a new draft from an uploaded .h5p package. */
export async function importTextActivityPackage(
  type: TextActivityType,
  ctx: H5pContext,
  file: File
): Promise<TextActivityImportResult> {
  const session = requireSession();
  const fd = buildFormData({
    ...contextParams(ctx),
    sub_institute_id: session.sub_institute_id,
    user_id: session.user_id,
    syear: session.syear,
  });
  fd.append('package', file);

  const res = await fetch(`${API_BASE_URL}${textActivityRoute(type)}/import`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd,
  });
  const raw = await readApiJson(res, 'Couldn’t import package');
  if (!res.ok || !isApiSuccess(raw)) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t import package'));
  }
  return {
    status: true,
    message: (raw.message as string) || 'Package imported as a draft.',
    id: Number(raw.id ?? 0),
    warnings: ((raw.warnings as string[]) ?? []).map(String),
  };
}

// ---------------------------------------------------------------------------
// Text-passage markup and scoring
// ---------------------------------------------------------------------------

/**
 * Both live in lib/h5p/ so they can be unit-tested without a browser or a
 * fetch stub -- this module cannot be imported outside Next.js. Re-exported
 * here so a page has one import for the types it renders.
 *
 * The row types above are structurally compatible with what the scorer takes,
 * so nothing converts between them.
 */
export {
  answerKey,
  markableTokens,
  parseDistractors,
  parsePassage,
  passageProblems,
  plainText,
  segmentPassage,
  wordBank,
} from '@/lib/h5p/text-activity-markup';
export type { MarkableToken, ParsedSlot, PassageSegment } from '@/lib/h5p/text-activity-markup';

export { feedbackFor, matchesAnswer, scoreAttempt, scoreBlanks, scoreMarkedWords } from '@/lib/h5p/text-activity-scoring';
export type { TextAttemptResult } from '@/lib/h5p/text-activity-scoring';
