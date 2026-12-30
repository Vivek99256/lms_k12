'use client';

import { useState } from 'react';
import type { Issue, Validation } from '@/lib/videoGeneration/offline/studio/types';
import { filterIssues, NO_FILTER, type IssueFilter } from '@/lib/videoGeneration/offline/studio/validation';
import { Nothing, Panel } from '../parts';
import { Field, humanKind, selectClass } from './fields';
import { IssueItem } from './issue-item';

interface IssueListProps {
  validation: Validation;
  canAcknowledge: boolean;
  busy: boolean;
  onOpen: (issue: Issue) => void;
  onAcknowledge: (key: string, reason: string) => void;
}

/** Every finding of the last run, narrowed by the reader. */
export function IssueList({ validation, canAcknowledge, busy, onOpen, onAcknowledge }: IssueListProps) {
  const [filter, setFilter] = useState<IssueFilter>(NO_FILTER);
  const all = [...validation.issues, ...validation.fixed];
  const unique = <T,>(values: (T | null | undefined)[]) => [...new Set(values.filter((value): value is T => value !== null && value !== undefined))];
  const scenes = new Map(all.flatMap((issue) => (issue.scene_id && issue.scene_number ? [[issue.scene_id, issue.scene_number] as const] : [])));
  const concepts = new Map(all.flatMap((issue) => (issue.concept ? [[issue.concept.id, issue.concept.name] as const] : [])));
  const shown = filterIssues(validation, filter);

  const select = (name: keyof IssueFilter, label: string, options: [string, string][]) => (
    <Field id={`filter-${name}`} label={label}>
      <select id={`filter-${name}`} className={selectClass} value={filter[name]} onChange={(event) => setFilter({ ...filter, [name]: event.target.value })}>
        <option value="">All</option>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </Field>
  );

  return (
    <Panel title="Findings" description="Errors have to be fixed. A warning can be accepted by a reviewer, with a reason.">
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-5">
        {select('severity', 'Severity', [['error', 'Error'], ['warning', 'Warning'], ['info', 'Information']])}
        {select('category', 'Category', unique(all.map((issue) => issue.category)).map((value) => [value, humanKind(value)]))}
        {select('scene', 'Scene', [...scenes].sort((a, b) => a[1] - b[1]).map(([value, number]) => [value, `Scene ${number}`]))}
        {select('concept', 'Concept', [...concepts].map(([value, name]) => [String(value), name]))}
        {select('state', 'State', [['open', 'Open'], ['acknowledged', 'Acknowledged'], ['fixed', 'Fixed since the previous run']])}
      </div>
      <p className="mb-2 text-xs text-muted-foreground" role="status">{shown.length} shown</p>
      {shown.length === 0 ? <Nothing>Nothing matches.</Nothing> : null}
      <ul className="max-h-[32rem] space-y-2 overflow-y-auto" tabIndex={0} aria-label="Findings">
        {shown.map((issue) => (
          <IssueItem key={issue.key} issue={issue} busy={busy} onOpen={onOpen} onAcknowledge={onAcknowledge}
            canAcknowledge={canAcknowledge && filter.state !== 'fixed' && issue.severity === 'warning'} />
        ))}
      </ul>
    </Panel>
  );
}
