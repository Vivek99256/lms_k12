'use client';

import { useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useIntelligenceActions } from './textbook-intelligence-actions';
import type { ReviewConcept } from '../_lib/textbook-schemas';
import { sanitizeExtractedText } from '../_lib/extraction-helpers';
import { EDITABLE_INTELLIGENCE_FIELDS, type IntelligenceDecision, type IntelligenceEdits } from '../_lib/textbook-helpers';

const PRIMARY_FIELD_BY_SECTION: Record<string, { field: string; label: string }> = {
  overview: { field: 'summary', label: 'Summary' },
  knowledge: { field: 'knowledge', label: 'Knowledge statement' },
  abilities: { field: 'ability', label: 'Ability' },
  skills: { field: 'skill', label: 'Skill' },
  competencies: { field: 'competency', label: 'Competency' },
  blooms: { field: 'level', label: "Bloom's level" },
  dok: { field: 'level', label: 'DOK level' },
  prerequisites: { field: 'concept_name', label: 'Prerequisite concept' },
  misconceptions: { field: 'misconception', label: 'Misconception' },
  realworld: { field: 'application', label: 'Real-world application' },
  pedagogy: { field: 'strategy', label: 'Pedagogy strategy' },
  objectives: { field: 'objective', label: 'Learning objective' },
  outcomes: { field: 'outcome', label: 'Learning outcome' },
  blueprint: { field: 'recommended_question', label: 'Recommended question' },
  rubrics: { field: 'criterion', label: 'Rubric criterion' },
  relationships: { field: 'target_concept', label: 'Related concept' },
  evidence: { field: 'source_text', label: 'Evidence passage' },
  reasoning: { field: 'text', label: 'Reasoning note' },
};

const STATUS_LABEL: Record<string, string> = {
  extracted: 'Extracted from textbook',
  curriculum_mapped: 'Mapped from curriculum',
  structure: 'From textbook structure',
  rule_derived: 'Rule-derived',
  related_mapped: 'From related concepts',
  existing_system: 'Existing system',
  needs_ai: 'Pending: needs AI',
  needs_manual: 'Pending: needs teacher input',
};

/** The section is named "AI Reasoning" on the Teach/Learn page; here it is explained as what it is. */
const REASONING_NOTE = 'Not AI reasoning: no model ran. This is the trace of the fixed rules that produced this concept\'s derived items.';

const SOURCE_LABEL: Record<string, string> = { textbook: 'Textbook', curriculum: 'Curriculum', system: 'Existing system', none: '' };

/** Where one item came from; an item a teacher still has to confirm says so instead. */
const PROVENANCE_LABEL: Record<string, string> = {
  extracted: 'Directly extracted',
  curriculum_mapped: 'Curriculum mapped',
  related_mapped: 'Related concept mapped',
  rule_derived: 'Rule-based derived',
  existing_system: 'Existing system',
  teacher_approved: 'Teacher approved',
};

export function intelligenceItemLabel(item: Record<string, unknown>): string | null {
  if (item.review === true) return 'Requires review';
  return typeof item.provenance === 'string' ? (PROVENANCE_LABEL[item.provenance] ?? null) : null;
}

const BADGE = {
  filled: 'bg-emerald-50 text-emerald-800',
  review: 'bg-amber-100 text-amber-800',
  pending: 'bg-slate-100 text-slate-600',
} as const;

