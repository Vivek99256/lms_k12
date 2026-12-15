'use client';

/**
 * AI Stack → Automations → Fees: the continuous five-agent reminder lifecycle (the one Fees automation UI).
 *
 * Same design and behaviour as the Users / Attendance / Exam & Assessment automation cards. Press Start
 * once and the agents run one after another, cycle after cycle, until Stop is pressed:
 *
 *   1 position & arrears  →  2 evidence & cooldown  →  3 reminder previews  →  4 delivery  →  5 cycle summary
 *
 *   · The backend owns the switch (active / interval / next cycle). Its worker keeps cycling with every
 *     screen closed; this card polls the state so those cycles are visible too.
 *   · While this screen is open it runs the due cycle itself, one agent per request. Each agent receives the
 *     previous agent's output by `run_id`. An agent is shown Completed only once its response has arrived.
 *   · Agent 4 sends NOTHING until an administrator approves the exact batch (run id + payload fingerprint)
 *     Agent 3 previewed. The preview is kept by the backend, so a cycle run by the worker can be approved here.
 *   · "Accepted by the provider" is never shown as delivered. Only provider-confirmed delivery is.
 *   · Stop cancels the cycle in flight before its next agent.
 *
 * This component owns no agent logic and no data: every name, count, row and message is what the backend returned.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Bot,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  History,
  Loader2,
  Lock,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Workflow,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

import {
  approveFeesDelivery,
  FeesPipelineError,
  getFeesAgentState,
  getFeesChannels,
  getFeesDeliveryHistory,
  getFeesDeliveryRun,
  getFeesEso,
  getFeesMessageActivity,
  getFeesRunHistory,
  runFeesPipelineStep,
  saveFeesChannels,
  setFeesAgentInterval,
  startFeesAgentMonitoring,
  stopFeesAgentMonitoring,
  type FeesAgent3Output,
  type FeesAgent4Output,
  type FeesAgentState,
  type FeesChannelPreview,
  type FeesChannelSettings,
  type FeesDeliveryHistory,
  type FeesDeliveryRun,
  type FeesEso,
  type FeesGate,
  type FeesHandoff,
  type FeesMessageActivity,
  type FeesRetryResult,
  type FeesRunAttempt,
  type FeesRunHistory,
  type FeesRunRow,
  type FeesRunStudent,
  type FeesStatusState,
  type FeesStepResponse,
  type FeesStepResult,
  type FeesStudentHistoryRow,
} from '@/lib/fees/fees-agent-client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

// Agent identities are the contract ids (the same ids the backend ESO and the agent registry use);
// everything else about an agent, its name and tasks included, comes from the ESO.
const DRAFTER_ID = 'agt_fees_reminder_drafter';
const DELIVERY_ID = 'agt_fees_reminder_delivery';
const SUMMARY_ID = 'agt_fees_summary_master';

/** The protocol has five steps; used only until the ESO says how many agents there are. */
const PROTOCOL_STEPS = 5;
/** The channel kinds the backend knows. Which of them are on is read from, and saved to, the backend. */
const CHANNEL_KINDS = ['email', 'sms', 'whatsapp'] as const;

type Status = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

const STATUS_STYLE: Record<Status, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-slate-100 text-slate-600' },
  running: { label: 'Running', cls: 'bg-amber-50 text-amber-700' },
  completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700' },
  failed: { label: 'Failed', cls: 'bg-red-50 text-red-700' },
  skipped: { label: 'Not needed', cls: 'bg-slate-100 text-slate-500' },
};

const INTERVALS = [
  { seconds: 60, label: 'every minute' },
  { seconds: 300, label: 'every 5 minutes' },
  { seconds: 900, label: 'every 15 minutes' },
  { seconds: 1800, label: 'every 30 minutes' },
  { seconds: 3600, label: 'every hour' },
];

/** The backend's own outcome words. "delivered" there means the batch was handed to the providers and accepted. */
const OUTCOME: Record<string, { label: string; cls: string; hint: string }> = {
  awaiting_approval: { label: 'Awaiting approval', cls: 'bg-amber-100 text-amber-800', hint: 'Previews are ready. Nothing has been sent.' },
  delivered: { label: 'Sent: accepted by provider', cls: 'bg-emerald-100 text-emerald-800', hint: 'Every message was accepted by its provider. Acceptance is not delivery.' },
  partial: { label: 'Partly accepted', cls: 'bg-orange-100 text-orange-800', hint: 'Some messages were accepted, some failed or were skipped.' },
  failed: { label: 'Failed', cls: 'bg-red-100 text-red-800', hint: 'No message was accepted by a provider.' },
  already_delivered: { label: 'Already sent earlier', cls: 'bg-slate-200 text-slate-700', hint: 'This exact batch was sent before; nothing is sent twice.' },
  nothing_to_send: { label: 'Nothing to send', cls: 'bg-slate-100 text-slate-600', hint: 'Nobody eligible and reachable on an enabled channel.' },
  not_sent: { label: 'Not sent', cls: 'bg-red-50 text-red-700', hint: 'The delivery step did not send.' },
  retried: { label: 'Retried earlier failures', cls: 'bg-indigo-100 text-indigo-800', hint: 'Recipients a provider could not reach earlier were retried under the same approval.' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-200 text-slate-700', hint: 'Stopped before the batch finished.' },
};

const CHANNEL_LABEL: Record<string, string> = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' };

const human = (v?: string | null) => (v ? v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : '—');
const channelLabel = (c: string | null | undefined) => (c ? CHANNEL_LABEL[c] ?? human(c) : '—');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('en-IN') : '—');
const money = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? `₹${v.toLocaleString('en-IN')}` : '—');
const text = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'number' ? v.toLocaleString('en-IN') : typeof v === 'object' ? JSON.stringify(v) : String(v));
const isActive = (s: FeesAgentState | null) => !!s && (s.is_active === true || Number(s.is_active) === 1);

/**
 * The backend stores some times as `Y-m-d H:i:s` in its own zone, with no offset. Read them in the server's zone
 * (taken from `server_time`), so "due" is judged on the server's clock, not the browser's.
 */
function parseServerTime(value: string | null | undefined, serverIso?: string | null): number | null {
  if (!value) return null;
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(value) && value.includes('T')) {
    const t = Date.parse(value);
    return Number.isNaN(t) ? null : t;
  }
  const zone = serverIso?.match(/(Z|[+-]\d{2}:?\d{2})$/i)?.[1] ?? 'Z';
  const offset = /^[+-]\d{4}$/.test(zone) ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone;
  const t = Date.parse(`${value.trim().replace(' ', 'T')}${offset}`);
  return Number.isNaN(t) ? null : t;
}

function whenAt(value: string | null | undefined, serverIso?: string | null): string {
  const t = parseServerTime(value, serverIso);
  return t === null ? '—' : new Date(t).toLocaleString();
}

function clockAt(value: string | null | undefined, serverIso?: string | null): string {
  const t = parseServerTime(value, serverIso);
  return t === null ? '—' : new Date(t).toLocaleTimeString();
}

// ───────────────────────── small presentational pieces ─────────────────────────

function StatusPill({ status }: { status: Status }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${s.cls}`}>
      {status === 'running' && <Loader2 className="h-3 w-3 animate-spin" />}
      {status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
      {status === 'failed' && <XCircle className="h-3 w-3" />}
      {s.label}
    </span>
  );
}

function OutcomeBadge({ outcome }: { outcome: string | null | undefined }) {
  if (!outcome) return null;
  const o = OUTCOME[outcome] ?? { label: human(outcome), cls: 'bg-slate-100 text-slate-700', hint: '' };
  return (
    <span title={o.hint} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${o.cls}`}>
      {o.label}
      <span className="font-mono text-[10px] font-normal opacity-70">{outcome}</span>
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h5 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">{title}</h5>
      {children}
    </div>
  );
}

function Stat({ label, value, tone = 'text-slate-900', hint }: { label: string; value: ReactNode; tone?: string; hint?: string }) {
  return (
    <div title={hint} className="rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-base font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function Checks({ checks }: { checks: FeesGate['checks'] }) {
  return (
    <ul className="space-y-1.5">
      {Object.entries(checks ?? {}).map(([key, c]) => (
        <li key={key} className="flex items-start gap-2 text-sm">
          {c.status === 'passed' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />}
          <span className="text-slate-700"><span className="font-semibold">{human(key)}</span> — {c.message}</span>
        </li>
      ))}
    </ul>
  );
}

/** Every plain value of a record as a tile: the counts the agent reported, whatever they are called. */
function MetricGrid({ data }: { data: Record<string, unknown> | undefined }) {
  const rows = Object.entries(data ?? {}).filter(([k, v]) => !k.startsWith('records_') && ['number', 'string', 'boolean'].includes(typeof v) && v !== '');
  if (rows.length === 0) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {rows.map(([k, v]) => (
        <Stat key={k} label={human(k)} value={typeof v === 'number' ? num(v) : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)} />
      ))}
    </div>
  );
}

// ───────────────────────── previews, delivery summary, retry ─────────────────────────

