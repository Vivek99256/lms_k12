'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { API_BASE_URL } from '@/app/components/utils/api_url';
import { Spinner } from '@/components/ui/spinner';

/**
 * Where a shared or bookmarked resource link lands: the backend viewer sends a caller it cannot identify here.
 * ConditionalApp has signed the person in by now, so this asks for a signed address and opens it.
 */
export default function ContentViewPage() {
  const id = String(useParams<{ id: string }>().id ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function open() {
      try {
        if (!/^\d+$/.test(id)) throw new Error('Resource not found');
        const response = await fetch(`${API_BASE_URL}/api/lms/content-link/${id}`, {
          headers: { Accept: 'application/json' },
        });
        const body = (await response.json()) as { success?: boolean; message?: string; data?: { url?: string } };
        if (!response.ok || !body.data?.url) throw new Error(body.message || 'This resource could not be opened.');
        if (!cancelled) window.location.replace(body.data.url);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'This resource could not be opened.');
      }
    }
    void open();
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      {error ? (
        <p role="alert" className="text-sm text-muted-foreground">{error}</p>
      ) : (
        <Spinner aria-label="Opening resource" />
      )}
    </main>
  );
}