/** The readable text of one section item, whatever its shape (each section stores its own keys). */
export function intelligenceItemText(item: Record<string, unknown>): string {
  const str = (k: string) => (typeof item[k] === 'string' && (item[k] as string).trim() !== '' ? (item[k] as string).trim() : null);
  if (str('source_concept') && str('target_concept')) {
    return `${str('source_concept')} → ${(str('relation_type') ?? 'related to').replace(/_/g, ' ')} → ${str('target_concept')}`;
  }
  const main =
    str('question') ?? str('summary') ?? str('knowledge') ?? str('ability') ?? str('objective') ?? str('skill') ?? str('criterion') ?? str('recommended_question') ?? str('text') ?? str('competency') ?? str('outcome') ?? str('misconception') ??
    str('activity') ?? str('example') ?? str('source_text') ?? str('concept_name') ?? str('level') ?? str('assessment_type') ?? '';
  const level = (item.level_descriptors as Array<Record<string, unknown>> | undefined) ?? [];
  const extra: string[] = [];
  if (str('summary') && str('definition')) extra.push(`Definition: ${str('definition')}`);
  if (str('code')) extra.push(`code ${str('code')}`);
  if (str('statement') && str('misconception')) extra.push(`Statement: ${str('statement')}`);
  if (str('root_cause')) extra.push(`Why: ${str('root_cause')}`);
  if (str('correction')) extra.push(`To put it right: ${str('correction')}`);
  if (str('relevance')) extra.push(`Link: ${str('relevance')}`);
  if (str('curricular_goal')) extra.push(`Goal ${str('curricular_goal')}`);
  if (str('level_basis')) extra.push(`Level: ${str('level_basis')}`);
  if (str('from_concept')) extra.push(`from "${str('from_concept')}"`);
  if (str('answer_basis')) extra.push(`answer basis: ${str('answer_basis')}`);
  if (str('basis')) extra.push(str('basis') as string);
  if (level.length > 0) {
    extra.push(level.map((l) => `${String(l.display_label)}: ${Array.isArray(l.descriptors) ? l.descriptors.join(' ') : ''}`).join(' | '));
  }
  if (Array.isArray(item.levels)) {
    extra.push((item.levels as Array<Record<string, unknown>>).map((l) => `${String(l.level)}: ${String(l.descriptor)}`).join(' | '));
  }
  if (str('strategy')) extra.push(str('strategy') as string);
  if (str('source_type')) extra.push(str('source_type') as string);
  if (typeof item.page === 'number') {
    extra.push(`p.${item.page}${typeof item.printed_page === 'number' ? ` (printed ${item.printed_page})` : ''}`);
  }
  return [sanitizeExtractedText(main), ...extra.map((e) => `[${e}]`)].filter(Boolean).join(' ');
}

type OnDecide = (section: string, ref: string, patch: IntelligenceDecision | null) => void;

/** One item with its review controls. A decision made here is only a draft until the review is saved. */
function IntelligenceItem({ section, item, draft, readOnly, onDecide }: { section: string; item: Record<string, unknown>; draft: IntelligenceDecision | undefined; readOnly: boolean; onDecide?: OnDecide }) {
  const [editing, setEditing] = useState(false);
  const ref = typeof item.ref === 'string' ? item.ref : null;
  const saved = item.decision === 'approve' || item.decision === 'reject' ? item.decision : null;
  const decision = draft?.decision === 'reset' ? null : (draft?.decision ?? saved);
  const shown = { ...item, ...(draft?.fields ?? {}) };
  const rejected = decision === 'reject';
  const approved = decision === 'approve';
  const needsReview = item.review === true && !approved;
  const label = approved ? 'Teacher approved' : intelligenceItemLabel(shown);
  const canReview = !readOnly && onDecide !== undefined && ref !== null;
  const fields = EDITABLE_INTELLIGENCE_FIELDS.filter(
    (f) => typeof item[f] === 'string' || (section === 'blueprint' && f === 'recommended_question'),
  );
  const undo = () => (saved ? onDecide?.(section, ref as string, { decision: 'reset' }) : onDecide?.(section, ref as string, null));
  const BTN = 'rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600';

  return (
    <li className="whitespace-pre-wrap break-words">
      {label && <span className={`mr-1 rounded px-1 py-0.5 text-[10px] font-medium ${needsReview ? BADGE.review : approved ? BADGE.filled : 'bg-slate-100 text-slate-700'}`}>{needsReview ? 'Requires review' : label}</span>}
      <span className={rejected ? 'text-slate-400 line-through' : undefined}>{intelligenceItemText(shown)}</span>
      {rejected && <span className="ml-1 text-[10px] text-slate-500">Rejected, will not be stored</span>}
      {draft && <span className="ml-1 text-[10px] text-amber-700">Unsaved</span>}
      {canReview && (
        <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
          {needsReview && !rejected && (
            <button type="button" className={BTN} onClick={() => onDecide?.(section, ref, { decision: 'approve' })}>
              Approve
            </button>
          )}
          {!rejected && (
            <button type="button" className={BTN} onClick={() => onDecide?.(section, ref, { decision: 'reject' })}>
              Reject
            </button>
          )}
          {(approved || rejected || draft) && (
            <button type="button" className={BTN} onClick={undo}>
              Undo
            </button>
          )}
          {fields.length > 0 && !rejected && (
            <button type="button" className={BTN} aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
              {editing ? 'Close edit' : 'Edit'}
            </button>
          )}
        </span>
      )}
      {canReview && editing && (
        <span className="mt-1 block space-y-1">
          {fields.map((f) => (
            <label key={f} className="block text-[10px] text-slate-600">
              {f.replace(/_/g, ' ')}
              <textarea
                rows={2}
                className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                defaultValue={String(shown[f] ?? '')}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v !== '' && v !== String(shown[f])) onDecide?.(section, ref as string, { fields: { [f]: v } });
                }}
              />
            </label>
          ))}
          <span className="block text-[10px] text-slate-500">Rewording does not approve the item. Approve it after editing; save the review to keep your decisions.</span>
        </span>
      )}
    </li>
  );
}

