// ---------------------------------------------------------------------------
// Data access for LMS > Exam > Exam Evaluation.
//
// Everything here talks to /api/exam-evaluation on the ERP. The exam list is
// deliberately borrowed from the Question paper templates module rather than
// duplicated — a paper you can print is a paper you can scan, and two lists
// that could disagree about which exams exist would be a bug waiting to
// happen.
//
// The scans themselves are never fetched as JSON: they are a child's answer
// sheet, so they come back through an authenticated endpoint as a blob and are
// shown from an object URL that the caller revokes.
// ---------------------------------------------------------------------------

import {
  appendCommonParams,
  buildSessionContext,
  createAuthHeaders,
  normalizeApiStatus,
  type ApiEnvelope,
  type SessionContext,
} from '@/lib/erp-client';
import type { AnswerKeySummary, BatchDetail, EvaluationBatch, MarkEdit, SheetDetail } from './types';

export { fetchExamPapers, type ExamPaperOption } from '../_question-paper-templates/api';

function requireSession(): SessionContext {
  const session = buildSessionContext();

  if (!session.subInstituteId) {
    throw new Error('Your session is missing the school id. Please sign in again.');
  }

  return session;
}

async function readJson(response: Response): Promise<ApiEnvelope & { data?: unknown }> {
  const text = await response.text();

  try {
    return text ? (JSON.parse(text) as ApiEnvelope) : {};
  } catch {
    throw new Error(
      response.ok
        ? 'The evaluation service returned a response we couldn’t read.'
        : `Request failed with status ${response.status}`
    );
  }
}

function unwrap<T>(payload: (ApiEnvelope & { data?: T }) | null, fallbackMessage: string): T {
  const status = normalizeApiStatus(payload);

  if (status !== '1' && status !== '200') {
    throw new Error(payload?.message || fallbackMessage);
  }

  if (payload?.data == null) {
    throw new Error(payload?.message || fallbackMessage);
  }

  return payload.data;
}

function url(session: SessionContext, path: string, extra?: Record<string, string>): string {
  const params = new URLSearchParams();
  appendCommonParams(params, session);

  if (session.userId) {
    params.set('user_id', session.userId);
  }

  Object.entries(extra ?? {}).forEach(([key, value]) => params.set(key, value));

  return `${session.baseUrl}/api/exam-evaluation/${path}?${params.toString()}`;
}

/** Common body fields every write needs, so the ERP can scope and attribute it. */
function baseBody(session: SessionContext): Record<string, unknown> {
  return {
    sub_institute_id: session.subInstituteId,
    syear: session.syear,
    user_id: session.userId,
  };
}

async function get<T>(path: string, fallback: string, extra?: Record<string, string>): Promise<T> {
  const session = requireSession();
  const response = await fetch(url(session, path, extra), {
    method: 'GET',
    cache: 'no-store',
    headers: createAuthHeaders(session),
  });

  return unwrap<T>((await readJson(response)) as never, fallback);
}

async function post<T>(path: string, body: Record<string, unknown>, fallback: string): Promise<T> {
  const session = requireSession();
  const response = await fetch(url(session, path), {
    method: 'POST',
    cache: 'no-store',
    headers: createAuthHeaders(session, 'application/json'),
    body: JSON.stringify({ ...baseBody(session), ...body }),
  });

  return unwrap<T>((await readJson(response)) as never, fallback);
}

// -- Worker ------------------------------------------------------------------

export type ExamEvaluationWorkerStatus = {
  state: 'active' | 'busy' | 'starting' | 'not_detected' | 'inline';
  running: boolean;
  waiting: number;
  reserved: number;
  queue: string;
  connection: string;
  last_beat_at: number | null;
  can_start: boolean;
  started?: boolean;
  already_running?: boolean;
  error?: string;
};

export async function fetchEvaluationWorkerStatus(): Promise<ExamEvaluationWorkerStatus> {
  return get<ExamEvaluationWorkerStatus>('worker/status', 'Couldn’t check evaluation worker status.');
}

export async function startEvaluationWorker(): Promise<ExamEvaluationWorkerStatus> {
  return post<ExamEvaluationWorkerStatus>('worker/start', {}, 'Couldn’t start the evaluation worker.');
}

// -- Reads -------------------------------------------------------------------

export async function fetchBatches(): Promise<EvaluationBatch[]> {
  const data = await get<{ batches: EvaluationBatch[] }>('batches', 'Couldn’t load evaluations.');

  return data.batches ?? [];
}

