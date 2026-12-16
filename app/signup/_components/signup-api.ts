import type { SignupStep } from '@/lib/signup/schemas';

export interface SignupResult<T = Record<string, unknown>> {
  success: boolean;
  message: string;
  data: T;
}

/** Calls the `/api/signup/[step]` proxy. Never throws: a network failure comes back as `success: false`. */
export async function postSignup<T = Record<string, unknown>>(step: SignupStep, body: unknown): Promise<SignupResult<T>> {
  try {
    const res = await fetch(`/api/signup/${step}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as Partial<SignupResult<T>> | null;
    if (res.ok && json?.success === true) {
      return { success: true, message: json.message || '', data: (json.data ?? {}) as T };
    }
    return {
      success: false,
      message: json?.message || 'Something went wrong. Try again.',
      data: {} as T,
    };
  } catch {
    return { success: false, message: 'We could not reach the server. Check your connection and try again.', data: {} as T };
  }
}