/** One channel's reminder preview. `compact` is the count line only; the full preview is what an approver reads. */
function PreviewChannel({ ch, compact = false }: { ch: FeesChannelPreview; compact?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900"><MessageSquare className="h-4 w-4 text-indigo-500" />{channelLabel(ch.channel)}</span>
        {ch.enabled === false && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">Channel not enabled: will not be sent</span>}
        <span className="text-xs text-slate-600">Recipients <b className="text-slate-900">{num(ch.recipient_count)}</b></span>
        <span className="text-xs text-slate-600">Unreachable <b className="text-slate-900">{num(ch.unreachable_count)}</b></span>
        <span className="text-xs text-slate-600">Total outstanding <b className="text-slate-900">{money(ch.total_outstanding)}</b></span>
        <span className="text-xs text-slate-600">Deadline <b className="text-slate-900">{text(ch.deadline)}</b></span>
      </div>
      {ch.message && <p className="mt-1 text-xs text-slate-500">{ch.message}</p>}
      {(ch.warnings ?? []).length > 0 && (
        <ul className="mt-2 space-y-1">
          {(ch.warnings ?? []).map((w, i) => <li key={i} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</li>)}
        </ul>
      )}
      {!compact && ch.sample_message && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700">
          {ch.sample_subject && <p className="mb-1 font-semibold text-slate-900">Subject: {ch.sample_subject}</p>}
          <p className="whitespace-pre-wrap font-mono leading-relaxed">{ch.sample_message}</p>
        </div>
      )}
      {!compact && (ch.recipients ?? []).length > 0 && (
        <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-600">
              <tr><th className="px-3 py-2 font-semibold">Student</th><th className="px-3 py-2 font-semibold">Class</th><th className="px-3 py-2 font-semibold">Contact</th><th className="px-3 py-2 text-right font-semibold">Amount in reminder</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(ch.recipients ?? []).map((r) => (
                <tr key={r.student_id}>
                  <td className="px-3 py-2 text-slate-800">{r.name} <span className="text-slate-400">#{r.student_id}</span></td>
                  <td className="px-3 py-2 text-slate-600">{text(r.class)}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{text(r.contact_masked)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-800">{money(r.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!compact && (ch.unreachable ?? []).length > 0 && (
        <details className="mt-2 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold text-slate-700">Unreachable on this channel ({(ch.unreachable ?? []).length})</summary>
          <ul className="mt-1 space-y-0.5">
            {(ch.unreachable ?? []).map((u) => <li key={u.student_id}>{u.name}{u.class ? ` (${u.class})` : ''}: {u.reason ?? 'no usable contact'}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

function RetryTable({ retry }: { retry: FeesRetryResult }) {
  const rows = Object.entries(retry.channels ?? {});
  if (rows.length === 0) return null;
  return (
    <Section title="Earlier failures retried this cycle">
      <div className="overflow-auto rounded-lg border border-slate-200">
        <table className="min-w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>{['Channel', 'Status', 'Accepted by provider', 'Failed', 'Skipped', 'Attempts'].map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(([key, c]) => (
              <tr key={key}>
                <td className="px-3 py-2">{channelLabel(key.replace(/^retry:/, ''))}</td>
                <td className="px-3 py-2">{human(c.status)}</td>
                <td className="px-3 py-2 tabular-nums">{num(c.accepted)}</td>
                <td className="px-3 py-2 tabular-nums">{num(c.failed)}</td>
                <td className="px-3 py-2 tabular-nums">{num(c.skipped)}</td>
                <td className="px-3 py-2 tabular-nums">{num(c.attempts)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function DeliverySummary({ output }: { output: FeesAgent4Output }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <OutcomeBadge outcome={output.outcome} />
        <span className="text-xs text-slate-600">Approval: <b className="text-slate-800">{human(output.approval_state)}</b>{output.approval?.approved_at ? ` · approved ${output.approval.approved_at}` : ''}</span>
      </div>
      {output.message && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{output.message}</p>}
      {(output.channels ?? []).length > 0 && (
        <ul className="space-y-1 text-xs text-slate-700">
          {(output.channels ?? []).map((c) => (
            <li key={c.channel} className="rounded-lg border border-slate-200 px-3 py-1.5">
              <b>{channelLabel(c.channel)}</b> · {human(c.status)} · accepted by provider {num(c.accepted)} · failed {num(c.failed)} · skipped {num(c.skipped)} · attempts {num(c.attempts)}{c.message ? ` · ${c.message}` : ''}
            </li>
          ))}
        </ul>
      )}
      {output.retry && <RetryTable retry={output.retry} />}
    </div>
  );
}

// ───────────────────────── agent panel ─────────────────────────

interface AgentSpec {
  key: string;
  order: number;
  name: string;
  agent_id: string;
  purpose: string;
  tasks: string[];
  tables: string[];
}

interface StepState {
  result: FeesStepResult;
  gate: FeesGate | null;
  failedReason?: string;
}

type RecordedAgent = NonNullable<FeesRunRow['agents']>[number];

function specsFrom(eso: FeesEso | null): AgentSpec[] {
  if (!eso) return [];
  return Object.entries(eso.agents ?? {})
    .map(([key, a]) => ({
      key,
      order: Number(a.order) || Number(key.replace(/\D/g, '')),
      name: a.name,
      agent_id: a.agent_id,
      purpose: a.role_description ?? '',
      tasks: a.eso?.activities?.items ?? [],
      tables: a.database_resources?.primary_tables ?? [],
    }))
    .sort((x, y) => x.order - y.order);
}

const outputOf = (r: FeesStepResult | undefined) => (r?.output ?? {}) as Record<string, unknown>;

function AgentPanel({ spec, status, step, recorded, open, onToggle, receivedFrom, passedOn, extra, serverIso }: {
  spec: AgentSpec;
  status: Status;
  step: StepState | null;
  recorded: RecordedAgent | null;
  open: boolean;
  onToggle: () => void;
  receivedFrom: { name: string; handoff: FeesHandoff | null } | null;
  passedOn: FeesHandoff | null;
  extra: ReactNode;
  serverIso: string | null;
}) {
  const r = step?.result;
  const out = outputOf(r);
  const processed = out.records_processed ?? r?.output_summary?.records_processed ?? recorded?.records_processed;
  const startedAt = r?.started_at ?? recorded?.started_at;
  const finishedAt = r?.finished_at ?? recorded?.finished_at;
  const duration = r?.duration_ms ?? recorded?.duration_ms;
  return (
    <div className={`rounded-2xl border bg-white ${status === 'running' ? 'border-amber-300' : status === 'failed' ? 'border-red-200' : 'border-slate-200'}`}>
      <button type="button" onClick={onToggle} className="flex w-full flex-wrap items-center gap-3 px-5 py-4 text-left">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${status === 'completed' ? 'bg-emerald-600 text-white' : status === 'failed' ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{spec.order}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{spec.name} <span className="ml-1 font-mono text-[11px] font-normal text-slate-400">{spec.agent_id}</span></p>
          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">Task: {spec.tasks[0] ?? spec.purpose}</p>
        </div>
        {(r || recorded) && (
          <div className="hidden text-right text-xs tabular-nums text-slate-500 sm:block">
            <p>Started <b className="text-slate-800">{clockAt(startedAt, serverIso)}</b> · Finished <b className="text-slate-800">{clockAt(finishedAt, serverIso)}</b>{typeof duration === 'number' ? ` · ${duration} ms` : ''}</p>
            <p className="mt-0.5">Records processed <b className="text-slate-800">{num(processed)}</b></p>
          </div>
        )}
        <StatusPill status={status} />
        <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-5 border-t border-slate-100 px-5 py-5">
          {!r && status !== 'running' && (
            <p className="rounded-lg border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-500">
              {recorded && recorded.status !== 'success' ? `This agent failed${recorded.error ? `: ${recorded.error}` : '.'}` : recorded ? 'This agent ran in the last recorded cycle (times above). Its detailed output is shown for cycles run from this screen; the cycle\'s results are in the table below.' : 'No result yet. It appears here as soon as the automation runs this agent.'}
            </p>
          )}
          {status === 'running' && <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800"><Loader2 className="h-4 w-4 animate-spin" /> Working: {spec.tasks[0] ?? spec.purpose}</p>}

          {r && (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                <Section title="Data received">
                  {receivedFrom ? (
                    <p className={`rounded-lg px-3 py-2 text-xs leading-5 ${receivedFrom.handoff?.valid === false ? 'bg-red-50 text-red-800' : 'bg-slate-50 text-slate-700'}`}>From {receivedFrom.name}: {receivedFrom.handoff?.message ?? receivedFrom.handoff?.error ?? 'handed over.'}</p>
                  ) : (
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700">First agent: reads the database directly.</p>
                  )}
                </Section>
                <Section title="Data passed to the next agent">
                  {passedOn ? (
                    <p className={`rounded-lg px-3 py-2 text-xs leading-5 ${passedOn.valid ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>{passedOn.valid ? 'Accepted: ' : 'Rejected: '}{passedOn.message ?? passedOn.error ?? ''}</p>
                  ) : (
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700">Nothing handed on: this is the last agent, or the cycle ended here.</p>
                  )}
                </Section>
              </div>

              {spec.agent_id !== SUMMARY_ID && <Section title="Result"><MetricGrid data={r.output_summary} /></Section>}
              {extra}

              {step?.failedReason && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{step.failedReason}</p>}
              {step?.gate && step.result.status === 'failed' && <Section title={`Validation: ${step.gate.name} (${step.gate.passed_checks}/${step.gate.total_checks} passed)`}><Checks checks={step.gate.checks} /></Section>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Handoff({ handoff }: { handoff: FeesHandoff | null | undefined }) {
  return (
    <div className="flex items-center gap-3 px-4 py-1.5 text-xs text-slate-500">
      <ArrowDown className={`h-4 w-4 ${handoff?.valid ? 'text-emerald-600' : 'text-slate-300'}`} />
      {handoff ? <span><b className={handoff.valid ? 'text-emerald-700' : 'text-red-700'}>{handoff.valid ? 'Passed on' : 'Handoff rejected'}</b>: {handoff.message ?? handoff.error}</span> : <span>The next agent starts when this one has finished and passed its gate.</span>}
    </div>
  );
}

// ───────────────────────── student-wise table (the one) ─────────────────────────

type StatusKind = 'sent' | 'delivery' | 'read';

const GREEN = 'bg-emerald-50 text-emerald-700';
const RED = 'bg-red-50 text-red-700';
const AMBER = 'bg-amber-50 text-amber-700';
const GREY = 'bg-slate-100 text-slate-600';

/** Sent, delivered and read are three separate facts. Green is used only for what the provider confirmed. */
const STATUS_BADGES: Record<StatusKind, Record<string, { label: string; cls: string }>> = {
  sent: {
    accepted: { label: 'Accepted by provider', cls: GREEN },
    sent: { label: 'Accepted by provider', cls: GREEN },
    failed: { label: 'Failed', cls: RED },
    skipped: { label: 'Skipped', cls: AMBER },
    drafted: { label: 'Drafted, not sent', cls: GREY },
  },
  delivery: {
    delivered: { label: 'Delivered', cls: GREEN },
    pending: { label: 'Pending', cls: AMBER },
    not_confirmed: { label: 'Not confirmed', cls: GREY },
    failed: { label: 'Failed', cls: RED },
    not_supported: { label: 'Not supported', cls: GREY },
    unknown: { label: 'Unknown', cls: GREY },
    not_sent: { label: 'Not sent', cls: GREY },
  },
  read: {
    read: { label: 'Read', cls: GREEN },
    unknown: { label: 'Unknown', cls: GREY },
    not_supported: { label: 'Not supported', cls: GREY },
    not_sent: { label: 'Not sent', cls: GREY },
  },
};

/** The one badge for all three statuses; the provider's note is its tooltip. */
function StatusBadge({ kind, state, note }: { kind: StatusKind; state: string | null | undefined; note?: string | null }) {
  if (!state) return <span className="text-slate-400">—</span>;
  const b = STATUS_BADGES[kind][state] ?? { label: human(state), cls: GREY };
  return <span title={note ?? undefined} className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${b.cls}`}>{b.label}</span>;
}

/** Where a message came from, said exactly. */
function actorLabel(m: Pick<FeesMessageActivity, 'source' | 'agent' | 'run_id'>): string {
  if (m.source === 'agent') return `${m.agent?.name ?? 'Reminder Delivery Agent'}${m.agent ? ` · Agent ${m.agent.step}` : ''}${m.run_id ? ` · run ${m.run_id.slice(0, 8)}` : ''}`;
  if (m.source === 'manual') return 'Sent manually, not by an agent';
  if (m.source === 'test') return 'Provider test, not an agent';
  return human(m.source);
}

/** One line per student and channel, whichever API it came from. */
interface StudentLine {
  key: string;
  studentId: number | null;
  name: string | null;
  cls: string | null;
  channel: string;
  contact: string | null;
  outstanding: number | null;
  deadline: string | null;
  message: string | null;
  status: string;
  sentAt: string | null;
  response: string | null;
  delivery: FeesStatusState | null;
  read: FeesStatusState | null;
  attempts: FeesRunAttempt[];
  attemptCount: number | null;
  batch: string | null;
}

function linesFromRun(run: FeesDeliveryRun): StudentLine[] {
  const sent = run.students ?? [];
  const lines = sent.map((s: FeesRunStudent, i) => ({
    key: `s-${i}-${s.student_id}-${s.channel}`,
    studentId: s.student_id,
    name: s.student_name ?? null,
    cls: s.class ?? null,
    channel: s.channel,
    contact: s.contact ?? null,
    outstanding: s.outstanding ?? null,
    deadline: s.deadline ?? null,
    message: s.message ?? null,
    status: s.sent_status ?? s.status,
    sentAt: s.sent_at ?? null,
    response: s.provider_response ?? null,
    delivery: s.delivery ?? null,
    read: s.read ?? null,
    attempts: s.attempts ?? [],
    attemptCount: s.attempt_count ?? null,
    batch: s.batch ?? null,
  }));
  const sentIds = new Set(sent.map((s) => s.student_id));
  const notSent = (run.drafted_students ?? []).filter((d) => !sentIds.has(d.student_id)).map((d) => ({
    key: `d-${d.student_id}`,
    studentId: d.student_id,
    name: d.name,
    cls: d.class ?? null,
    channel: (d.channels ?? []).join(', '),
    contact: null,
    outstanding: d.outstanding ?? null,
    deadline: null,
    message: null,
    status: 'drafted',
    sentAt: null,
    response: null,
    delivery: { state: 'not_sent', note: 'Drafted but never sent.' },
    read: { state: 'not_sent', note: 'Drafted but never sent.' },
    attempts: [],
    attemptCount: null,
    batch: null,
  }));
  return [...lines, ...notSent];
}

function linesFromHistory(rows: FeesStudentHistoryRow[]): StudentLine[] {
  return rows.map((r) => ({
    key: `h-${r.reminder_id}`,
    studentId: r.student_id ?? null,
    name: r.student_name ?? null,
    cls: r.class ?? null,
    channel: r.channel,
    contact: r.sent_to ?? null,
    outstanding: r.outstanding ?? null,
    deadline: r.deadline ?? null,
    message: r.message ?? null,
    status: r.status_trail?.sent ?? r.status,
    sentAt: r.recorded_at ?? null,
    response: r.detail ?? null,
    delivery: r.status_trail?.delivery ?? null,
    read: r.status_trail?.read ?? null,
    attempts: [],
    attemptCount: null,
    batch: r.batch ?? null,
  }));
}

function StudentLineRow({ line, serverIso }: { line: StudentLine; serverIso: string | null }) {
  const [open, setOpen] = useState(false);
  const expandable = line.attempts.length > 0 || !!line.message || !!line.delivery?.note || !!line.read?.note;
  return (
    <Fragment>
      <tr className="align-top">
        <td className="px-3 py-2 text-slate-800">{text(line.name)} <span className="text-slate-400">#{text(line.studentId)}</span>{line.cls ? <span className="block text-[11px] text-slate-500">{line.cls}</span> : null}</td>
        <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{text(line.contact)}</td>
        <td className="px-3 py-2 tabular-nums">{money(line.outstanding)}</td>
        <td className="px-3 py-2">{line.channel.split(', ').map(channelLabel).join(', ') || '—'}</td>
        <td className="whitespace-nowrap px-3 py-2 text-slate-600">{whenAt(line.sentAt, serverIso)}</td>
        <td className="px-3 py-2"><StatusBadge kind="sent" state={line.status} /></td>
        <td className="px-3 py-2"><StatusBadge kind="delivery" state={line.delivery?.state} note={line.delivery?.note} /></td>
        <td className="px-3 py-2"><StatusBadge kind="read" state={line.read?.state} note={line.read?.note} /></td>
        <td className="px-3 py-2 text-slate-600">{text(line.response)}</td>
        <td className="px-3 py-2">
          {expandable ? (
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800">
              {line.attempts.length > 0 ? `${line.attemptCount ?? line.attempts.length} attempt(s)` : 'More'}
              <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          ) : '—'}
        </td>
      </tr>
      {open && (
        <tr className="bg-slate-50/60">
          <td colSpan={10} className="space-y-2 px-4 py-3 text-xs text-slate-700">
            {line.delivery?.note && <p><b>Delivered:</b> {line.delivery.note}</p>}
            {line.read?.note && <p><b>Read:</b> {line.read.note}</p>}
            {line.attempts.length > 0 && (
              <ul className="space-y-0.5">
                {line.attempts.map((a, i) => <li key={i}>Attempt {i + 1}: {whenAt(a.at, serverIso)} · {human(a.status)}{a.detail ? ` · ${a.detail}` : ''}{a.provider_id ? ` · ref ${a.provider_id}` : ''}</li>)}
              </ul>
            )}
            {line.message && <p className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2 font-mono leading-relaxed">{line.message}</p>}
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function StudentTable({ lines, serverIso, empty }: { lines: StudentLine[]; serverIso: string | null; empty: string }) {
  if (lines.length === 0) return <p className="text-xs text-slate-500">{empty}</p>;
  return (
    <div className="max-h-[28rem] overflow-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-left text-xs">
        <thead className="sticky top-0 bg-slate-50 text-slate-600">
          <tr>{['Student', 'Contact', 'Outstanding', 'Channel', 'Sent at', 'Sent', 'Delivered', 'Read', 'Provider response', 'Details'].map((c) => <th key={c} className="whitespace-nowrap px-3 py-2 font-semibold">{c}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lines.map((l) => <StudentLineRow key={l.key} line={l} serverIso={serverIso} />)}
        </tbody>
      </table>
    </div>
  );
}

// ───────────────────────── message activity ─────────────────────────

function MessageRow({ m, serverIso, showActor }: { m: FeesMessageActivity; serverIso: string | null; showActor: boolean }) {
  const [open, setOpen] = useState<'message' | 'response' | null>(null);
  const toggle = (what: 'message' | 'response') => setOpen((o) => (o === what ? null : what));
  const link = 'inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800';
  return (
    <Fragment>
      <tr className="align-top">
        <td className="whitespace-nowrap px-3 py-2 text-slate-600">{whenAt(m.at, serverIso)}</td>
        <td className="px-3 py-2">{channelLabel(m.channel)}</td>
        <td className="px-3 py-2 text-slate-800"><span className="font-mono text-[11px] text-slate-500">{text(m.recipient)}</span><span className="block">{text(m.student_name)}{m.student_id ? <span className="text-slate-400"> #{m.student_id}</span> : null}</span></td>
        <td className="px-3 py-2"><button type="button" onClick={() => toggle('message')} aria-expanded={open === 'message'} className={link}>Message<ChevronDown className={`h-3 w-3 transition-transform ${open === 'message' ? 'rotate-180' : ''}`} /></button></td>
        <td className="px-3 py-2"><StatusBadge kind="sent" state={m.sent_status} /></td>
        <td className="px-3 py-2"><StatusBadge kind="delivery" state={m.delivery?.state} note={m.delivery?.note} /></td>
        <td className="px-3 py-2"><StatusBadge kind="read" state={m.read?.state} note={m.read?.note} /></td>
        {showActor && <td className="px-3 py-2 text-slate-600">{actorLabel(m)}</td>}
        <td className="px-3 py-2"><button type="button" onClick={() => toggle('response')} aria-expanded={open === 'response'} className={link}>Response<ChevronDown className={`h-3 w-3 transition-transform ${open === 'response' ? 'rotate-180' : ''}`} /></button></td>
      </tr>
      {open && (
        <tr className="bg-slate-50/60">
          <td colSpan={showActor ? 9 : 8} className="space-y-1 px-4 py-3 text-xs text-slate-700">
            {open === 'message' ? (
              m.message ? <p className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2 font-mono leading-relaxed">{m.message}</p> : <p className="text-slate-500">Message text was not recorded.</p>
            ) : (
              <>
                <p>{m.provider_response ? m.provider_response : 'The provider gave no response text.'}{m.provider_id ? ` (provider ref ${m.provider_id})` : ''}</p>
                {m.delivery?.note && <p><b>Delivered:</b> {m.delivery.note}</p>}
                {m.read?.note && <p><b>Read:</b> {m.read.note}</p>}
              </>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  );
}

/** The one message table: the Message activity section and Agent 4's own messages both use it. */
function MessageTable({ messages, serverIso, showActor }: { messages: FeesMessageActivity[]; serverIso: string | null; showActor: boolean }) {
  return (
    <div className="max-h-[28rem] overflow-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-left text-xs">
        <thead className="sticky top-0 bg-slate-50 text-slate-600">
          <tr>{['Time', 'Channel', 'Recipient', 'Message', 'Sent', 'Delivered', 'Read', ...(showActor ? ['Sent by'] : []), 'Provider response'].map((c) => <th key={c} className="whitespace-nowrap px-3 py-2 font-semibold">{c}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {messages.map((m, i) => <MessageRow key={`${m.at}-${m.channel}-${m.student_id}-${i}`} m={m} serverIso={serverIso} showActor={showActor} />)}
        </tbody>
      </table>
    </div>
  );
}

// ───────────────────────── runs table, approval, run detail ─────────────────────────

interface ApprovalTarget {
  runId: string;
  fingerprint: string;
  /** Enabled channels with someone to message: exactly what will be sent. */
  channels: FeesChannelPreview[];
}

function targetFrom(detail: FeesDeliveryRun | undefined): ApprovalTarget | null {
  const p = detail?.pending_preview;
  if (!detail || !p?.payload_fingerprint || !['none', 'approved'].includes(p.approval_state)) return null;
  return { runId: detail.run_id, fingerprint: p.payload_fingerprint, channels: p.channels.filter((c) => c.enabled !== false && c.recipient_count > 0) };
}

function ApprovalSection({ detail, busy, onAsk }: { detail: FeesDeliveryRun; busy: boolean; onAsk: () => void }) {
  const p = detail.pending_preview;
  if (!p) return <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">This run is marked as awaiting approval, but the backend no longer holds its preview (kept for 24 hours). Run a new cycle to prepare it again.</p>;
  const target = targetFrom(detail);
  const total = target?.channels.reduce((n, c) => n + c.recipient_count, 0) ?? 0;
  const why = p.approval_state === 'expired' ? 'The approval of this batch has expired; nothing was sent. A new cycle prepares a fresh preview.'
    : p.approval_state === 'consumed' ? 'This batch was approved and sent already; nothing is sent twice.'
    : !p.payload_fingerprint ? 'This preview has no payload fingerprint, so it cannot be approved.'
    : null;
  return (
    <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><ShieldCheck className="h-4 w-4 text-amber-600" /> Awaiting administrator approval: nothing has been sent</p>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-700">Review exactly who would be messaged and what they would read. Approving sends this batch, and only this batch, to real families on the enabled channels.{p.approval_state === 'approved' ? ' It is already approved: the next cycle sends it.' : ''}</p>
        </div>
        {target && (
          <button type="button" onClick={onAsk} disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm shadow-emerald-200 transition hover:bg-emerald-700 disabled:opacity-60">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            Approve and send ({num(total)})
          </button>
        )}
      </div>
      {why && <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">{why}</p>}
      <p className="break-all font-mono text-[11px] text-slate-600"><Lock className="mr-1 inline h-3 w-3" />Payload fingerprint {p.payload_fingerprint ?? '—'} · run {p.run_id}</p>
      <div className="space-y-3">{p.channels.map((c) => <PreviewChannel key={c.channel} ch={c} />)}</div>
    </div>
  );
}

function ApproveDialog({ target, error, busy, onCancel, onConfirm }: {
  target: ApprovalTarget;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const total = target.channels.reduce((n, c) => n + (c.recipient_count || 0), 0);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label="Confirm sending reminders">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-sm font-bold text-slate-900">Send these reminders?</h3>
          <button type="button" onClick={onCancel} disabled={busy} aria-label="Close" className="text-slate-400 hover:text-slate-600 disabled:opacity-50"><X className="size-5" /></button>
        </div>
        <div className="space-y-3 px-6 py-5 text-sm text-slate-700">
          <p>This will message <b>{num(total)} {total === 1 ? 'person' : 'people'}</b> now:</p>
          <ul className="space-y-1">
            {target.channels.map((c) => <li key={c.channel} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs"><b>{channelLabel(c.channel)}</b><span>{num(c.recipient_count)} recipient(s) · {money(c.total_outstanding)} outstanding</span></li>)}
          </ul>
          <p className="text-xs leading-5 text-slate-600">These are real messages to families and cannot be recalled. The backend re-checks the live fee ledger and refuses any channel whose list no longer matches this preview. A message the provider accepts is not confirmed as delivered until the provider says so.</p>
          <p className="break-all font-mono text-[11px] text-slate-500">Fingerprint {target.fingerprint}</p>
          {error && <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50/50 px-6 py-4">
          <button type="button" onClick={onCancel} disabled={busy} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
          <button type="button" onClick={onConfirm} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-emerald-500 disabled:opacity-50">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            {busy ? 'Sending…' : `Approve and send to ${num(total)}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/** What went wrong in a run, with the provider's own reasons, so it is seen before the student list. */
function RunProblems({ run, detail }: { run: FeesRunRow; detail: FeesDeliveryRun | undefined }) {
  const failed = (detail?.students ?? []).filter((s) => s.status === 'failed');
  const reasons = new Map<string, { n: number; attempts: number }>();
  for (const s of failed) {
    const k = s.provider_response?.trim() || 'No reason given by the provider';
    const cur = reasons.get(k) ?? { n: 0, attempts: 0 };
    reasons.set(k, { n: cur.n + 1, attempts: Math.max(cur.attempts, s.attempt_count ?? s.attempts?.length ?? 0) });
  }
  const pending = run.reminders_pending_retry ?? 0;
  const rejected = run.reminders_rejected ?? 0;
  const failedCount = run.reminders_failed ?? 0;
  if (failedCount === 0 && pending === 0 && rejected === 0) return null;
  return (
    <div className="space-y-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
      <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" /> Needs attention: {num(failedCount)} failed · {num(pending)} pending retry · {num(rejected)} rejected</p>
      {[...reasons.entries()].map(([reason, v]) => <p key={reason}>{v.n} × {reason}{v.attempts > 1 ? ` (tried ${v.attempts} times)` : ''}</p>)}
      {pending > 0 && <p>{pending} reminder(s) will be retried automatically under the same approval.</p>}
      {rejected > 0 && <p>{rejected} reminder(s) were refused because their channel was refused, changed or not enabled.</p>}
    </div>
  );
}

function RunDetail({ run, detail, error, serverIso, approving, onAsk }: {
  run: FeesRunRow;
  detail: FeesDeliveryRun | undefined;
  error: string | undefined;
  serverIso: string | null;
  approving: boolean;
  onAsk: (runId: string) => void;
}) {
  const lines = useMemo(() => (detail ? linesFromRun(detail) : []), [detail]);
  return (
    <div className="space-y-4">
      {run.headline && <p className="text-sm leading-6 text-slate-800">{run.headline}</p>}
      <RunProblems run={run} detail={detail} />
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
      {!detail && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading this run…</p>}
      {detail && run.awaiting_approval && <ApprovalSection detail={detail} busy={approving} onAsk={() => onAsk(run.run_id)} />}
      {detail && (
        <Section title="Students in this run">
          <StudentTable lines={lines} serverIso={serverIso} empty="No student was drafted or messaged in this run." />
        </Section>
      )}
    </div>
  );
}

function RunsTable({ runs, expanded, onToggle, serverIso, renderDetail }: {
  runs: FeesRunRow[];
  expanded: string | null;
  onToggle: (runId: string) => void;
  serverIso: string | null;
  renderDetail: (run: FeesRunRow) => ReactNode;
}) {
  if (runs.length === 0) return <p className="text-xs text-slate-500">No cycle has been recorded yet.</p>;
  return (
    <div className="overflow-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-left text-xs">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            {['Run', 'Status', 'Students processed', 'Eligible', 'Drafted', 'Approved', 'Sent (accepted by provider)', 'Delivered & confirmed', 'Pending retry', 'Failed', 'Rejected'].map((c) => <th key={c} className="whitespace-nowrap px-3 py-2 font-semibold">{c}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {runs.map((r) => {
            const open = expanded === r.run_id;
            const confirmed = r.reminders_delivered_confirmed;
            return (
              <Fragment key={r.run_id}>
                <tr className={`align-top ${open ? 'bg-indigo-50/40' : ''}`}>
                  <td className="whitespace-nowrap px-3 py-2">
                    <button type="button" onClick={() => onToggle(r.run_id)} aria-expanded={open} className="inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-indigo-700">
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
                      {whenAt(r.at, serverIso)}
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <OutcomeBadge outcome={r.outcome} />
                      {r.awaiting_approval && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Awaiting approval</span>}
                    </span>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{num(r.students_processed)}</td>
                  <td className="px-3 py-2 tabular-nums">{num(r.students_eligible)}</td>
                  <td className="px-3 py-2 tabular-nums">{num(r.reminders_drafted)}</td>
                  <td className="px-3 py-2 tabular-nums">{num(r.reminders_approved)}</td>
                  <td className="px-3 py-2 tabular-nums">{num(r.reminders_sent)}</td>
                  <td className="px-3 py-2 tabular-nums">{typeof confirmed === 'number' && confirmed > 0 ? num(confirmed) : <span title="Not reported by the provider">—</span>}</td>
                  <td className="px-3 py-2 tabular-nums">{num(r.reminders_pending_retry)}</td>
                  <td className="px-3 py-2 tabular-nums">{num(r.reminders_failed)}</td>
                  <td className="px-3 py-2 tabular-nums">{num(r.reminders_rejected)}</td>
                </tr>
                {open && <tr><td colSpan={11} className="bg-white px-4 py-4">{renderDetail(r)}</td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ───────────────────────── channel settings ─────────────────────────

function ChannelSettingsPanel({ settings, draft, busy, error, onToggle, onSave }: {
  settings: FeesChannelSettings | null;
  draft: string[] | null;
  busy: boolean;
  error: string | null;
  onToggle: (channel: string) => void;
  onSave: () => void;
}) {
  const current = draft ?? settings?.channels ?? [];
  const dirty = draft !== null && (draft.length !== (settings?.channels ?? []).length || draft.some((c) => !(settings?.channels ?? []).includes(c)));
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><MessageSquare className="h-4 w-4 text-indigo-500" /> Reminder channels (administrator)</h3>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">Only the channels switched on here are previewed by Agent 3 and sent by Agent 4. Email is the default until another channel is enabled.{settings && !settings.explicit ? ' No choice has been saved yet, so the default applies.' : ''}</p>
        </div>
        <button type="button" onClick={onSave} disabled={busy || !dirty || current.length === 0} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50">
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCheck className="size-3.5" />}
          Save channels
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        {CHANNEL_KINDS.map((c) => {
          const on = current.includes(c);
          return (
            <label key={c} className={`flex cursor-pointer select-none items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${on ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600'}`}>
              <input type="checkbox" checked={on} onChange={() => onToggle(c)} className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
              {channelLabel(c)}
              <span className="font-normal opacity-70">{on ? 'on' : 'off'}</span>
            </label>
          );
        })}
      </div>
      {current.length === 0 && <p className="mt-2 text-xs text-amber-700">Enable at least one channel to save.</p>}
      {settings?.updated_at && <p className="mt-2 text-[11px] text-slate-500">Last saved {settings.updated_at}{settings.updated_by ? ` by ${settings.updated_by}` : ''}.</p>}
      {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
    </div>
  );
}

// ───────────────────────── the card ─────────────────────────

export function FeesLifecycleCard({ onRan }: { onRan?: () => void }) {
  const context = useMemo(() => {
    const s = readModuleWorkspaceSession();
    return { token: s.token ?? undefined, instituteId: s.instituteId ?? undefined, academicYear: s.academicYear ?? undefined, baseUrl: s.baseUrl ?? undefined };
  }, []);

  const [eso, setEso] = useState<FeesEso | null>(null);
  const [auto, setAuto] = useState<FeesAgentState | null>(null);
  const [serverIso, setServerIso] = useState<string | null>(null);
  const [serverOffset, setServerOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);
  const [steps, setSteps] = useState<Record<number, StepState>>({});
  const [handoffs, setHandoffs] = useState<Record<number, FeesHandoff | null>>({});
  const [startedAt, setStartedAt] = useState<Record<number, number>>({});
  const [doneAt, setDoneAt] = useState<Record<number, number>>({});
  const [running, setRunning] = useState<number | null>(null);
  const [final, setFinal] = useState<FeesStepResponse | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [otherRunner, setOtherRunner] = useState(false);
  /** The backend's own record of the agents (stored steps and the one running now), so a cycle run elsewhere is seen too. */
  const [live, setLive] = useState<FeesRunHistory | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Record<number, boolean>>({ 1: true });
  const [interval, setIntervalSeconds] = useState(300);
  const [now, setNow] = useState(() => Date.now());
  const [liveSync, setLiveSync] = useState(true);

  const [channelSettings, setChannelSettings] = useState<FeesChannelSettings | null>(null);
  const [channelDraft, setChannelDraft] = useState<string[] | null>(null);
  const [channelBusy, setChannelBusy] = useState(false);
  const [channelError, setChannelError] = useState<string | null>(null);

  const [history, setHistory] = useState<FeesDeliveryHistory | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [messages, setMessages] = useState<FeesMessageActivity[] | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  // The Message activity tabs: one channel at a time, each fetched on its own so channels are never mixed.
  const [activityChannel, setActivityChannel] = useState<'sms' | 'email' | 'whatsapp'>('sms');
  const [channelRows, setChannelRows] = useState<Partial<Record<'sms' | 'email' | 'whatsapp', FeesMessageActivity[]>>>({});
  const [channelLoading, setChannelLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const activityChannelRef = useRef<'sms' | 'email' | 'whatsapp'>('sms');
  const tabsMounted = useRef(false);
  const [cycleRunId, setCycleRunId] = useState<string | null>(null);
  const [expandedRun, setExpandedRun] = useState<string | null>(null);
  const [runDetails, setRunDetails] = useState<Record<string, FeesDeliveryRun>>({});
  const [runErrors, setRunErrors] = useState<Record<string, string>>({});

  const [approveRunId, setApproveRunId] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);

  // Refs so the cycle driver always sees the latest switch without re-subscribing.
  const cycleRunning = useRef(false);
  const stopRequested = useRef(false);
  /** Earliest time this screen may start another automatic cycle: a failing cycle is never retried in a tight loop. */
  const nextAllowed = useRef(0);
  const lastRunSeen = useRef<string | null>(null);
  const liveSyncRef = useRef(true);
  const expandedRef = useRef<string | null>(null);
  useEffect(() => {
    liveSyncRef.current = liveSync;
  }, [liveSync]);
  useEffect(() => {
    expandedRef.current = expandedRun;
  }, [expandedRun]);
  const onRanRef = useRef(onRan);
  useEffect(() => {
    onRanRef.current = onRan;
  }, [onRan]);

  const takeClock = useCallback((iso?: string | null) => {
    if (!iso) return;
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return;
    setServerIso(iso);
    setServerOffset(t - Date.now());
  }, []);

  const loadDetail = useCallback(async (runId: string) => {
    try {
      const { run } = await getFeesDeliveryRun(context, runId);
      setRunDetails((d) => ({ ...d, [runId]: run }));
      setRunErrors((e) => {
        const next = { ...e };
        delete next[runId];
        return next;
      });
    } catch (e) {
      setRunErrors((er) => ({ ...er, [runId]: e instanceof Error ? e.message : 'Could not load this run.' }));
    }
  }, [context]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const h = await getFeesDeliveryHistory(context, 20, 10);
      setHistory(h);
      setHistoryError(null);
      // The latest run is opened by default; the one being read is refreshed so its approval state is current.
      const latest = h.runs?.[0]?.run_id ?? null;
      const target = expandedRef.current ?? latest;
      if (target) {
        setExpandedRun((cur) => cur ?? target);
        void loadDetail(target);
      }
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : 'Could not load the history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [context, loadDetail]);

  /** One channel's own records (the backend filters, so nothing from another channel is fetched). */
  const loadChannel = useCallback(async (channel: 'sms' | 'email' | 'whatsapp') => {
    setChannelLoading(true);
    try {
      const rows = (await getFeesMessageActivity(context, 40, channel)).messages;
      setChannelRows((prev) => ({ ...prev, [channel]: rows }));
      setActivityError(null);
    } catch (e) {
      setActivityError(e instanceof Error ? e.message : 'Could not load the message activity.');
    } finally {
      setChannelLoading(false);
    }
  }, [context]);

  /** On demand only (mount, a finished cycle, an approval, the Refresh button): the backend may ask the SMS provider. */
  const loadMessages = useCallback(async () => {
    setMessagesLoading(true);
    try {
      // The all-channel list feeds Agent 4's own panel; the open tab reloads its own channel alongside it.
      setMessages((await getFeesMessageActivity(context, 40)).messages);
    } catch {
      // Only Agent 4's own list depends on this one; the open tab reports its own error.
    } finally {
      setMessagesLoading(false);
    }
    await loadChannel(activityChannelRef.current);
  }, [context, loadChannel]);

  useEffect(() => {
    activityChannelRef.current = activityChannel;
    // Mount is covered by loadMessages; after that, opening a tab fetches that channel (stale rows stay until it answers).
    if (!tabsMounted.current) {
      tabsMounted.current = true;
      return;
    }
    const t = setTimeout(() => void loadChannel(activityChannel), 0);
    return () => clearTimeout(t);
  }, [activityChannel, loadChannel]);

  const refreshState = useCallback(async () => {
    try {
      const s = await getFeesAgentState(context, null, false);
      const st = s.state ?? s;
      setAuto(st);
      takeClock(s.server_time);
      try {
        setLive(await getFeesRunHistory(context, 30));
      } catch {
        // The agent statuses fall back to the last recorded cycle; the state read above is what matters here.
      }
      // A cycle finished somewhere else (the backend worker, another tab): reload what it recorded.
      if (st.last_run_at && st.last_run_at !== lastRunSeen.current) {
        if (lastRunSeen.current !== null) {
          setOtherRunner(false);
          void loadHistory();
          onRanRef.current?.();
        }
        lastRunSeen.current = st.last_run_at;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the automation state.');
    }
  }, [context, takeClock, loadHistory]);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        setEso((await getFeesEso(context)).eso);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load the agents.');
      }
      try {
        setChannelSettings((await getFeesChannels(context)).settings);
      } catch (e) {
        setChannelError(e instanceof Error ? e.message : 'Could not load the channel settings.');
      }
      await refreshState();
      await loadHistory();
      await loadMessages();
    }, 0);
    return () => clearTimeout(t);
  }, [context, refreshState, loadHistory, loadMessages]);

  // Clock + state poll. The poll is what shows a cycle the backend worker is running.
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => {
      if (liveSyncRef.current) void refreshState();
    }, 3000);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
    };
  }, [refreshState]);

  const specs = useMemo(() => specsFrom(eso), [eso]);
  const total = specs.length || PROTOCOL_STEPS;

  /**
   * One complete sequential cycle, agent after agent, each receiving the previous one's output.
   * "manual" is the one-off "Run Full Sweep Now": same sequence, but it does not switch the loop on and is
   * not an automatic (cancellable) cycle.
   */
  const runCycle = useCallback(async (manual = false) => {
    if (cycleRunning.current) return;
    cycleRunning.current = true;
    stopRequested.current = false;
    if (!manual) nextAllowed.current = Date.now() + 1000 * (auto?.interval_seconds ?? interval);
    setError(null);
    setSuccessNote(null);
    setStartedAt({});
    setDoneAt({});
    setSteps({});
    setHandoffs({});
    setFinal(null);
    setCancelled(false);
    setOtherRunner(false);
    setCycleRunId(null);

    let runId: string | undefined;
    try {
      for (let n = 1; n <= total; n++) {
        if (stopRequested.current) {
          setCancelled(true);
          break;
        }
        setRunning(n);
        setStartedAt((t) => ({ ...t, [n]: Date.now() }));
        setOpen((o) => ({ ...o, [n]: true }));
        try {
          const res = await runFeesPipelineStep(context, n as 1 | 2 | 3 | 4 | 5, manual ? {} : { auto: true }, runId);
          runId = res.run_id;
          setCycleRunId(res.run_id);
          // Only now, with the response in hand, is this agent finished.
          setDoneAt((t) => ({ ...t, [n]: Date.now() }));
          setSteps((s) => ({ ...s, [n]: { result: res.step_result, gate: res.gate ?? null } }));
          setHandoffs((h) => ({ ...h, [n]: res.handoff ?? null }));
          if (res.report_complete) {
            setFinal(res);
            if (n < total) setSuccessNote(`Cycle finished early at Agent ${n}: ${('note' in res ? res.note : null) ?? 'nothing further was needed.'}`);
            break;
          }
        } catch (err) {
          if (err instanceof FeesPipelineError) {
            const d = err.failure?.details;
            if (d?.cycle_in_progress) {
              // Not an error: another runner holds this cycle. The state poll shows its result.
              setOtherRunner(true);
              break;
            }
            if (d?.cancelled || d?.automation_stopped) {
              setCancelled(true);
              break;
            }
            if (d?.step_result) {
              const gate = (d[`gate_${n}` as 'gate_1'] as FeesGate | undefined) ?? null;
              setSteps((s) => ({ ...s, [n]: { result: d.step_result as FeesStepResult, gate, failedReason: err.message } }));
              setDoneAt((t) => ({ ...t, [n]: Date.now() }));
            }
            setError(err.message);
          } else {
            setError(err instanceof Error ? err.message : 'An agent could not run.');
          }
          break; // a failed gate ends this cycle; the next one starts on schedule
        }
      }
    } finally {
      setRunning(null);
      cycleRunning.current = false;
      await refreshState();
      await loadHistory();
      await loadMessages();
      onRanRef.current?.();
    }
  }, [auto, context, interval, loadHistory, loadMessages, refreshState, total]);

  const active = isActive(auto);
  const nextRunMs = parseServerTime(auto?.next_run_at, serverIso);

  // What the approval button is bound to: the run being read, its fingerprint and its enabled channels.
  const approvalTarget = useMemo(() => (approveRunId ? targetFrom(runDetails[approveRunId]) : null), [approveRunId, runDetails]);

  // The driver: while active and a cycle is due (and no approval dialog is open), run it.
  useEffect(() => {
    if (!active || cycleRunning.current || approvalTarget !== null) return;
    if (Date.now() < nextAllowed.current) return;
    const due = nextRunMs === null ? true : nextRunMs <= now + serverOffset;
    if (due) void runCycle(false);
  }, [active, nextRunMs, now, serverOffset, approvalTarget, runCycle]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const started = await startFeesAgentMonitoring(context, interval);
      takeClock(started.server_time);
      setAuto(started.state);
      // The first cycle starts at once; the following ones follow the interval.
      void runCycle(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the automation.');
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    stopRequested.current = true;
    setBusy(true);
    try {
      const stopped = await stopFeesAgentMonitoring(context);
      takeClock(stopped.server_time);
      setAuto(stopped.state);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not stop the automation.');
    } finally {
      setBusy(false);
    }
  };

  const changeInterval = async (seconds: number) => {
    setIntervalSeconds(seconds);
    if (active) {
      try {
        const r = await setFeesAgentInterval(context, seconds);
        setAuto(r.state);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not change the interval.');
      }
    }
  };

  const toggleChannel = (c: string) => {
    setChannelDraft((d) => {
      const base = d ?? channelSettings?.channels ?? [];
      return base.includes(c) ? base.filter((x) => x !== c) : [...base, c];
    });
  };

  const saveChannels = async () => {
    if (!channelDraft) return;
    setChannelBusy(true);
    setChannelError(null);
    try {
      setChannelSettings((await saveFeesChannels(context, channelDraft)).settings);
      setChannelDraft(null);
      setSuccessNote('Channel settings saved. They apply from the next cycle.');
    } catch (e) {
      setChannelError(e instanceof Error ? e.message : 'The channel settings could not be saved.');
    } finally {
      setChannelBusy(false);
    }
  };

  const toggleRun = (runId: string) => {
    const opening = expandedRun !== runId;
    setExpandedRun(opening ? runId : null);
    if (opening) void loadDetail(runId);
  };

  const approve = async () => {
    if (!approvalTarget) return;
    setApproving(true);
    setApproveError(null);
    try {
      const res = await approveFeesDelivery(context, approvalTarget.runId, approvalTarget.fingerprint);
      const runId = approvalTarget.runId;
      setApproveRunId(null);
      setSuccessNote(res.result.message ?? 'Approved. The batch was handed to the providers.');
      await loadDetail(runId);
      await loadHistory();
      await loadMessages();
      onRanRef.current?.();
    } catch (e) {
      const details = e instanceof FeesPipelineError ? e.failure?.details : undefined;
      setApproveError(details?.message ?? (e instanceof Error ? e.message : 'The approval was refused.'));
    } finally {
      setApproving(false);
    }
  };

  const runs = history?.runs ?? [];
  const latestRun = runs[0] ?? null;
  const completedMax = Math.max(0, ...Object.keys(steps).map(Number).filter((n) => steps[n].result.status === 'success'));
  const onScreen = Object.keys(steps).length > 0 || running !== null;

  // Which cycle the backend says is on now (a worker or another tab runs it), else the newest stored one.
  const serverRunning = running === null ? live?.running ?? null : null;
  const cycleOnShow = serverRunning ? serverRunning.pipeline_run_id : live?.steps?.[0]?.pipeline_run_id ?? null;
  const storedStepOf = (n: number): RecordedAgent | null => {
    const s = cycleOnShow ? (live?.steps ?? []).find((x) => x.pipeline_run_id === cycleOnShow && x.step === n) : undefined;
    return s ? { step: s.step, agent: s.agent_name, status: s.status, duration_ms: s.duration_ms, started_at: s.started_at, finished_at: s.finished_at, records_processed: s.records?.processed ?? null, error: s.error } : null;
  };
  const recordedOf = (n: number): RecordedAgent | null => {
    if (onScreen) return null;
    if (live) return storedStepOf(n);
    return latestRun?.agents?.find((a) => a.step === n) ?? null;
  };

  const statusOf = (n: number): Status => {
    if (running === n || serverRunning?.step === n) return 'running';
    const st = steps[n];
    if (st) return st.result.status === 'success' ? 'completed' : 'failed';
    if (final && n > completedMax) return 'skipped';
    const rec = recordedOf(n);
    if (rec) return rec.status === 'success' ? 'completed' : 'failed';
    return 'pending';
  };

  const chipTone = ['bg-indigo-100 text-indigo-800', 'bg-violet-100 text-violet-800', 'bg-emerald-100 text-emerald-800', 'bg-amber-100 text-amber-800', 'bg-sky-100 text-sky-800'];
  const runningStep = running ?? serverRunning?.step ?? null;
  const working = runningStep !== null ? specs.find((a) => a.order === runningStep) ?? null : null;
  const lastDone = Object.keys(doneAt).map(Number).sort((x, y) => y - x)[0];
  const lastDoneSpec = lastDone ? specs.find((a) => a.order === lastDone) ?? null : null;
  const chain = specs.map((a) => a.name).join(' ➔ ');
  const nextIn = nextRunMs !== null ? Math.max(0, Math.round((nextRunMs - (now + serverOffset)) / 1000)) : null;

  const extraFor = (spec: AgentSpec): ReactNode => {
    const r = steps[spec.order]?.result;
    if (!r) return null;
    if (spec.agent_id === DRAFTER_ID) {
      const o = outputOf(r) as FeesAgent3Output;
      return (
        <Section title="Reminder previews (nothing sent; the full preview is under Awaiting approval)">
          <p className="mb-2 text-xs text-slate-600">Enabled channels: <b className="text-slate-800">{(o.enabled_channels ?? []).map(channelLabel).join(', ') || 'none'}</b></p>
          <div className="space-y-2">{(o.channels ?? []).map((c) => <PreviewChannel key={c.channel} ch={c} compact />)}</div>
        </Section>
      );
    }
    if (spec.agent_id === DELIVERY_ID) {
      const o = outputOf(r) as unknown as FeesAgent4Output;
      const mine = (messages ?? []).filter((m) => m.agent?.step === spec.order && m.run_id !== null && m.run_id === cycleRunId);
      return (
        <>
          <Section title="Delivery"><DeliverySummary output={o} /></Section>
          <Section title={`Messages this agent sent in this run (${mine.length})`}>
            {mine.length > 0 ? <MessageTable messages={mine} serverIso={serverIso} showActor={false} />
              : messagesLoading || !messages || running !== null ? <p className="text-xs text-slate-500">The message list loads when the cycle finishes.</p>
              : <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">This agent sent no message in this run{o.awaiting_approval ? ': it is waiting for administrator approval' : o.outcome === 'nothing_to_send' ? ': there was nothing to send' : ''}.</p>}
          </Section>
        </>
      );
    }
    if (spec.agent_id === SUMMARY_ID) return <p className="text-sm leading-6 text-slate-800">{text(outputOf(r).headline)}</p>;
    return null;
  };

  const historyLines = useMemo(() => linesFromHistory(history?.history.student_history ?? []), [history]);

  return (
    <section className="space-y-4">
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {/* Header and primary controls: the Exam & Assessment layout */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="relative mt-1 flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-100">
              <Workflow className="size-6" />
              {active && (
                <span className="absolute -right-1 -top-1 flex size-4">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex size-4 rounded-full bg-emerald-500 ring-2 ring-white" />
                </span>
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">Fees reminder automation</h2>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-semibold ${active ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-slate-200 bg-slate-50 text-slate-600'}`}>
                  <span className={`size-2 rounded-full ${active ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'}`} />
                  {active ? 'Continuous Loop Active' : 'Stopped / Idle'}
                </span>
                {chain && <span className="rounded-md border border-indigo-100 bg-indigo-50/70 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{chain}</span>}
              </div>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">
                The agents read the fee ledger, check who was already reminded, preview a reminder per enabled channel, and stop for an administrator to approve before anything is sent. Nothing is sent without approval; &quot;accepted by the provider&quot; is not &quot;delivered&quot;.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {active ? (
              <button type="button" onClick={() => void stop()} disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 text-xs font-semibold text-amber-900 shadow-sm transition hover:bg-amber-100 disabled:opacity-60">
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Pause className="size-3.5" />}
                Stop Agent
              </button>
            ) : (
              <button type="button" onClick={() => void start()} disabled={busy || specs.length === 0} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm shadow-emerald-200 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5 fill-current" />}
                Start Agent
              </button>
            )}
            <button type="button" onClick={() => void runCycle(true)} disabled={busy || running !== null || specs.length === 0} title="Run every agent once, in order, right now, without switching the loop on. Nothing is sent without approval." className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 disabled:opacity-60">
              <Zap className={`size-3.5 ${running !== null ? 'animate-bounce' : ''}`} />
              {running !== null ? 'Evaluating…' : 'Run Full Sweep Now'}
            </button>
            <button type="button" onClick={() => { void refreshState(); void loadHistory(); }} title="Refresh current state" className="flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900">
              <RefreshCw className="size-3.5" />
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
            <div className="flex-1"><strong className="font-semibold">Operation Notice: </strong>{error}</div>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss" className="text-red-600 hover:text-red-900">×</button>
          </div>
        )}
        {successNote && !error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <div className="flex-1">{successNote}</div>
            <button type="button" onClick={() => setSuccessNote(null)} aria-label="Dismiss" className="text-emerald-600 hover:text-emerald-900">×</button>
          </div>
        )}

        {/* Agent collaboration bar: every chip is that agent's live status */}
        <div className="space-y-3 rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/60 via-purple-50/40 to-slate-50/60 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Bot className="mt-0.5 size-5 shrink-0 text-indigo-600" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-900">Agent Collaboration Pipeline:</span>
                  {specs.map((a, i) => {
                    const st = statusOf(a.order);
                    return (
                      <span key={a.agent_id} className="inline-flex items-center gap-2">
                        <span title={`${a.name}: ${STATUS_STYLE[st].label}`} className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${st === 'failed' ? 'bg-red-100 text-red-800' : chipTone[i % chipTone.length]} ${st === 'running' ? 'ring-2 ring-amber-400' : ''} ${st === 'pending' || st === 'skipped' ? 'opacity-70' : ''}`}>
                          {st === 'running' ? <Loader2 className="size-3 animate-spin" /> : st === 'completed' ? <CheckCircle2 className="size-3" /> : st === 'failed' ? <XCircle className="size-3" /> : <Bot className="size-3" />}
                          Agent {a.order}: {a.name} · {STATUS_STYLE[st].label}
                        </span>
                        {i < specs.length - 1 && <ArrowRight className="size-3.5 text-indigo-400" />}
                      </span>
                    );
                  })}
                  {specs.length === 0 && <span className="text-xs text-slate-500">Loading the agents…</span>}
                </div>
                <p className="mt-1 text-[11px] leading-normal text-slate-600">
                  Start once: the agents run one after another, each receiving the previous agent&apos;s output, and the loop repeats until Stop is pressed.{!onScreen && latestRun ? ' Chips show the last recorded cycle.' : ''}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 shadow-xs">
                <span className="text-xs font-semibold text-slate-700">Autonomous Monitoring:</span>
                <button type="button" onClick={() => void (active ? stop() : start())} disabled={busy || specs.length === 0} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition ${active ? 'bg-emerald-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                  {active ? <><CheckCheck className="size-3.5" /> ON (Active Loop)</> : <><Pause className="size-3.5" /> OFF (Idle)</>}
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-600">Cycle:</span>
                <select value={active && auto?.interval_seconds ? auto.interval_seconds : interval} onChange={(e) => void changeInterval(Number(e.target.value))} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none">
                  {INTERVALS.map((i) => <option key={i.seconds} value={i.seconds}>{i.label}</option>)}
                  {active && auto?.interval_seconds && !INTERVALS.some((i) => i.seconds === auto.interval_seconds) && <option value={auto.interval_seconds}>every {auto.interval_seconds} s</option>}
                </select>
              </div>
              <label className="flex cursor-pointer select-none items-center gap-1.5 text-[11px] text-slate-600">
                <input type="checkbox" checked={liveSync} onChange={(e) => setLiveSync(e.target.checked)} className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                <span>Live Sync</span>
              </label>
            </div>
          </div>

          {/* Who is working right now, on what, and the handoff that just happened */}
          <div className="rounded-lg border border-slate-200 bg-white/80 px-3 py-2.5 text-xs text-slate-700">
            {working ? (
              <div className="flex items-start gap-2">
                <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-amber-600" />
                <div>
                  <p><b>Agent {working.order}: {working.name}</b> is working{startedAt[working.order] ? ` · ${Math.max(0, Math.round((now - startedAt[working.order]) / 1000))}s` : serverRunning ? ' · running on the server' : ''}</p>
                  <p className="mt-0.5 text-slate-600">Task: {working.tasks[0] ?? working.purpose}</p>
                  {working.tables.length > 0 && <p className="mt-0.5 text-slate-500">Reading: {working.tables.join(', ')}</p>}
                </div>
              </div>
            ) : lastDoneSpec ? (
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <div>
                  <p><b>Agent {lastDoneSpec.order}: {lastDoneSpec.name}</b> {steps[lastDoneSpec.order]?.result.status === 'failed' ? 'stopped at its gate' : 'completed'} at {clockAt(steps[lastDoneSpec.order]?.result.finished_at, serverIso) !== '—' ? clockAt(steps[lastDoneSpec.order]?.result.finished_at, serverIso) : new Date(doneAt[lastDone]).toLocaleTimeString()}{steps[lastDoneSpec.order] ? ` · ${steps[lastDoneSpec.order].result.duration_ms} ms` : ''}</p>
                  {handoffs[lastDoneSpec.order] ? (
                    <p className="mt-0.5 text-slate-600"><b className={handoffs[lastDoneSpec.order]!.valid ? 'text-emerald-700' : 'text-red-700'}>{handoffs[lastDoneSpec.order]!.valid ? 'Handed to' : 'Handoff rejected for'} Agent {lastDoneSpec.order + 1}:</b> {handoffs[lastDoneSpec.order]!.message ?? handoffs[lastDoneSpec.order]!.error}</p>
                  ) : final ? (
                    <p className="mt-0.5 text-slate-600">Last agent in the sequence: the cycle is complete.</p>
                  ) : null}
                </div>
              </div>
            ) : otherRunner ? (
              <p className="flex items-center gap-2"><Loader2 className="size-4 animate-spin text-amber-600" /> Another runner (another tab or the backend worker) is running this cycle. Its result appears here when it completes.</p>
            ) : active ? (
              <p className="flex items-center gap-2"><Clock className="size-4 text-slate-400" /> {nextIn === null ? 'Waiting for the next cycle.' : nextIn <= 0 ? 'The next cycle is starting now.' : `Waiting: the next cycle starts in ${Math.floor(nextIn / 60)}m ${nextIn % 60}s.`}</p>
            ) : (
              <p className="flex items-center gap-2"><Clock className="size-4 text-slate-400" /> Idle. Press <b>Start Agent</b> once and every agent runs in order, then repeats until you press Stop.</p>
            )}
          </div>
        </div>

        {auto && (
          <dl className="grid gap-x-6 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600 sm:grid-cols-3">
            <div><dt className="inline font-semibold text-slate-700">Cycle interval: </dt><dd className="inline">{auto.interval_seconds ? `${auto.interval_seconds} s` : '—'}</dd></div>
            <div><dt className="inline font-semibold text-slate-700">Last cycle: </dt><dd className="inline">{auto.last_run_at ? `${human(auto.last_run_status)} · ${whenAt(auto.last_run_at, serverIso)}` : 'none yet'}</dd></div>
            <div><dt className="inline font-semibold text-slate-700">{active ? 'Next cycle: ' : 'Loop: '}</dt><dd className="inline">{active ? (running !== null || serverRunning ? 'in progress' : nextIn === null ? '—' : nextIn <= 0 ? 'starting now' : `in ${Math.floor(nextIn / 60)}m ${nextIn % 60}s`) : 'stopped'}</dd></div>
          </dl>
        )}
        {cancelled && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">Automation was stopped; the cycle in progress was cancelled before the next agent.</p>}
      </div>

      <ChannelSettingsPanel settings={channelSettings} draft={channelDraft} busy={channelBusy} error={channelError} onToggle={toggleChannel} onSave={() => void saveChannels()} />

      {specs.length === 0 && !error && (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading the agents…</div>
      )}

      <div>
        {specs.map((spec, i) => (
          <div key={spec.agent_id}>
            <AgentPanel
              spec={spec}
              status={statusOf(spec.order)}
              step={steps[spec.order] ?? null}
              recorded={recordedOf(spec.order)}
              open={open[spec.order] ?? statusOf(spec.order) === 'running'}
              onToggle={() => setOpen((o) => ({ ...o, [spec.order]: !o[spec.order] }))}
              receivedFrom={i > 0 ? { name: specs[i - 1].name, handoff: handoffs[specs[i - 1].order] ?? null } : null}
              passedOn={handoffs[spec.order] ?? null}
              extra={extraFor(spec)}
              serverIso={serverIso}
            />
            {specs[i + 1] && <Handoff handoff={handoffs[spec.order]} />}
          </div>
        ))}
      </div>

      {/* Final cycle summary of the latest run */}
      {latestRun && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900">Latest cycle · {whenAt(latestRun.at, serverIso)}</h3>
            <OutcomeBadge outcome={latestRun.outcome} />
            {latestRun.awaiting_approval && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Awaiting approval: nothing sent</span>}
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-800">{text(latestRun.headline)}</p>
        </div>
      )}

      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white px-5 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><History className="h-4 w-4 text-indigo-500" /> Runs</h3>
          <button type="button" onClick={() => void loadHistory()} disabled={historyLoading} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">
            <RefreshCw className={`size-3.5 ${historyLoading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
        {historyError && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{historyError}</p>}
        {!history && !historyError && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading runs…</p>}
        {history && (
          <>
            <RunsTable
              runs={runs}
              expanded={expandedRun}
              onToggle={toggleRun}
              serverIso={serverIso}
              renderDetail={(run) => (
                <RunDetail run={run} detail={runDetails[run.run_id]} error={runErrors[run.run_id]} serverIso={serverIso} approving={approving && approveRunId === run.run_id} onAsk={(id) => { setApproveError(null); setApproveRunId(id); }} />
              )}
            />
            <Section title={`Recent student-wise reminders (${historyLines.length})`}>
              {history.history.rule && <p className="mb-2 text-[11px] leading-5 text-slate-500">{history.history.rule}</p>}
              <StudentTable lines={historyLines} serverIso={serverIso} empty="No reminder has been recorded for any student yet." />
            </Section>
          </>
        )}
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white px-5 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><MessageSquare className="h-4 w-4 text-indigo-500" /> Message activity</h3>
          <button type="button" onClick={() => void loadMessages()} disabled={messagesLoading || channelLoading} title="Reads the providers' own status, so it is refreshed on demand" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">
            <RefreshCw className={`size-3.5 ${messagesLoading || channelLoading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div role="tablist" aria-label="Message channel" className="flex gap-1 rounded-xl bg-slate-100 p-1 sm:w-fit">
          {([['sms', 'SMS'], ['email', 'Email'], ['whatsapp', 'WhatsApp']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activityChannel === key}
              onClick={() => setActivityChannel(key)}
              className={`flex-1 rounded-lg px-4 py-1.5 text-xs font-semibold transition sm:flex-none ${activityChannel === key ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {activityError && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{activityError}</p>}
        {!channelRows[activityChannel] && !activityError && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading {activityChannel === 'sms' ? 'SMS' : activityChannel === 'email' ? 'Email' : 'WhatsApp'} messages…</p>}
        {channelRows[activityChannel] && (() => {
          const rows = channelRows[activityChannel] ?? [];
          return (
            <>
              <p className="text-xs text-slate-600">
                Showing <b>{rows.length}</b> · accepted by provider <b>{rows.filter((m) => m.sent_status === 'accepted').length}</b> · failed <b>{rows.filter((m) => m.sent_status === 'failed').length}</b>
                {activityChannel === 'email' ? null : <> · delivery confirmed <b>{rows.filter((m) => m.delivery?.state === 'delivered').length}</b></>}
                {activityChannel === 'whatsapp' ? <> · read confirmed <b>{rows.filter((m) => m.read?.state === 'read').length}</b></> : null}
                <span className="text-slate-400">
                  {activityChannel === 'email'
                    ? ' (counted from the rows loaded). Email servers report neither delivery nor reads, so those columns say Not supported.'
                    : activityChannel === 'sms'
                      ? ' (counted from the rows loaded). Delivery comes from the SMS gateway\'s own report; SMS has no read receipts.'
                      : ' (counted from the rows loaded). Delivery and read come only from WhatsApp\'s own callbacks to this system.'}
                </span>
              </p>
              {rows.length === 0
                ? <p className="text-xs text-slate-500">No {activityChannel === 'sms' ? 'SMS' : activityChannel === 'email' ? 'email' : 'WhatsApp'} message has been sent yet.</p>
                : <MessageTable messages={rows} serverIso={serverIso} showActor />}
            </>
          );
        })()}
      </div>

      {approveRunId && approvalTarget && (
        <ApproveDialog target={approvalTarget} error={approveError} busy={approving} onCancel={() => setApproveRunId(null)} onConfirm={() => void approve()} />
      )}
    </section>
  );
}
