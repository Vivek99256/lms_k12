'use client';

/**
 * Model Management — Centralized AI Model Intelligence inside the existing
 * `/ai/models` module: catalogue & discovery, offline runtimes, performance,
 * usage analytics, Knowledge Graph integration, and per-module overrides.
 */

import { CapabilityLiveData } from '../_components/CapabilityLiveData';
import { CapabilityShell } from '../_components/CapabilityShell';
import { ModelManager } from '../_components/ModelManager';
import { ModuleModelOverrides } from '../_components/ModuleModelOverrides';

export default function AiModelsPage() {
  return (
    <CapabilityShell
      slug="models"
      defaultTab="catalogue"
      tabs={[
        {
          key: 'catalogue',
          label: 'Model catalogue & guide',
          content: <ModelManager />,
        },
        {
          key: 'institute',
          label: 'In this institute',
          content: <CapabilityLiveData slug="models" name="Model Management" />,
        },
        {
          key: 'overrides',
          label: 'Per-module overrides',
          content: <ModuleModelOverrides />,
        },
      ]}
    />
  );
}
