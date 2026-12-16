'use client';

import { useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Loader2, PauseCircle, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';

import { approveFeesDelivery } from '@/lib/fees/fees-agent-client';
import { answerOrchestrationRun, approveGeneratedDraft, resumeOrchestrationRun } from '@/lib/intelligence/client';
import { CARD_STATE_LABEL, needsAttention, workflowCards, type StageStatus, type WorkflowCard } from '@/lib/intelligence/workflow-board';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { SectionCard } from '../../_components/console-ui';
import { Notice } from '../../orchestration/_components/ui';
import { errorMessage, type RunSummary } from '../../orchestration/_components/useOrchestration';

const STAGE_ICON: Record<StageStatus, { Icon: typeof CheckCircle2; cls: string; label: string }> = {
  completed: { Icon: CheckCircle2, cls: 'text-emerald-600', label: 'Done' },
  running: { Icon: Loader2, cls: 'text-primary animate-spin', label: 'Running' },
  failed: { Icon: XCircle, cls: 'text-destructive', label: 'Stopped' },
  awaiting_input: { Icon: PauseCircle, cls: 'text-amber-600', label: 'Needs your answer' },
  awaiting_approval: { Icon: ShieldAlert, cls: 'text-amber-600', label: 'Needs your approval' },
  waiting: { Icon: CircleDashed, cls: 'text-muted-foreground', label: 'Waiting' },
};

const STATE_CLASS: Record<WorkflowCard['state'], string> = {
  running: 'border-primary/40 bg-primary/10 text-primary',
  completed: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700',
  awaiting_input: 'border-amber-500/40 bg-amber-500/10 text-amber-800',
  awaiting_approval: 'border-amber-500/40 bg-amber-500/10 text-amber-800',
  failed: 'border-destructive/40 bg-destructive/10 text-destructive',
  waiting: 'border-border bg-muted text-muted-foreground',
};

function Stages({ card }: { card: WorkflowCard }) {
  if (card.stages.length === 0) return null;
  return (
    <ol className="mt-2 flex flex-wrap items-stretch gap-1.5" aria-label="Stages">
      {card.stages.map((s, i) => {
        const I = STAGE_ICON[s.status];
        return (
          <li key={s.step} className="flex items-center gap-1.5">
            {i > 0 && <ArrowRight className="size-3 text-muted-foreground" aria-hidden />}
            <span className="rounded border border-border bg-background px-2 py-1 text-xs" title={s.error ?? s.summary}>
              <span className="flex items-center gap-1 font-medium"><I.Icon className={`size-3.5 ${I.cls}`} aria-hidden /> {s.step}. {s.name}</span>
              <span className="block text-[11px] text-muted-foreground">
                {I.label}{s.durationMs != null && s.status === 'completed' ? ` · ${(s.durationMs / 1000).toFixed(1)} s` : ''}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Card({ card, onChanged }: { card: WorkflowCard; onChanged: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState<'answer' | 'resume' | 'approve' | null>(null);
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState(false);

  async function run(kind: 'answer' | 'resume' | 'approve', fn: () => Promise<unknown>, done: string) {
    setBusy(kind);
    setMessage('');
    try {
      await fn();
      setMessage(done);
      onChanged();
    } catch (cause) {
      setMessage(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  const context = readModuleWorkspaceSession();
  const a = card.approval;
  const canApprove = !!a && a.approveVia === 'fees_delivery' && !!a.pipelineRunId && !!a.payloadFingerprint;
  const canApproveDraft = !!a && a.approveVia === 'module_automation' && !!a.payloadFingerprint && !!card.module;

  return (
    <li className="rounded-lg border border-border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{card.title}</span>
        {card.module && <span className="rounded border border-border px-1.5 py-0.5 text-xs text-muted-foreground">{card.module}</span>}
        <span className={`rounded border px-1.5 py-0.5 text-xs font-medium ${STATE_CLASS[card.state]}`}>{CARD_STATE_LABEL[card.state]}</span>
        <span className="text-xs text-muted-foreground">Run {card.runReference}</span>
      </div>

      {card.total > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {card.completed} of {card.total} stages done
          {card.nextAgent && card.state !== 'completed' ? <> · next: <b className="text-foreground">{card.nextAgent}</b></> : null}
          {card.resumes > 0 ? ` · resumed ${card.resumes}×` : ''}
        </p>
      )}
      <Stages card={card} />
      {card.notes.map((n) => (
        <p key={n} className="mt-1 text-xs text-muted-foreground">{n}</p>
      ))}
      {card.summary && card.state !== 'failed' && <p className="mt-2 text-xs"><b>Result:</b> {card.summary}</p>}

      {card.diagnosis && card.state === 'failed' && (
        <div className="mt-2 rounded border border-destructive/30 bg-destructive/5 p-2 text-xs">
          <p className="flex items-center gap-1 font-semibold text-destructive"><AlertTriangle className="size-3.5" /> {card.diagnosis.label}</p>
          <p className="mt-1 text-muted-foreground"><b className="text-foreground">Reason reported:</b> {card.diagnosis.reason}</p>
          <p className="mt-1 text-muted-foreground"><b className="text-foreground">Recovery:</b> {card.diagnosis.action}</p>
        </div>
      )}

      {card.input && card.state === 'awaiting_input' && (
        <form
          className="mt-2 space-y-2 rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            void run('answer', () => answerOrchestrationRun(context, card.runReference, { task_id: card.taskId, field: card.input!.field, value: value.trim() }), 'Answer saved. The run continued from its last checkpoint.');
          }}
        >
          <p><b>{card.input.agent} is waiting:</b> {card.input.question}</p>
          <p className="text-muted-foreground">Only this workflow is paused. Finished stages are kept; after your answer it continues from stage {card.input.stage}.</p>
          <div className="flex gap-2">
            <input aria-label={card.input.question} value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 2025" className="h-8 w-40 rounded border border-border bg-background px-2" />
            <button type="submit" disabled={busy !== null || value.trim() === ''} className="h-8 rounded bg-primary px-3 text-primary-foreground disabled:opacity-50">
              {busy === 'answer' ? 'Saving…' : 'Send answer and continue'}
            </button>
          </div>
        </form>
      )}

      {a && card.state === 'awaiting_approval' && (
        <div className="mt-2 space-y-2 rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
          <p><b>Needs approval:</b> {a.needsApprovalFor}</p>
          <p className="text-muted-foreground"><b className="text-foreground">Why:</b> {a.why}</p>
          <p className="text-muted-foreground"><b className="text-foreground">After you approve:</b> {a.afterApproval}</p>
          {a.preview && (
            <div className="rounded border border-border bg-background p-2">
              <p className="font-semibold text-foreground">{a.preview.title}</p>
              <p className="mt-1 whitespace-pre-line text-muted-foreground">{a.preview.summary}</p>
            </div>
          )}
          {canApproveDraft ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void run('approve', () => approveGeneratedDraft(context, { module: card.module!, fingerprint: a.payloadFingerprint!, run_reference: card.runReference }), 'Approved. The draft was stored once and the run finished from its checkpoint.')}
              className="h-8 rounded bg-primary px-3 text-primary-foreground disabled:opacity-50"
            >
              {busy === 'approve' ? 'Approving…' : 'Approve this draft'}
            </button>
          ) : canApprove ? (
            <>
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5" />
                <span>I understand this sends real messages to families and that the exact batch previewed above is what will be sent.</span>
              </label>
              <button
                type="button"
                disabled={!confirm || busy !== null}
                onClick={() => void run('approve', async () => {
                  await approveFeesDelivery(context, a.pipelineRunId!, a.payloadFingerprint!);
                  await resumeOrchestrationRun(context, card.runReference);
                }, 'Approved. The delivery agent recorded the result and the run continued.')}
                className="h-8 rounded bg-destructive px-3 text-destructive-foreground disabled:opacity-50"
              >
                {busy === 'approve' ? 'Approving…' : 'Approve and send'}
              </button>
            </>
          ) : (
            <p className="text-muted-foreground">Approve it in the module that owns it, then press “Continue run”.</p>
          )}
        </div>
      )}

      {card.canResume && card.state !== 'awaiting_input' && (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void run('resume', () => resumeOrchestrationRun(context, card.runReference), 'Resumed from the last checkpoint.')}
          className="mt-2 inline-flex h-8 items-center gap-1 rounded border border-border px-3 text-xs disabled:opacity-50"
        >
          <RotateCcw className="size-3.5" /> {busy === 'resume' ? 'Resuming…' : 'Continue run from last checkpoint'}
        </button>
      )}
      {message && <p className="mt-2 text-xs text-muted-foreground" role="status">{message}</p>}
    </li>
  );
}

/**
 * Every orchestrated workflow that has stages, needs a person, or failed, read from the persisted runs. Shows stage by
 * stage progress, the next agent, the named cause of any failure, the question a paused task asked and the approval it
 * needs. Empty when nothing has been run through the orchestrator: it never shows an example.
 */
export function WorkflowBoard({ runs, loading, onChanged }: { runs: RunSummary[]; loading: boolean; onChanged: () => void }) {
  const cards = workflowCards(runs);
  const attention = needsAttention(cards);

  return (
    <SectionCard
      title="Workflows in progress, and what needs you"
      description="Real runs from the orchestrator: each stage, who is next, why something stopped, and what it is waiting for."
    >
      {attention.length > 0 && (
        <Notice>{attention.length} workflow(s) need a person: {attention.map((c) => `${c.title} (${CARD_STATE_LABEL[c.state].toLowerCase()})`).join(', ')}.</Notice>
      )}
      {cards.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {loading ? 'Reading runs…' : 'No orchestrated workflow has stage data yet. When a module pipeline is run through the orchestrator (Queue tab), its stages appear here as they happen.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {cards.map((c) => (
            <Card key={c.key} card={c} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
