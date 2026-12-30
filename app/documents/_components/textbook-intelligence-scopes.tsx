'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { TextbookIntelligenceScope } from '../_lib/idms-api';

type ConceptRef = { key: string; name: string; included?: boolean };
type ScopeChapter = {
  key: string;
  name: string;
  skip?: boolean;
  topics: { key: string; name: string; concepts: ConceptRef[]; subtopics: { key: string; name: string; concepts: ConceptRef[] }[] }[];
};

/**
 * Concept Intelligence actions for one part of the textbook: generate only the empty sections, or regenerate to compare. Every row
 * is a scope (chapter, topic or concept), so the same two actions are available at each level without touching the review rows.
 */
export function TextbookIntelligenceScopes({
  chapters,
  busy,
  disabledReason,
  onGenerate,
  onRegenerate,
}: {
  chapters: ScopeChapter[];
  busy: boolean;
  disabledReason: string | null;
  onGenerate: (scope: TextbookIntelligenceScope) => void;
  onRegenerate: (scope: TextbookIntelligenceScope) => void;
}) {
  const disabled = busy || disabledReason !== null;
  return (
    <details className="rounded-lg border border-slate-200 bg-white p-3" aria-label="Concept Intelligence by chapter, topic or concept">
      <summary className="cursor-pointer text-xs font-semibold text-slate-900">Generate or regenerate by chapter, topic or concept</summary>
      <p className="mt-2 text-[11px] text-slate-600">
        Generate missing sections fills only empty sections and keeps every existing item. Regenerate compares fresh results with what exists and applies nothing until you accept it.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1 rounded border border-slate-100 px-2 py-1">
        <span className="text-xs font-medium text-slate-900">Entire textbook</span>
        <Actions label="the entire textbook" disabled={disabled} scope={{}} onGenerate={onGenerate} onRegenerate={onRegenerate} />
      </div>
      <ul className="mt-2 space-y-1">
        {chapters.filter((c) => !c.skip).map((c) => (
          <ChapterRow key={c.key} chapter={c} disabled={disabled} onGenerate={onGenerate} onRegenerate={onRegenerate} />
        ))}
      </ul>
    </details>
  );
}

function Actions({ label, disabled, scope, onGenerate, onRegenerate }: { label: string; disabled: boolean; scope: TextbookIntelligenceScope; onGenerate: (s: TextbookIntelligenceScope) => void; onRegenerate: (s: TextbookIntelligenceScope) => void }) {
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1">
      <Button variant="ghost" size="sm" disabled={disabled} aria-label={`Generate missing sections for ${label}`} onClick={() => onGenerate(scope)}>
        <Sparkles className="size-3.5" aria-hidden="true" /> Generate missing
      </Button>
      <Button variant="ghost" size="sm" disabled={disabled} aria-label={`Regenerate Concept Intelligence for ${label}`} onClick={() => onRegenerate(scope)}>
        <RefreshCw className="size-3.5" aria-hidden="true" /> Regenerate
      </Button>
    </span>
  );
}

function ChapterRow({ chapter, disabled, onGenerate, onRegenerate }: { chapter: ScopeChapter; disabled: boolean; onGenerate: (s: TextbookIntelligenceScope) => void; onRegenerate: (s: TextbookIntelligenceScope) => void }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li className="rounded border border-slate-100">
      <div className="flex flex-wrap items-center gap-1 px-2 py-1">
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} chapter ${chapter.name}`} onClick={() => setOpen((v) => !v)} className="rounded p-0.5 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
          <Chevron className="size-4" />
        </button>
        <span className="text-xs font-medium text-slate-900">{chapter.name}</span>
        <span className="text-[11px] text-slate-500">chapter</span>
        <Actions label={`chapter ${chapter.name}`} disabled={disabled} scope={{ chapterKeys: [chapter.key] }} onGenerate={onGenerate} onRegenerate={onRegenerate} />
      </div>
      {open && (
        <ul className="space-y-0.5 border-t border-slate-100 py-1 pl-6 pr-2">
          {chapter.topics.map((t) => (
            <TopicRow key={t.key} chapterKey={chapter.key} topic={t} disabled={disabled} onGenerate={onGenerate} onRegenerate={onRegenerate} />
          ))}
        </ul>
      )}
    </li>
  );
}

function TopicRow({ chapterKey, topic, disabled, onGenerate, onRegenerate }: { chapterKey: string; topic: ScopeChapter['topics'][number]; disabled: boolean; onGenerate: (s: TextbookIntelligenceScope) => void; onRegenerate: (s: TextbookIntelligenceScope) => void }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const concepts = [...topic.concepts, ...topic.subtopics.flatMap((s) => s.concepts)];
  return (
    <li>
      <div className="flex flex-wrap items-center gap-1 py-0.5">
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} topic ${topic.name}`} onClick={() => setOpen((v) => !v)} className="rounded p-0.5 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
          <Chevron className="size-3.5" />
        </button>
        <span className="text-xs text-slate-800">{topic.name}</span>
        <span className="text-[11px] text-slate-500">topic, {concepts.length} concept{concepts.length === 1 ? '' : 's'}</span>
        <Actions label={`topic ${topic.name}`} disabled={disabled || concepts.length === 0} scope={{ chapterKeys: [chapterKey], topicKeys: [topic.key] }} onGenerate={onGenerate} onRegenerate={onRegenerate} />
      </div>
      {open && (
        <ul className="space-y-0.5 pb-1 pl-6">
          {concepts.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center gap-1">
              <span className={`text-[11px] ${c.included === false ? 'text-slate-400 line-through' : 'text-slate-700'}`}>{c.name}</span>
              <Actions label={`concept ${c.name}`} disabled={disabled || c.included === false} scope={{ conceptKeys: [c.key] }} onGenerate={onGenerate} onRegenerate={onRegenerate} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
