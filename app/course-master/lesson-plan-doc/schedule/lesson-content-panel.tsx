'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { getRequestContext } from '@/app/course-master/request-context';
import { DocumentViewer, type DocumentViewerItem } from '@/components/study-document/DocumentViewer';
import type { LessonMaterials } from '@/lib/course-master/lesson-schedule';
import { buildAiStackScopeHref, type AiStackResource } from '@/lib/teach-learn/ai-stack-scope';

const LINK = 'rounded-sm font-medium text-primary underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring';

/**
 * What the lesson's chapter already has, and what it lacks. The teacher ticks what they need; AI Stack then lists and makes only that.
 * Nothing is ticked for them and nothing is generated from here.
 */
export function LessonContentPanel({ materials }: { materials?: LessonMaterials | null }) {
  const router = useRouter();
  const [picked, setPicked] = useState<AiStackResource[]>([]);
  const [openDocument, setOpenDocument] = useState<DocumentViewerItem | null>(null);
  if (!materials) return null;

  const ready = materials.items.filter((i) => i.status === 'available');
  const waiting = materials.items.filter((i) => i.status === 'unpublished');
  const missing = materials.items.filter((i) => i.status === 'missing');
  const toggle = (type: AiStackResource) => setPicked((p) => (p.includes(type) ? p.filter((t) => t !== type) : [...p, type]));

  const who = openDocument ? getRequestContext() : null;

  return (
    <>
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer rounded-sm text-slate-700 focus-visible:ring-2 focus-visible:ring-ring">
        Chapter content: {ready.length} ready, {missing.length} not made{waiting.length ? `, ${waiting.length} not published` : ''}
      </summary>
      <div className="mt-2 space-y-2 border-l border-border pl-3">
        {ready.length > 0 ? (
          <ul className="space-y-1" aria-label="Content that is ready">
            {ready.map((i) => (
              <li key={i.type}>
                {i.kind && i.content_id ? (
                  <button type="button" className={LINK} onClick={() => setOpenDocument({ chapterId: materials.chapter_id, contentId: i.content_id as number, title: i.title ?? i.type, kind: i.kind as DocumentViewerItem['kind'] })}>
                    {i.type}
                  </button>
                ) : (
                  <span className="font-medium text-slate-900">{i.type}</span>
                )}
                <span className="text-slate-500"> · ready{i.type === 'Presentation' ? ', open it from the slide numbers above' : ''}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {waiting.map((i) => (
          <p key={i.type} className="text-slate-600">{i.type} · made but not published yet. Publish it in Classroom Resource.</p>
        ))}
        {missing.length > 0 ? (
          <fieldset className="space-y-1">
            <legend className="font-semibold text-slate-700">Not made yet. Choose what you need</legend>
            {missing.map((i) => (
              <label key={i.type} className="flex items-center gap-2">
                <input type="checkbox" className="size-4 focus-visible:ring-2 focus-visible:ring-ring" checked={picked.includes(i.type)} onChange={() => toggle(i.type)} />
                {i.type}
              </label>
            ))}
            <Button
              size="sm"
              disabled={picked.length === 0}
              onClick={() => router.push(buildAiStackScopeHref({ standardId: materials.standard_id, subjectId: materials.subject_id, chapterId: materials.chapter_id, resources: picked }))}
            >
              Generate selected in AI Stack
            </Button>
          </fieldset>
        ) : null}
      </div>
    </details>
    {openDocument ? (
      <DocumentViewer
        item={openDocument}
        audience="teacher"
        instituteId={Number(who?.sub_institute_id ?? NaN)}
        userKey={who ? `${who.sub_institute_id}-${who.user_id}` : 'guest'}
        onClose={() => setOpenDocument(null)}
      />
    ) : null}
    </>
  );
}
