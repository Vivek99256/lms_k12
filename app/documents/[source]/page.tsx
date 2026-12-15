'use client';

import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { DocumentSourceTable } from '@/app/documents/_components/document-source-table';
import { useDocumentAccess } from '@/app/documents/_lib/use-document-access';

/**
 * One document source, listed.
 *
 * The `source` segment is a REGISTRY KEY, not a table name — the backend
 * resolves it against config/documents.php and answers 404 for anything it does
 * not recognise, so an unknown segment can never reach a query.
 */
export default function DocumentSourcePage({
  params,
}: {
  params: Promise<{ source: string }>;
}) {
  const { source } = use(params);
  const router = useRouter();
  const state = useDocumentAccess();

  // Same backstop as /documents — a deep link must not bypass the dashboard's
  // guard. Laravel refuses the endpoints regardless.
  useEffect(() => {
    if (state === 'denied') router.replace('/dashboard');
  }, [state, router]);

  if (state !== 'allowed') return null;

  return <DocumentSourceTable sourceKey={source} />;
}
