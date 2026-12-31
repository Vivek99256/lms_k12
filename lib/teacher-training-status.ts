export type TeacherTrainingState = { state: string; error?: string };

export type TeacherTrainingOutcome = { ok: boolean; pending?: boolean; message: string };

/**
 * Follows a queued teacher training run until the server says it was stored or failed. A status request that
 * itself fails is retried; only the deadline ends the wait, and an unfinished run is reported as pending.
 */
export async function waitForTeacherTraining(
  readState: () => Promise<TeacherTrainingState | null>,
  { intervalMs = 5000, timeoutMs, sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) }: {
    intervalMs?: number;
    timeoutMs: number;
    sleep?: (ms: number) => Promise<void>;
  }
): Promise<TeacherTrainingOutcome> {
  for (let waited = 0; waited < timeoutMs; waited += intervalMs) {
    await sleep(intervalMs);
    const current = await readState().catch(() => null);
    if (current?.state === 'stored') {
      return { ok: true, message: 'Teacher training deck stored in Teacher Workspace.' };
    }
    if (current?.state === 'failed') {
      return { ok: false, message: current.error || 'The teacher training deck was not stored.' };
    }
  }
  return {
    ok: true,
    pending: true,
    message: 'The teacher training deck is still being written. It will appear in Teacher Workspace when it is done.',
  };
}
