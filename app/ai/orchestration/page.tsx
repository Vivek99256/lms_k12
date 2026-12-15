'use client';

/**
 * Agents by module and Queue & runs are now tabs of the AI system workspace. This address is kept so old links still work, and
 * carries every query value across (?module, ?agent, ?run, ?view, ?product), turning ?view=queue into the Queue tab.
 */

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function Forward() {
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    const next = new URLSearchParams(params.toString());
    next.set('tab', next.get('view') === 'queue' ? 'queue' : 'agents');
    if (next.get('view') === 'queue') next.delete('view');
    router.replace(`/ai/system?${next.toString()}`);
  }, [params, router]);
  return <p className="p-6 text-sm text-muted-foreground">Opening the AI system workspace…</p>;
}

export default function AiOrchestrationPage() {
  return (
    <Suspense fallback={null}>
      <Forward />
    </Suspense>
  );
}
