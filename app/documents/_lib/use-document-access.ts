'use client';

import { useSyncExternalStore } from 'react';

import { canAccessDocuments } from '@/app/documents/_lib/document-access';

const subscribe = () => () => undefined;

/**
 * Client-side backstop for the Document module pages.
 *
 * Browser storage does not exist on the server, so the server snapshot is
 * 'checking'; after hydration the real answer is read without setting state
 * from an effect. Laravel refuses every endpoint on its own — this only decides
 * whether to render.
 */
export function useDocumentAccess(): 'checking' | 'allowed' | 'denied' {
  return useSyncExternalStore<'checking' | 'allowed' | 'denied'>(
    subscribe,
    () => (canAccessDocuments() ? 'allowed' : 'denied'),
    () => 'checking',
  );
}
