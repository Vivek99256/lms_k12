'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fetchReviewSettings, saveReviewSettings } from '@/lib/videoGeneration/offline/studio/api';
import type { ReviewSettings } from '@/lib/videoGeneration/offline/studio/types';
import { Panel } from '../parts';
import { Field } from './fields';

/** For administrators: whether this school lets a person approve a draft they wrote. Off unless someone records why. */
export function SettingsPanel() {
  const [settings, setSettings] = useState<ReviewSettings | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchReviewSettings(controller.signal)
      .then((next) => !controller.signal.aborted && setSettings(next))
      .catch((cause: unknown) => !controller.signal.aborted && setError(cause instanceof Error ? cause.message : 'Something went wrong.'));
    return () => controller.abort();
  }, []);

  const change = async (allow: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setSettings(await saveReviewSettings(allow, reason.trim()));
      setReason('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Self-approval" description="For a school where one teacher has to both write and approve. It does not give anyone the approval permission.">
      {error ? <p role="alert" className="mb-2 text-sm text-destructive">{error}</p> : null}
      {settings ? (
        <div className="space-y-2">
          <p className="text-sm text-foreground">
            {settings.allow_self_approval ? 'Allowed: a person with the approval permission may approve their own draft.' : 'Not allowed: another reviewer has to approve.'}
            {settings.set_at ? <span className="block text-xs text-muted-foreground">Set by user #{settings.set_by} on {settings.set_at}: {settings.reason}</span> : null}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <Field id="self-approval-reason" label="Reason for the change">
              <Input id="self-approval-reason" className="w-80" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
            </Field>
            <Button type="button" variant="outline" disabled={busy || reason.trim().length < 10} onClick={() => change(!settings.allow_self_approval)}>
              {settings.allow_self_approval ? 'Stop allowing self-approval' : 'Allow self-approval'}
            </Button>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}
