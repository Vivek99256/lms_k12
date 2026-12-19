'use client';

/**
 * AI Providers — description, live rows, and the controls that change them.
 *
 * A static route, so it takes precedence over `app/ai/[capability]/page.tsx` for this
 * slug. Everything that page showed is still shown, by the shared `CapabilityShell`;
 * this file only adds the management section underneath.
 */

import { CapabilityLiveData } from '../_components/CapabilityLiveData';
import { CapabilityShell } from '../_components/CapabilityShell';
import { ConfigurationManager } from '../_components/ConfigurationManager';

export default function AiProvidersPage() {
  return (
    <CapabilityShell
      slug="providers"
      tabs={[
        {
          key: 'institute',
          label: 'In this institute',
          content: <CapabilityLiveData slug="providers" name="AI Providers" />,
        },
        {
          key: 'configuration',
          label: 'Provider & model configuration',
          content: <ConfigurationManager />,
        },
      ]}
      defaultTab="institute"
    />
  );
}
