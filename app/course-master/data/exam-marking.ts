import { API_BASE_URL } from '@/app/components/utils/api_url';
import { buildSessionContext } from '@/lib/erp-client';

/** Teacher marking of written online-exam answers (next_lms_erp `lms/exam-marking/*`). */

export interface MarkingItem {
  id: number;
  answer: string;
  marks_awarded: number | null;
  feedback: string | null;
  question_paper_id: number;
  paper_name: string | null;
  question: string | null;
  model_answer: string | null;
  max_marks: number;
  first_name: string | null;
  last_name: string | null;
  enrollment_no: string | null;
}

export interface MarkingQueue {
  items: MarkingItem[];
  total: number;
  page: number;
  per_page: number;
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const { token } = buildSessionContext();
  if (!token) throw new Error('Your session has expired. Please sign in again.');

  const res = await fetch(`${API_BASE_URL}/api/lms/exam-marking${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  // A failing server may answer with an HTML error page; never let that reach the screen.
  const raw = (await res.json().catch(() => null)) as { success?: boolean; message?: string; data?: T } | null;
  if (!res.ok || !raw?.success || !raw.data) {
    throw new Error(raw?.message || 'Something went wrong. Try again.');
  }
  return raw.data;
}

export function fetchMarkingQueue(page: number, marked: boolean): Promise<MarkingQueue> {
  return request<MarkingQueue>(`/queue?page=${page}&marked=${marked ? 1 : 0}`);
}

export function saveMarks(answerId: number, marks: number, feedback: string): Promise<{ id: number }> {
  return request<{ id: number }>(`/answers/${answerId}`, { marks, feedback: feedback || null });
}
