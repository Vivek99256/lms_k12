'use client';

/**
 * Give the agent work in everyday words. It plans, reads your school's data, asks when something is missing, waits for a
 * yes before any change, has its answer checked, and shows the records it used. Administrators only (the server checks).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  BookOpen, Bus, CalendarCheck, Check, ClipboardList, Download, IndianRupee, Loader2, MessageSquare, Pause, Plus,
  Search, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { readAiSession } from '@/lib/ai/session';
import { listAgentTools, startAgentTask, stepAgentTask, type AgentTask, type AgentTool } from '@/lib/intelligence/agent-task';
import type { IntelligenceContext } from '@/lib/intelligence/client';

const EXAMPLES = [
  { title: 'Attendance', icon: CalendarCheck, asks: ['Show today’s attendance by class and list the classes with the most absent students', 'Which students were absent most often this month, and what should the class teacher do?'] },
  { title: 'Fees', icon: IndianRupee, asks: ['Who has the highest pending fees? Show class-wise totals', 'Prepare fee reminders for overdue students and wait for my permission before sending'] },
  { title: 'Admissions', icon: Users, asks: ['Show new admission enquiries that have not been followed up', 'Summarise admissions this year and say where students drop off'] },
  { title: 'Exams', icon: ClipboardList, asks: ['Which class and subject performed weakest in the last exam?', 'List students who need extra help, with the reason'] },
  { title: 'Communication', icon: MessageSquare, asks: ['Draft a message to parents of students absent today and wait for my permission', 'Show recent complaints that are still open'] },
  { title: 'Transport and library', icon: Bus, asks: ['Show bus routes with the number of students on each', 'List library books that are overdue, oldest first'] },
];

const STAGES = ['Understand', 'Work on your data', 'Your permission', 'Result'];

function stageOf(task: AgentTask) {
  if (task.status === 'done' || task.status === 'cannot') return 3;
  if (task.status === 'needs_approval') return 2;
  return task.log.length ? 1 : 0;
}

/** A spreadsheet must not read a cell as a formula. */
function toCsv(columns: string[], rows: string[][]) {
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  return [columns, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

/** Headings, bullets and bold from the answer, without rendering any HTML. */
function Answer({ text }: { text: string }) {
  const bold = (line: string) => line.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-foreground">
      {text.split('\n').map((line, i) => {
        const heading = line.match(/^#{1,4}\s+(.*)/);
        const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
        if (heading) return <p key={i} className="pt-2 font-semibold">{bold(heading[1])}</p>;
        if (bullet) return <p key={i} className="flex gap-2 pl-2"><span className="text-muted-foreground">•</span><span>{bold(bullet[1])}</span></p>;
        return line.trim() ? <p key={i}>{bold(line)}</p> : null;
      })}
    </div>
  );
}

function RecordTable({ table }: { table: AgentTask['tables'][number] }) {
  const [filter, setFilter] = useState('');
  const rows = table.rows.filter((r) => r.join(' ').toLowerCase().includes(filter.toLowerCase()));
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(table.columns, rows)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${table.title.replace(/[^a-z0-9]+/gi, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-sm font-semibold text-foreground">{table.title} <Badge variant="secondary">{table.total}</Badge></h3>
        <div className="relative">
          <Search className="absolute left-2 top-2 size-4 text-muted-foreground" />
          <Input className="w-48 pl-8" placeholder="Filter rows" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter rows" />
        </div>
        <Button variant="outline" onClick={download}><Download /> CSV</Button>
      </div>
      <div className="mt-3 max-h-96 overflow-auto rounded-lg border border-border">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-muted">
            <tr>{table.columns.map((c) => <th key={c} className="px-3 py-2 font-medium">{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => <tr key={i} className="border-t border-border">{r.map((cell, j) => <td key={j} className="px-3 py-1.5">{cell}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      {table.total > table.rows.length && <p className="mt-1 text-xs text-muted-foreground">The first {table.rows.length} of {table.total} are shown.</p>}
    </section>
  );
}

export default function AiTasksPage() {
  const auth = useAuth();
  const [requirement, setRequirement] = useState('');
  const [task, setTask] = useState<AgentTask | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [error, setError] = useState('');
  const [reply, setReply] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const [tools, setTools] = useState<AgentTool[] | null>(null);
  const [toolsError, setToolsError] = useState('');
  const running = useRef(false);

  const context = useMemo<IntelligenceContext>(() => {
    const session = readAiSession();
    return {
      token: session?.token ?? null,
      baseUrl: session?.baseUrl ?? null,
      instituteId: session?.instituteId || auth?.menuContext?.sub_institute_id || null,
      academicYear: (auth?.academicYears?.[0] as { syear?: string | number } | undefined)?.syear ?? null,
    };
  }, [auth?.menuContext?.sub_institute_id, auth?.academicYears]);

  // Only the words of earlier requests are kept, on this computer; never any school record.
  const recentKey = `ai-tasks-recent:${context.instituteId ?? ''}`;
  const stored = useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem(recentKey) ?? '[]',
    () => '[]',
  );
  const recent = useMemo<string[]>(() => {
    try {
      const list = JSON.parse(stored);
      return Array.isArray(list) ? list.filter((r) => typeof r === 'string') : [];
    } catch {
      return [];
    }
  }, [stored]);

  useEffect(() => {
    if (!context.token) return;
    listAgentTools(context).then((t) => { setTools(t); setToolsError(''); }).catch((e: Error) => setToolsError(e.message));
  }, [context]);

  // One request at a time, so a double click cannot send the same step twice.
  const act = useCallback(async (work: () => Promise<AgentTask>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      setTask(await work());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  // A working task is moved on by itself. An error or "Stop" ends the loop until the person restarts it.
  useEffect(() => {
    if (!task || task.status !== 'working' || error || stopped) return;
    const next = setTimeout(() => void act(() => stepAgentTask(context, task.id, 'continue')), 0);
    return () => clearTimeout(next);
  }, [task, error, stopped, context, act]);

  const start = (text: string) => {
    const words = text.trim();
    if (!words || running.current) return;
    setRequirement(words);
    setTask(null);
    setWrong(null);
    setStopped(false);
    localStorage.setItem(recentKey, JSON.stringify([words, ...recent.filter((r) => r !== words)].slice(0, 6)));
    void act(() => startAgentTask(context, words));
  };
  const step = (name: 'answer' | 'decide' | 'resume' | 'feedback', body: Record<string, unknown> = {}) =>
    task && void act(() => stepAgentTask(context, task.id, name, body));
  const reset = () => { setTask(null); setRequirement(''); setError(''); setWrong(null); };
  const finished = task?.status === 'done' || task?.status === 'cannot';
  const card = 'rounded-xl border border-border bg-card p-4 text-sm';
  const changing = tools?.filter((t) => t.writes) ?? [];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-foreground"><Sparkles className="size-6 text-primary" /> AI tasks</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Give the agent work in your own words. It reads your school’s data, does the steps, and asks before it changes anything.
          </p>
        </div>
        {task && <Button variant="outline" onClick={reset} disabled={busy}><Plus /> New task</Button>}
      </header>

      <form className="rounded-xl border border-border bg-card p-4 shadow-sm" onSubmit={(e) => { e.preventDefault(); start(requirement); }}>
        <textarea
          value={requirement}
          onChange={(e) => setRequirement(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); start(requirement); } }}
          rows={3}
          maxLength={3000}
          aria-label="What do you need?"
          placeholder="For example: find students with low attendance and pending fees, and draft a note to their parents"
          className="w-full resize-none bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <p className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-4 text-emerald-600" /> Nothing is changed or sent without your yes.</p>
          <Button type="submit" size="lg" disabled={busy || !requirement.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Start work</Button>
        </div>
      </form>

      {!task && !busy && (
        <>
          <section>
            <h2 className="text-sm font-semibold text-foreground">Try one of these</h2>
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {EXAMPLES.map(({ title, icon: Icon, asks }) => (
                <div key={title} className={card}>
                  <p className="flex items-center gap-2 font-medium text-foreground"><Icon className="size-4 text-primary" /> {title}</p>
                  {asks.map((a) => (
                    <button key={a} type="button" onClick={() => start(a)} className="mt-2 block w-full rounded-lg border border-border p-2 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                      {a}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </section>

          {recent.length > 0 && (
            <section className={card}>
              <h2 className="font-semibold text-foreground">You asked before</h2>
              {recent.map((r) => <button key={r} type="button" onClick={() => setRequirement(r)} className="mt-1 block w-full truncate text-left text-muted-foreground hover:text-foreground">{r}</button>)}
            </section>
          )}

          <details className={card}>
            <summary className="cursor-pointer font-semibold text-foreground">
              <BookOpen className="mr-2 inline size-4" />
              {tools ? `What the agent can use: ${tools.length} tools (${changing.length} can change data, each needs your yes)` : toolsError ? `The tool list could not be loaded: ${toolsError}` : 'Loading what the agent can use…'}
            </summary>
            <ul className="mt-3 grid max-h-80 gap-1 overflow-auto text-xs sm:grid-cols-2">
              {tools?.map((t) => (
                <li key={t.name} title={t.description} className="flex items-center gap-2 truncate text-muted-foreground">
                  {t.writes && <Badge variant="outline">changes</Badge>} <span className="truncate">{t.name}</span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          {error}
          {task && <button type="button" onClick={() => setError('')} className="ml-2 underline">Try again</button>}
        </div>
      )}

      {task && (
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STAGES.map((name, i) => (
            <li key={name} className={`rounded-lg border px-3 py-2 text-xs font-medium ${i <= stageOf(task) ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground'}`}>
              {i + 1}. {name}
            </li>
          ))}
        </ol>
      )}

      {(busy || (task && task.log.length > 0)) && (
        <section className={card}>
          <h2 className="font-semibold text-foreground">What the agent is doing</h2>
          <ul className="mt-2 space-y-1.5">
            {task?.log.map((l, i) => (
              <li key={i} className="flex gap-2 text-muted-foreground">
                {l.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 size-4 shrink-0 text-red-600" />} {l.text}
              </li>
            ))}
          </ul>
          {busy && <p className="mt-2 flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Working…</p>}
          {task?.status === 'working' && !stopped && <Button variant="outline" className="mt-3" onClick={() => setStopped(true)}><Pause /> Stop</Button>}
          {task?.status === 'working' && stopped && <Button variant="outline" className="mt-3" onClick={() => setStopped(false)}>Carry on</Button>}
        </section>
      )}

      {task?.status === 'need_info' && (
        <form className={`${card} space-y-2`} onSubmit={(e) => { e.preventDefault(); step('answer', { answer: reply.trim() }); setReply(''); }}>
          <p className="font-semibold text-foreground">The agent needs to know</p>
          {task.questions.map((q) => <p key={q} className="text-foreground">{q}</p>)}
          <div className="flex gap-2">
            <Input value={reply} onChange={(e) => setReply(e.target.value)} aria-label="Your answer" />
            <Button type="submit" disabled={busy || !reply.trim()}>Send</Button>
          </div>
        </form>
      )}

      {task?.status === 'needs_approval' && task.pending && (
        <section className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="flex items-center gap-1.5 text-base font-semibold"><ShieldCheck className="size-5" /> Permission needed</p>
          <p className="mt-1">{task.pending.say}</p>
          <dl className="mt-3 space-y-1 rounded-lg bg-white/60 p-3 text-xs">
            <div className="flex gap-2"><dt className="font-medium">Action:</dt><dd className="break-all">{task.pending.tool}</dd></div>
            {Object.entries(task.pending.values).map(([k, v]) => (
              <div key={k} className="flex gap-2"><dt className="font-medium">{k}:</dt><dd className="whitespace-pre-wrap break-all">{typeof v === 'object' ? JSON.stringify(v, null, 1) : String(v)}</dd></div>
            ))}
          </dl>
          {task.pending.preview != null && <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white/60 p-3 text-xs">{JSON.stringify(task.pending.preview, null, 2)}</pre>}
          <div className="mt-3 flex gap-2">
            <Button size="lg" disabled={busy} onClick={() => step('decide', { key: task.pending!.key, approve: true })}>Yes, do it</Button>
            <Button size="lg" variant="outline" disabled={busy} onClick={() => step('decide', { key: task.pending!.key, approve: false })}>No</Button>
          </div>
        </section>
      )}

      {task && finished && (
        <section className={`rounded-xl border p-5 ${task.status === 'done' ? 'border-emerald-200 bg-card' : 'border-red-200 bg-red-50'}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-base font-semibold text-foreground">{task.status === 'done' ? 'Result' : 'This could not be done'}</h2>
            {task.check && <Badge variant={task.check.ok ? 'secondary' : 'destructive'}>{task.check.ok ? 'Checked by a second agent' : 'The check has doubts'}</Badge>}
            <Button variant="outline" onClick={() => void navigator.clipboard.writeText(task.answer)}>Copy</Button>
          </div>
          <div className="mt-3"><Answer text={task.answer} /></div>
          {task.check && !task.check.ok && <p className="mt-2 text-sm text-amber-700">{task.check.problems.join(' ')}</p>}
          {task.changed > 0 && <p className="mt-2 text-xs">{task.changed} change(s) made{task.verified ? ' and checked.' : '. Please check them on the screen.'}</p>}
          {task.usage && <p className="mt-2 text-xs text-muted-foreground">{task.usage.seconds}s of AI time · {task.usage.ai_calls} AI calls · about {task.usage.about_tokens.toLocaleString()} tokens</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
            {task.feedback?.right ? (
              <p className="text-muted-foreground">Marked as right.</p>
            ) : (
              <>
                <span>Is this right?</span>
                <Button variant="outline" disabled={busy} onClick={() => step('feedback', { right: true })}>Yes</Button>
                <Button variant="outline" disabled={busy} onClick={() => setWrong('')}>No</Button>
              </>
            )}
            {wrong !== null && (
              <div className="flex w-full gap-2">
                <Input placeholder="What was wrong?" value={wrong} onChange={(e) => setWrong(e.target.value)} />
                <Button disabled={busy || !wrong.trim()} onClick={() => { step('feedback', { right: false, note: wrong }); setWrong(null); }}>Fix it</Button>
              </div>
            )}
          </div>
        </section>
      )}

      {task?.status === 'paused' && <Button disabled={busy} onClick={() => step('resume')}>Continue</Button>}

      {task && task.status !== 'working' && task.tables.map((t) => <RecordTable key={`${t.source}-${t.title}`} table={t} />)}
    </main>
  );
}
