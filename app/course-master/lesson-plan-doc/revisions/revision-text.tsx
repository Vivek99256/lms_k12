'use client';

import { sanitizeHtml } from '@/lib/security/sanitize-html';

/** Day text from the backend can carry light HTML, so it is always sanitised before it is rendered. */
export function RevisionText({ value }: { value: string }) {
  if (!value.trim()) return <p className="text-sm italic text-muted-foreground">Empty</p>;
  return (
    <div
      className="prose prose-sm max-w-none break-words text-foreground prose-p:my-1"
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(value) }}
    />
  );
}
