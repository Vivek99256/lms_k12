'use client';

import { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Eye, FileText, Lightbulb, Pencil, RotateCcw, Sparkles, TriangleAlert, Wand2, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  WARNING_TITLE,
  mergeWarningPatches,
  warningAcceptPatch,
  warningTab,
  type CurricularGoal,
  type CurriculumData,
  type ValidationWarning,
  type WarningCode,
  type WarningPatch,
} from '@/lib/documents/curriculum-data';
import type { CurriculumReviewPatch } from '@/app/documents/_lib/idms-api';

interface Props {
  validation: CurriculumData['validation'];
  goals: CurricularGoal[];
  busy: boolean;
  /** Resolves to null once saved, else the reason it was not. */
  onSave: (patch: CurriculumReviewPatch, okMessage?: string) => Promise<string | null>;
  onLocate: (tab: 'goals' | 'competencies' | 'outcomes', recordKey: string) => void;
  onOpenPage: (page: number | null) => void;
  /** Optional AI rewrite of one statement; resolves to the proposed text or a message why there is none. */
  onAskAi: (recordKey: string) => Promise<{ text?: string; message: string }>;
}

const SAVED = 'Correction added to the review draft. The record still needs your approval.';

/**
 * Every warning with the actions to resolve it here: view the record or its PDF evidence, see a suggested correction
 * beside the original, edit by hand, accept it, or dismiss it with a remark. Accepting changes only the review draft: it
 * never approves a record or stores anything, and the warnings are recomputed after each save.
 */