export async function fetchBatch(batchId: number): Promise<BatchDetail> {
  return get<BatchDetail>(`batches/${batchId}`, 'Couldn’t load this evaluation.');
}

export async function fetchSheet(sheetId: number): Promise<SheetDetail> {
  return get<SheetDetail>(`sheets/${sheetId}`, 'Couldn’t load this answer sheet.');
}

export async function fetchAnswerKey(paperId: number): Promise<AnswerKeySummary> {
  return get<AnswerKeySummary>(`answer-key/${paperId}`, 'Couldn’t read this paper as a marking key.');
}

// -- Writes ------------------------------------------------------------------

export async function createBatch(paperId: number, name: string): Promise<BatchDetail> {
  return post<BatchDetail>('batches', { question_paper_id: paperId, name }, 'Couldn’t start this evaluation.');
}

export async function deleteBatch(batchId: number): Promise<void> {
  const session = requireSession();
  const response = await fetch(url(session, `batches/${batchId}`), {
    method: 'DELETE',
    cache: 'no-store',
    headers: createAuthHeaders(session),
  });

  const payload = await readJson(response);
  const status = normalizeApiStatus(payload);

  if (status !== '1' && status !== '200') {
    throw new Error(payload?.message || 'Couldn’t remove this evaluation.');
  }
}

/**
 * Uploads a set of scans in one request.
 *
 * multipart, not JSON, and therefore NOT through post() — the body carries
 * files and the browser has to set its own Content-Type boundary, so the JSON
 * header createAuthHeaders() would otherwise add is left off deliberately.
 */
export async function uploadSheets(batchId: number, files: File[]): Promise<BatchDetail> {
  const session = requireSession();
  const form = new FormData();

  form.append('sub_institute_id', session.subInstituteId);
  form.append('syear', session.syear);
  form.append('user_id', session.userId);
  files.forEach((file) => form.append('sheets[]', file, file.name));

  const response = await fetch(url(session, `batches/${batchId}/sheets`), {
    method: 'POST',
    cache: 'no-store',
    headers: createAuthHeaders(session),
    body: form,
  });

  return unwrap<BatchDetail>((await readJson(response)) as never, 'Couldn’t upload these answer sheets.');
}

/**
 * One teacher pass over a sheet: who it belongs to, what the marks and notes
 * are, and whether it is signed off.
 *
 * The server refuses a mark outside 0..max (it does not clamp), refuses to
 * approve while a flagged question has no teacher mark, and on approval copies
 * the AI's mark into any other question the teacher left alone, so an approved
 * sheet no longer moves. Its message comes back as the thrown Error's message.
 */
export async function reviewSheet(
  sheetId: number,
  input: {
    studentId?: number | null;
    /** "This is the right student": confirms the one already on the sheet. */
    confirmIdentity?: boolean;
    /** Why a sheet already confirmed or marked is being moved to another student. */
    reason?: string;
    marks?: MarkEdit[];
    approve?: boolean;
    unapprove?: boolean;
  }
): Promise<SheetDetail> {
  const body: Record<string, unknown> = {};

  if (input.studentId !== undefined) {
    body.student_id = input.studentId ?? 0;
  }

  if (input.confirmIdentity) {
    body.confirm_identity = true;
  }

  if (input.reason !== undefined && input.reason.trim() !== '') {
    body.reason = input.reason.trim();
  }

  if (input.marks) {
    body.marks = input.marks.map((mark) => ({
      question_no: mark.question_no,
      teacher_marks: mark.teacher_marks,
      // Only when given: leaving it out means "do not touch the saved note".
      ...(mark.teacher_feedback !== undefined ? { teacher_feedback: mark.teacher_feedback } : {}),
    }));
  }

  if (input.approve) {
    body.approve = true;
  }

  if (input.unapprove) {
    body.unapprove = true;
  }

  return post<SheetDetail>(`sheets/${sheetId}/review`, body, 'Couldn’t save this review.');
}

/**
 * Confirms the suggested student on several sheets at once.
 *
 * The server only honours clean GR / roll-number matches with nothing flagged;
 * any other sheet named here is skipped and reported back in `skipped`, not
 * confirmed. Confirming is what starts marking.
 */
export async function confirmIdentities(batchId: number, sheetIds: number[]): Promise<BatchDetail> {
  return post<BatchDetail>(
    `batches/${batchId}/confirm-identities`,
    { sheet_ids: sheetIds },
    'Couldn’t confirm these students.'
  );
}