function AddIntelligenceItemForm({ section, onAdd }: { section: string; onAdd: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const meta = PRIMARY_FIELD_BY_SECTION[section] ?? { field: 'text', label: 'Item text' };
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 rounded border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-50"
      >
        + Add {meta.label.toLowerCase()}
      </button>
    );
  }
  return (
    <div className="mt-1.5 space-y-1 rounded border border-indigo-200 bg-indigo-50/50 p-1.5">
      <label className="block text-[10px] font-medium text-slate-700">
        {meta.label}
        <textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-800"
          placeholder={`Enter ${meta.label.toLowerCase()}...`}
        />
      </label>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={text.trim() === ''}
          onClick={() => {
            onAdd(text.trim());
            setText('');
            setOpen(false);
          }}
          className="rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-medium text-white disabled:opacity-50"
        >
          Add item
        </button>
        <button
          type="button"
          onClick={() => {
            setText('');
            setOpen(false);
          }}
          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export function TextbookConceptIntelligence({
  intelligence: intel,
  defaultOpen = false,
  readOnly = true,
  edits,
  onDecide,
  conceptKey,
}: {
  /** The concept these sections belong to; with it the block offers generate and regenerate for this concept alone. */
  conceptKey?: string;
  intelligence: ReviewConcept['intelligence'];
  defaultOpen?: boolean;
  readOnly?: boolean;
  edits?: IntelligenceEdits;
  onDecide?: OnDecide;
}) {
  const actions = useIntelligenceActions();
  if (!intel) {
    return <p className="mt-2 text-[11px] text-slate-500">Concept Intelligence has not been prepared for this concept yet.</p>;
  }
  const sections = Object.values(intel.sections);
  const { summary } = intel;
  return (
    <details open={defaultOpen} className="mt-2 rounded border border-indigo-100 bg-indigo-50/40 p-2">
      <summary className="cursor-pointer text-[11px] font-semibold text-indigo-900">
        Concept Intelligence · {summary.populated} of {summary.total} sections filled
        {summary.needs_review > 0 ? ` · ${summary.needs_review} to confirm` : ''} · {summary.pending} pending · {summary.items} items
      </summary>
      {actions && conceptKey && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={actions.busy || actions.disabledReason !== null || summary.pending === 0} aria-label="Generate the missing sections of this concept" onClick={() => actions.generate(conceptKey)}>
            <Sparkles className="size-3.5" aria-hidden="true" /> Generate missing sections{summary.pending > 0 ? ` (${summary.pending})` : ''}
          </Button>
          <Button variant="outline" size="sm" disabled={actions.busy || actions.disabledReason !== null} aria-label="Regenerate and compare Concept Intelligence for this concept" onClick={() => actions.regenerate(conceptKey)}>
            <RefreshCw className="size-3.5" aria-hidden="true" /> Regenerate and compare
          </Button>
          <span className="text-[11px] text-slate-600">{actions.disabledReason ?? (summary.pending === 0 ? 'Every section has an item.' : 'Fills only the empty sections and keeps every existing item.')}</span>
        </div>
      )}
      {actions && conceptKey && <ConceptRunStatus conceptKey={conceptKey} />}
      {intel.warnings.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-amber-800">
          {intel.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <ul className="mt-2 divide-y divide-slate-200 rounded border border-slate-200 bg-white">
        {sections.map((s) => {
          const sectionEdits = edits?.[s.key] ?? {};
          const existingRefs = new Set(s.items.map((it) => (typeof it.ref === 'string' ? it.ref : '')));
          const draftAdded = Object.entries(sectionEdits).filter(([ref, d]) => !existingRefs.has(ref) && d.decision !== 'reset' && d.decision !== 'reject');
          const effectiveCount = s.count + draftAdded.length;
          const kind = effectiveCount > 0 ? (s.needs_review && draftAdded.length === 0 ? 'review' : 'filled') : 'pending';
          const primaryField = (PRIMARY_FIELD_BY_SECTION[s.key] ?? { field: 'text' }).field;
          return (
            <li key={s.key} className="p-1.5">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="w-28 font-medium text-slate-800">{s.key === 'reasoning' ? 'AI reasoning' : s.label}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${BADGE[kind]}`}>
                    {kind === 'review' ? 'To confirm: ' : ''}
                    {STATUS_LABEL[s.status] ?? s.status}
                  </span>
                  {effectiveCount > 0 && (
                    <span className="text-slate-600">
                      {effectiveCount} {effectiveCount === 1 ? 'item' : 'items'}
                      {SOURCE_LABEL[s.source] ? ` · ${SOURCE_LABEL[s.source]}` : ''}
                    </span>
                  )}
                </summary>
                {/* The reason is shown without opening the row so a pending section is never unexplained. */}
                {effectiveCount === 0 && <p className="mt-0.5 pl-1 text-[11px] italic text-slate-600">{s.reason ?? 'Nothing was extracted for this section.'}</p>}
                <div className="mt-1 pl-1 text-[11px] text-slate-700">
                  {s.key === 'reasoning' && effectiveCount > 0 && <p className="font-medium text-amber-800">{REASONING_NOTE}</p>}
                  {s.note && effectiveCount > 0 && <p className="text-slate-500">{s.note}</p>}
                  {(s.items.length > 0 || draftAdded.length > 0) && (
                    <ul className="mt-0.5 list-disc space-y-1 pl-4">
                      {s.items.map((it, i) => (
                        <IntelligenceItem
                          key={typeof it.ref === 'string' ? it.ref : i}
                          section={s.key}
                          item={it}
                          draft={typeof it.ref === 'string' ? edits?.[s.key]?.[it.ref] : undefined}
                          readOnly={readOnly}
                          onDecide={onDecide}
                        />
                      ))}
                      {draftAdded.map(([ref, d]) => (
                        <li key={ref} className="whitespace-pre-wrap break-words">
                          <span className="mr-1 rounded bg-emerald-50 px-1 py-0.5 text-[10px] font-medium text-emerald-800">Teacher added (unsaved)</span>
                          <span>{intelligenceItemText(d.fields ?? {})}</span>
                          {!readOnly && onDecide && (
                            <button
                              type="button"
                              onClick={() => onDecide(s.key, ref, null)}
                              className="ml-2 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Remove
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!readOnly && onDecide && (
                    <AddIntelligenceItemForm
                      section={s.key}
                      onAdd={(val) => {
                        const ref = `manual_${Date.now().toString(36)}_${draftAdded.length + 1}`;
                        onDecide(s.key, ref, { decision: 'add', fields: { [primaryField]: val } });
                      }}
                    />
                  )}
                  {s.count === 0 && s.items.length > 0 && <p className="italic text-slate-600">{s.reason}</p>}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

const RUN_REASON: Record<string, string> = {
  ai_unavailable: 'No AI provider is set up.',
  ai_busy: 'The AI provider was busy or too slow. Retry in a moment.',
  ai_budget: 'The paid AI request allowance for the run was used up. Retry failed sections to continue.',
  ai_refused: 'The AI provider refused the request (HTTP 403). Check the key in AI Providers.',
  no_valid_answer: 'The answer did not pass the quality checks.',
  source_too_short: 'Too little textbook text to write it reliably.',
  needs_source_evidence: 'Needs the textbook source text.',
};

/** Progress, errors, Retry and Cancel of the generation, shown inside the concept it was started for. */
function ConceptRunStatus({ conceptKey }: { conceptKey: string }) {
  const actions = useIntelligenceActions();
  const run = actions?.run;
  if (!actions || !run || run.status === 'none') return null;
  const scoped = run.scope?.concept_keys ?? null;
  const mine = scoped === null || scoped.length === 0 || scoped.includes(conceptKey);
  const failed = (run.failed ?? []).filter((f) => f.concept_key === conceptKey);
  const active = run.status === 'queued' || run.status === 'running' || run.status === 'cancelling';
  if (!mine || (!active && failed.length === 0 && run.status !== 'failed' && run.status !== 'blocked')) return null;
  const label = run.status === 'cancelling' ? 'Cancelling...' : run.status === 'queued' ? 'Waiting to start...' : run.status === 'running' ? 'Generating the missing sections...' : null;
  return (
    <div className="mt-2 space-y-1 rounded border border-amber-200 bg-amber-50 p-2 text-[11px]" role="status" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        {active ? <Spinner size="sm" /> : null}
        <span className="font-medium text-slate-900">{label ?? run.message}</span>
        {active && run.status !== 'cancelling' && (
          <Button variant="outline" size="sm" onClick={actions.cancel} aria-label="Cancel the generation">
            Cancel generation
          </Button>
        )}
        {!active && (
          <Button variant="outline" size="sm" disabled={actions.busy || actions.disabledReason !== null} onClick={() => actions.generate(conceptKey)} aria-label="Retry the generation for this concept">
            Retry
          </Button>
        )}
      </div>
      {!active && failed.length > 0 && (
        <ul className="list-disc pl-4 text-slate-700">
          {failed.map((f) => (
            <li key={f.section}>{f.section}: {RUN_REASON[f.reason] ?? f.reason}</li>
          ))}
        </ul>
      )}
      {!active && failed.length === 0 && run.message && <p className="text-slate-700">{run.message}</p>}
    </div>
  );
}