export function CurriculumValidationWarnings({ validation, goals, busy, onSave, onLocate, onOpenPage, onAskAi }: Props) {
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState(false);
  const warnings = useMemo(() => validation.warnings ?? [], [validation.warnings]);
  const dismissed = useMemo(() => warnings.filter((w) => w.dismissed), [warnings]);
  const active = useMemo(() => warnings.filter((w) => !w.dismissed), [warnings]);
  const counts = validation.warning_counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const fixable = active.filter((w) => warningAcceptPatch(w) !== null);
  if (total === 0 && dismissed.length === 0) return null;

  const groups = new Map<WarningCode, ValidationWarning[]>();
  for (const w of active) groups.set(w.code, [...(groups.get(w.code) ?? []), w]);

  return (
    <section className="rounded border border-amber-300 bg-amber-50 text-xs text-amber-900" aria-label="Review warnings">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        <TriangleAlert className="size-4" aria-hidden="true" />
        <span>{total} {total === 1 ? 'warning' : 'warnings'} to check before approving{dismissed.length > 0 ? `, ${dismissed.length} dismissed with a remark` : ''}</span>
        <span className="font-normal text-amber-800">Warnings do not block approval. Resolve them here or leave a remark.</span>
      </button>
      {/* Hidden, not unmounted, so a card's open panel, typed text and remark survive collapsing and revalidation. */}
      {(
        <div hidden={!open} className="space-y-3 border-t border-amber-200 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={busy || fixable.length === 0} onClick={() => setBulk(!bulk)}>
              <Wand2 className="size-3.5" /> Suggest fixes ({fixable.length})
            </Button>
            <span className="text-amber-800">Corrections go into the review draft only. Nothing is approved or stored until you approve and apply it.</span>
          </div>
          {bulk && <BulkPreview warnings={fixable} busy={busy} onClose={() => setBulk(false)} onAccept={(picked) =>
            onSave(mergeWarningPatches(picked.map((w) => warningAcceptPatch(w))) as CurriculumReviewPatch, `${picked.length} ${picked.length === 1 ? 'correction was' : 'corrections were'} added to the review draft. The records still need your approval.`)} />}
          {[...groups.entries()].map(([code, rows]) => (
            <div key={code}>
              <h3 className="font-semibold">{WARNING_TITLE[code] ?? code} ({rows.length})</h3>
              <ul className="mt-1 max-h-96 space-y-2 overflow-y-auto">
                {rows.map((w) => (
                  <WarningCard key={w.id} w={w} goals={goals} busy={busy} onSave={onSave} onLocate={onLocate} onOpenPage={onOpenPage} onAskAi={onAskAi} />
                ))}
              </ul>
            </div>
          ))}
          {dismissed.length > 0 && (
            <div>
              <h3 className="font-semibold">Dismissed with a remark ({dismissed.length})</h3>
              <ul className="mt-1 space-y-1">
                {dismissed.map((w) => (
                  <DismissedRow key={w.id} w={w} busy={busy} onSave={onSave} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function DismissedRow({ w, busy, onSave }: { w: ValidationWarning; busy: boolean; onSave: Props['onSave'] }) {
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <li className="flex flex-wrap items-start gap-2 rounded bg-white/70 px-2 py-1">
      <span className="min-w-0 flex-1"><span className="font-mono">{w.label || w.key}</span> {w.message} <span className="text-amber-800">Remark: {w.dismissed?.remark}</span>{err && <span className="block text-red-700" role="alert">{err}</span>}</span>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => { setSaving(true); setErr(null); void onSave({ dismissed_warnings: { [w.id]: null } }, 'The warning is open again.').then((e) => { setSaving(false); setErr(e); }); }}><RotateCcw className="size-3.5" /> {saving ? 'Reopening' : 'Reopen'}</Button>
    </li>
  );
}

function BulkPreview({ warnings, busy, onClose, onAccept }: { warnings: ValidationWarning[]; busy: boolean; onClose: () => void; onAccept: (picked: ValidationWarning[]) => Promise<string | null> }) {
  const [err, setErr] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const picked = warnings.filter((w) => !skipped.has(w.id));
  return (
    <div className="space-y-2 rounded border border-amber-200 bg-white p-2" role="region" aria-label="Suggested fixes preview">
      <p className="font-medium">Preview of suggested fixes. Untick any you do not want.</p>
      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {warnings.map((w) => (
          <li key={w.id} className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5" aria-label={`Accept the fix for ${w.label || w.key}`} checked={!skipped.has(w.id)}
              onChange={() => setSkipped((s) => { const n = new Set(s); if (n.has(w.id)) n.delete(w.id); else n.add(w.id); return n; })} />
            <span className="min-w-0 flex-1"><span className="font-mono">{w.label || w.key}</span> <SuggestionSummary w={w} /></span>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || picked.length === 0} onClick={() => { setErr(null); void onAccept(picked).then((e) => { if (e) setErr(e); else onClose(); }); }}><Check className="size-3.5" /> Accept selected ({picked.length})</Button>
        <Button size="sm" variant="outline" onClick={onClose}>Close preview</Button>
      </div>
      {err && <p className="text-red-700" role="alert">{err}</p>}
    </div>
  );
}

function SuggestionSummary({ w }: { w: ValidationWarning }) {
  const s = w.suggestion;
  if (!s) return null;
  if (s.kind === 'text') return <span><span className="text-slate-500 line-through">{s.original}</span> {'->'} <span className="text-slate-900">{s.suggested}</span></span>;
  if (s.kind === 'link') return <span>link to competency <span className="font-mono">{s.competency_code}</span></span>;
  return <span>{s.current_goal ? <>move from <span className="font-mono">{s.current_goal}</span> to </> : 'map to '}<span className="font-mono">{s.suggested_goal}</span></span>;
}

interface CardProps {
  w: ValidationWarning;
  goals: CurricularGoal[];
  busy: boolean;
  onSave: Props['onSave'];
  onLocate: Props['onLocate'];
  onOpenPage: Props['onOpenPage'];
  onAskAi: Props['onAskAi'];
}

function WarningCard({ w, goals, busy, onSave, onLocate, onOpenPage, onAskAi }: CardProps) {
  const [panel, setPanel] = useState<'' | 'source' | 'suggest' | 'edit' | 'dismiss'>('');
  const [text, setText] = useState('');
  // The goal chosen for this warning's outcome (from an alternative or the list) and not yet saved.
  const [goal, setGoal] = useState('');
  const [remark, setRemark] = useState('');
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  // Saving and its error belong to this card alone; the shared busy flag only stops two saves overlapping.
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const retry = useRef<(() => void) | null>(null);
  const run = async (patch: WarningPatch | CurriculumReviewPatch | null, okMessage: string): Promise<boolean> => {
    if (!patch) return false;
    retry.current = () => void run(patch, okMessage);
    setSaving(true);
    setErr(null);
    const e = await onSave(patch as CurriculumReviewPatch, okMessage);
    setSaving(false);
    if (e) setErr(e);
    return e === null;
  };
  const onAccept = (override?: { text?: string; goal?: string }) => run(warningAcceptPatch(w, override), SAVED);
  const s = w.suggestion;
  const toggle = (p: typeof panel) => setPanel(panel === p ? '' : p);
  const isText = w.code === 'incomplete_statement';
  const isMapping = w.code === 'weak_mapping' || w.code === 'unsupported_mapping' || w.code === 'outcome_without_goal';
  const original = s?.kind === 'text' ? s.original : w.description;

  const askAi = async () => {
    setAiBusy(true);
    setAiNote(null);
    try {
      const r = await onAskAi(w.record_key);
      if (r.text) { setText(r.text); setPanel('edit'); }
      setAiNote(r.message);
    } catch (e) {
      setAiNote(e instanceof Error ? e.message : 'The AI rewrite is not available.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <li className="space-y-2 rounded bg-white/80 px-2 py-2" data-warning-id={w.id}>
      <p><span className="font-mono">{w.label || w.key}</span> {w.message}</p>
      {original && <p className="text-slate-700">{original}</p>}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Actions for ${w.label || w.key}`}>
        <Button size="sm" variant="outline" onClick={() => onLocate(warningTab(w), w.record_key)}><Eye className="size-3.5" /> View record</Button>
        <Button size="sm" variant="outline" onClick={() => toggle('source')}><FileText className="size-3.5" /> View PDF source</Button>
        {s && <Button size="sm" variant="outline" onClick={() => toggle('suggest')}><Lightbulb className="size-3.5" /> Suggest correction</Button>}
        {(isText || isMapping) && <Button size="sm" variant="outline" onClick={() => { setText(original); setPanel('edit'); }}><Pencil className="size-3.5" /> Edit manually</Button>}
        {s && <Button size="sm" disabled={busy || saving || !hasPatch(w, goal || undefined)} onClick={() => void onAccept(goal ? { goal } : undefined)}><Check className="size-3.5" /> {saving ? 'Saving' : 'Accept correction'}</Button>}
        {isText && <Button size="sm" variant="outline" disabled={busy || aiBusy} onClick={() => void askAi()}><Sparkles className="size-3.5" /> {aiBusy ? 'Asking AI' : 'Ask AI to rewrite'}</Button>}
        <Button size="sm" variant="outline" onClick={() => toggle('dismiss')}><X className="size-3.5" /> Dismiss with remark</Button>
      </div>
      {aiNote && <p className="text-amber-800" role="status">{aiNote}</p>}
      {err && (
        <p className="flex flex-wrap items-center gap-2 text-red-700" role="alert">
          <span>{err}</span>
          <Button size="sm" variant="outline" disabled={saving} onClick={() => retry.current?.()}><RotateCcw className="size-3.5" /> Retry</Button>
        </p>
      )}

      {panel === 'source' && (
        <div className="space-y-1 rounded border border-slate-200 bg-slate-50 p-2 text-slate-800">
          <p className="font-medium">Evidence in the PDF{w.page ? `, page ${w.page}` : ''}</p>
          {w.evidence ? <blockquote className="border-l-2 border-slate-300 pl-2">{w.evidence}</blockquote> : <p>No source text was kept for this record.</p>}
          {w.evidence_context && w.evidence_context !== w.evidence && <p className="text-slate-600">Whole sentence: {w.evidence_context}</p>}
          {w.unit && <p className="text-slate-600">Unit: {w.unit}</p>}
          {w.page && <Button size="sm" variant="outline" onClick={() => onOpenPage(w.page)}><FileText className="size-3.5" /> Open the PDF page</Button>}
        </div>
      )}

      {panel === 'suggest' && s && (
        <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-2 text-slate-800">
          {s.kind === 'text' && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div><p className="font-medium">Original</p><p>{s.original}</p></div>
              <div><p className="font-medium">Suggested</p><p>{s.suggested}</p></div>
              <p className="sm:col-span-2 text-slate-600">{s.rationale}{s.changes.length > 0 ? ` (${s.changes.join('; ')})` : ''}</p>
            </div>
          )}
          {s.kind === 'mapping' && (
            <div className="space-y-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <div><p className="font-medium">Current goal {s.current_goal ? <span className="font-mono">{s.current_goal}</span> : '(none)'}</p><p>{s.current_goal_text ?? ''}</p></div>
                <div><p className="font-medium">Suggested goal {s.suggested_goal ? <span className="font-mono">{s.suggested_goal}</span> : '(none found)'}</p><p>{s.suggested_goal_text ?? ''}</p></div>
              </div>
              <p><span className="font-medium">Outcome:</span> {s.outcome}</p>
              <p className="font-medium" role="status">{goal && goal !== s.current_goal ? <>Pending change: <span className="font-mono">{s.current_goal ?? 'no goal'}</span> {'->'} <span className="font-mono">{goal}</span>. Press Accept correction to save it to the draft.</> : <>Current goal <span className="font-mono">{s.current_goal ?? 'none'}</span>. Choose another goal to change it.</>}</p>
              {s.evidence && <p><span className="font-medium">Source evidence:</span> {s.evidence}</p>}
              <p className="text-slate-600">{s.rationale}</p>
              {s.alternatives.length > 0 && (
                <ul className="space-y-1">
                  {s.alternatives.map((a) => (
                    <li key={a.goal} className={`flex flex-wrap items-center gap-2 rounded px-1 py-0.5 ${goal === a.goal ? 'bg-indigo-50 ring-1 ring-indigo-400' : ''}`}>
                      <span className="font-mono">{a.goal}</span><span className="min-w-0 flex-1">{a.text}</span>
                      <Button size="sm" variant="outline" disabled={busy || saving || a.goal === s.current_goal} aria-pressed={goal === a.goal} onClick={() => { setGoal(goal === a.goal ? '' : a.goal); }}>{goal === a.goal ? 'Selected' : 'Use this goal'}</Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {s.kind === 'link' && <p>{s.rationale} Link <span className="font-mono">{s.outcome_code}</span> to <span className="font-mono">{s.competency_code}</span>: {s.competency_text}</p>}
        </div>
      )}

      {panel === 'edit' && (
        <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-2">
          {isMapping ? (
            <label className="block">
              <span className="font-medium">Goal for this outcome</span>
              <select className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1" value={goal} onChange={(e) => setGoal(e.target.value)}>
                <option value="">Choose a goal</option>
                {goals.map((g) => <option key={g.key} value={g.code}>{g.code}: {g.description.slice(0, 90)}</option>)}
              </select>
            </label>
          ) : (
            <label className="block">
              <span className="font-medium">Corrected wording</span>
              <textarea className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
          )}
          <Button size="sm" disabled={busy || saving || (isMapping ? !goal : text.trim().length < 3 || text.trim() === original)} onClick={() => {
            void (isMapping ? onAccept({ goal }) : run({ edits: { [w.record_key]: { description: text.trim() } } }, SAVED)).then((ok) => { if (ok) setPanel(''); });
          }}><Check className="size-3.5" /> Save correction</Button>
        </div>
      )}

      {panel === 'dismiss' && (
        <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-2">
          <label className="block">
            <span className="font-medium">Why is this fine as it is?</span>
            <textarea className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1" rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="The warning stays listed with your remark." />
          </label>
          <Button size="sm" disabled={busy || saving || remark.trim().length < 3} onClick={() => void run({ dismissed_warnings: { [w.id]: remark.trim() } }, 'The warning was dismissed with your remark.')}><X className="size-3.5" /> {saving ? 'Dismissing' : 'Dismiss warning'}</Button>
        </div>
      )}
    </li>
  );
}

function hasPatch(w: ValidationWarning, goal?: string): boolean {
  const p: WarningPatch | null = warningAcceptPatch(w, goal ? { goal } : undefined);
  return p !== null;
}