export async function reprocessSheet(sheetId: number): Promise<SheetDetail> {
  return post<SheetDetail>(`sheets/${sheetId}/reprocess`, {}, 'Couldn’t re-run this sheet.');
}

export async function deleteSheet(sheetId: number): Promise<void> {
  const session = requireSession();
  const response = await fetch(url(session, `sheets/${sheetId}`), {
    method: 'DELETE',
    cache: 'no-store',
    headers: createAuthHeaders(session),
  });

  const payload = await readJson(response);
  const status = normalizeApiStatus(payload);

  if (status !== '1' && status !== '200') {
    throw new Error(payload?.message || 'Couldn’t remove this answer sheet.');
  }
}

export async function publishBatch(batchId: number): Promise<{ published: number; skipped: number; message: string }> {
  const session = requireSession();
  const response = await fetch(url(session, `batches/${batchId}/publish`), {
    method: 'POST',
    cache: 'no-store',
    headers: createAuthHeaders(session, 'application/json'),
    body: JSON.stringify(baseBody(session)),
  });

  const payload = await readJson(response);
  const data = unwrap<{ published: number; skipped: number }>(payload as never, 'Couldn’t publish this evaluation.');

  return { ...data, message: payload?.message || '' };
}

/**
 * The marked-up PDF as it WOULD look with the marks typed so far, as an object URL.
 *
 * Nothing is saved: the server draws the stored answers with these teacher marks laid over
 * them and sends the PDF back. A mark outside 0..max is refused with the server's message.
 * The caller owns the URL and must revokeObjectURL() it when it is replaced.
 */
export async function fetchSheetPreviewUrl(
  sheetId: number,
  marks: Array<{ question_no: number; teacher_marks: number | null }>,
  signal?: AbortSignal,
  labels?: Record<number, string>
): Promise<string> {
  const session = requireSession();
  const body: Record<string, unknown> = { ...baseBody(session), marks };
  if (labels && Object.keys(labels).length > 0) {
    body.labels = labels;
  }

  const response = await fetch(url(session, `sheets/${sheetId}/preview`), {
    method: 'POST',
    cache: 'no-store',
    signal,
    headers: createAuthHeaders(session, 'application/json'),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = await readJson(response).catch(() => null);
    throw new Error(payload?.message || 'The marked-up preview couldn’t be drawn.');
  }

  return URL.createObjectURL(await response.blob());
}

/**
 * The scan, or the marked-up copy of it, as an object URL.
 *
 * Fetched rather than linked because the endpoint needs the session headers —
 * an <img src> or <iframe src> would arrive unauthenticated. The caller owns
 * the returned URL and must revokeObjectURL() it when the viewer closes.
 */
export async function fetchSheetFileUrl(sheetId: number, annotated: boolean): Promise<string> {
  const session = requireSession();
  const response = await fetch(
    url(session, `sheets/${sheetId}/file`, annotated ? { annotated: '1' } : undefined),
    { method: 'GET', cache: 'no-store', headers: createAuthHeaders(session) }
  );

  if (!response.ok) {
    const payload = await readJson(response).catch(() => null);
    throw new Error(payload?.message || 'That file couldn’t be opened.');
  }

  return URL.createObjectURL(await response.blob());
}

export interface ReportCardExam {
  id: number;
  title: string;
  points: number;
}

export interface ReportCardSummary {
  added: number;
  updated: number;
  unchanged: number;
  kept: { student_id: number; name: string; current: number | string; scanned: number }[];
  dry_run: boolean;
}

async function reportCardRequest<T>(batchId: number, body?: Record<string, unknown>): Promise<T> {
  const session = requireSession();
  const response = await fetch(url(session, `batches/${batchId}/report-card`), {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    headers: createAuthHeaders(session, body ? 'application/json' : undefined),
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = (await response.json().catch(() => null)) as { success?: boolean; message?: string; data?: T } | null;
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(payload?.message || 'Couldn’t reach the report card. Try again.');
  }
  return payload.data;
}

export function fetchReportCardExams(batchId: number): Promise<{ exams: ReportCardExam[]; selected: number | null }> {
  return reportCardRequest(batchId);
}

/** With `dryRun` nothing is written. A typed mark is only replaced for students named in `overwrite`. */
export function sendToReportCard(
  batchId: number,
  resultExamId: number,
  options: { dryRun: boolean; overwrite?: number[] }
): Promise<ReportCardSummary> {
  return reportCardRequest(batchId, {
    result_exam_id: resultExamId,
    dry_run: options.dryRun,
    overwrite: options.overwrite ?? [],
  });
}
