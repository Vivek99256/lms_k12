'use client';

/**
 * A task that stopped to wait for a person, with the buttons to decide it.
 *
 * The orchestrator keeps no approvals of its own: a task becomes `awaiting_approval` when an agent raises an approval
 * the Autonomous Development pilot owns, and the message it leaves carries that approval's id (`[kind-<16 hex>]`). The
 * run's saved input carries the pilot workspace. So the decision goes to the pilot's existing endpoint and the run is
 * then resumed through the existing resume endpoint; nothing here decides anything by itself, and the server still
 * refuses anyone who is not an administrator of the run's institute.
 */

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, PlayCircle, XCircle } from 'lucide-react';

import { decideDevPilotApproval, resumeOrchestrationRun } from '@/lib/intelligence/client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import { errorMessage } from './useOrchestration';

const APPROVAL_ID = /\[([a-z_]+-[a-f0-9]{16})\]/;

export function approvalIdOf(message?: string | null): string | null {
  return message?.match(APPROVAL_ID)?.[1] ?? null;
}

export function ApprovalCallout({
  runReference,
  workspace,
  taskName,
  message,
  onResumed,
}: {
  runReference: string;
  workspace: string | null;
  taskName: string;
  message?: string | null;
  onResumed: (run: Record<string, unknown>) => void;
}) {
  const approvalId = approvalIdOf(message);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | 'resume' | null>(null);
  const [decided, setDecided] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState('');

  async function decide(decision: 'approve' | 'reject') {
    if (!workspace || !approvalId) return;
    setBusy(decision);
    setError('');
    try {
      await decideDevPilotApproval(readModuleWorkspaceSession(), workspace, approvalId, decision, note.trim() || undefined);
      setDecided(decision);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  async function resume() {
    setBusy('resume');
    setError('');
    try {
      const result = await resumeOrchestrationRun(readModuleWorkspaceSession(), runReference);
      onResumed(result.run);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div role="group" aria-label={`${taskName} is waiting for a person`} className="rounded border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      <p className="font-medium text-foreground">{taskName} is waiting for a person</p>
      {message && <p className="mt-1 text-xs text-muted-foreground">{message}</p>}

      {!workspace || !approvalId ? (
        <p className="mt-2 text-xs text-muted-foreground">
          This run does not say which approval it is waiting on, so it cannot be decided from here. Decide it where it was raised
          {' '}(<Link href="/ai/dev-pilot" className="underline">Autonomous Development</Link>), then resume the run.
        </p>
      ) : decided ? (
        <p className="mt-2 text-xs text-foreground">
          {decided === 'approve' ? 'Approved.' : 'Rejected.'} The run does not continue by itself: resume it to run the task again.
        </p>
      ) : (
        <div className="mt-2 space-y-2">
          <label className="block text-xs text-muted-foreground" htmlFor={`note-${approvalId}`}>
            Note (optional, kept with the decision)
          </label>
          <input
            id={`note-${approvalId}`}
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void decide('approve')}
              className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50"
            >
              {busy === 'approve' ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} Approve
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void decide('reject')}
              className="inline-flex items-center gap-1 rounded border border-destructive/50 px-3 py-1 text-xs text-destructive disabled:opacity-50"
            >
              {busy === 'reject' ? <Loader2 className="size-3.5 animate-spin" /> : <XCircle className="size-3.5" />} Reject
            </button>
          </div>
        </div>
      )}

      {(decided || !workspace || !approvalId) && (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void resume()}
          className="mt-2 inline-flex items-center gap-1 rounded border border-border px-3 py-1 text-xs disabled:opacity-50"
        >
          {busy === 'resume' ? <Loader2 className="size-3.5 animate-spin" /> : <PlayCircle className="size-3.5" />} Resume run
        </button>
      )}

      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}
