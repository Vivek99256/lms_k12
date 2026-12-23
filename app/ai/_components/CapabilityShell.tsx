'use client';

/**
 * The capability page's frame, extracted so a managed capability keeps it.
 *
 * `/ai/providers` and `/ai/models` are now static routes with their own management UI,
 * which in Next takes precedence over `app/ai/[capability]/page.tsx`. Without this
 * component they would each have to re-create the header, the back link, the status
 * chip and the live-data panel — four copies of a layout that has to stay identical
 * across twelve capabilities, and the first one that drifts is the one nobody notices.
 *
 * So the dynamic page and the two managed pages render the same shell and differ only
 * in what they put inside it. Nothing that was on those screens before is lost: the
 * registry description and `CapabilityLiveData` are still here, above the controls.
 */

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';

import { getCapabilityBySlug } from '@shared/ai-intelligence-core';

import { CapabilityLiveData } from './CapabilityLiveData';
import { StatusChip } from './console-ui';

export interface CapabilityTab {
  key: string;
  label: string;
  content: React.ReactNode;
}

const TAB_CHANGE_EVENT = 'capability-tab-change';

function subscribeTabUrl(callback: () => void) {
  window.addEventListener('popstate', callback);
  window.addEventListener(TAB_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('popstate', callback);
    window.removeEventListener(TAB_CHANGE_EVENT, callback);
  };
}

function readTabFromUrl(): string {
  return new URLSearchParams(window.location.search).get('tab') ?? '';
}

function readTabServerSnapshot(): string {
  return '';
}

export function CapabilityShell({
  slug,
  children,
  tabs,
  defaultTab,
}: {
  slug: string;
  children?: React.ReactNode;
  tabs?: CapabilityTab[];
  defaultTab?: string;
}) {
  const capability = getCapabilityBySlug(slug);
  const urlTab = useSyncExternalStore(subscribeTabUrl, readTabFromUrl, readTabServerSnapshot);

  if (!capability) return null;

  const fallbackTab = defaultTab ?? tabs?.[0]?.key ?? '';
  const currentTab =
    tabs?.find((tab) => tab.key === urlTab) ??
    tabs?.find((tab) => tab.key === fallbackTab) ??
    tabs?.[0];

  const selectTab = (key: string) => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', key);
      window.history.replaceState({}, '', url.toString());
      window.dispatchEvent(new Event(TAB_CHANGE_EVENT));
    }
  };

  return (
    <div className="min-h-full px-6 py-5">
      <div className="mx-auto max-w-[1100px]">
        <Link
          href="/ai"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          AI &amp; Intelligence
        </Link>

        <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-foreground">{capability.name}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              {capability.purpose}
            </p>
          </div>
          <StatusChip status={capability.status} roadmapId={capability.roadmapId} />
        </header>

        {capability.href && (
          <Link
            href={capability.href}
            className="mt-5 inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted"
          >
            Open {capability.name}
            <ArrowUpRight className="size-4" />
          </Link>
        )}

        {tabs && tabs.length > 0 ? (
          <div className="mt-6">
            <div
              role="tablist"
              aria-label={`${capability.name} sections`}
              className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1"
            >
              {tabs.map((tab) => {
                const selected = currentTab?.key === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => selectTab(tab.key)}
                    className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                      selected
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {currentTab && <div role="tabpanel">{currentTab.content}</div>}
          </div>
        ) : (
          <>
            {/* Live records lead, exactly as they did on the dynamic page — what the
                capability holds for this school is what the administrator opened the
                screen for. The controls below act on the same rows. */}
            <CapabilityLiveData slug={capability.slug} name={capability.name} />

            {children}
          </>
        )}
      </div>
    </div>
  );
}
