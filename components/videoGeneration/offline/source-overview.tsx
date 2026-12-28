import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { StatusBadge } from '@/components/ui/status-badge';
import type { OfflineSourceData } from '@/lib/videoGeneration/offline/types';
import { Nothing, Panel } from './parts';

const STATUS = {
  available: { variant: 'active', label: 'Available' },
  partial: { variant: 'pending', label: 'Partly available' },
  missing: { variant: 'inactive', label: 'Missing' },
} as const;

const SEVERITY = {
  blocker: { icon: CircleAlert, label: 'Blocks a video', tone: 'text-destructive' },
  warning: { icon: TriangleAlert, label: 'Check this', tone: 'text-foreground' },
  info: { icon: Info, label: 'For your information', tone: 'text-muted-foreground' },
} as const;

/** What the chapter has, what it lacks, and how many concepts each intelligence section covers. */
export function SourceOverview({ data }: { data: OfflineSourceData }) {
  return (
    <div className="space-y-4">
      <Panel title="What is stored">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th scope="col" className="py-2 pr-3 font-medium">Source</th>
                <th scope="col" className="py-2 font-medium sm:pr-3">State</th>
                <th scope="col" className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Count</th>
                <th scope="col" className="hidden py-2 font-medium sm:table-cell">Note</th>
              </tr>
            </thead>
            <tbody>
              {data.availability.map((row) => {
                const count = row.key === 'textbook_text' ? `${row.count.toLocaleString('en-IN')} characters` : row.total === null ? String(row.count) : `${row.count} of ${row.total}`;
                return (
                  <tr key={row.key} className="border-b border-border align-top last:border-0 sm:align-middle">
                    <th scope="row" className="py-2 pr-3 font-medium text-foreground">
                      {row.label}
                      {/* A narrow screen has room for two columns: the note and the count move into them. */}
                      {row.detail ? <span className="mt-0.5 block text-xs font-normal text-muted-foreground sm:hidden">{row.detail}</span> : null}
                    </th>
                    <td className="py-2 whitespace-nowrap sm:pr-3">
                      <StatusBadge variant={STATUS[row.status].variant} label={STATUS[row.status].label} />
                      <span className="mt-1 block text-xs tabular-nums text-muted-foreground sm:hidden">{count}</span>
                    </td>
                    <td className="hidden py-2 pr-3 text-right tabular-nums sm:table-cell">{count}</td>
                    <td className="hidden py-2 text-xs text-muted-foreground sm:table-cell">{row.detail}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Gaps" description="Anything listed here is left out of an offline video. Nothing is written to fill it.">
        {data.gaps.length === 0 ? (
          <Nothing>No gaps were found.</Nothing>
        ) : (
          <ul className="space-y-2">
            {data.gaps.map((gap) => {
              const { icon: Icon, label, tone } = SEVERITY[gap.severity];
              return (
                <li key={`${gap.code}-${gap.message}`} className="rounded-lg border border-border px-3 py-2">
                  <div className={`flex items-start gap-2 text-sm ${tone}`}>
                    <Icon size={16} className="mt-0.5 shrink-0" aria-hidden />
                    <p>
                      <span className="font-semibold">{label}: </span>
                      {gap.message}
                    </p>
                  </div>
                  {gap.items.length > 0 ? (
                    <details className="mt-1 pl-6 text-xs text-muted-foreground">
                      <summary className="cursor-pointer rounded outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Show {gap.items.length}</summary>
                      <ul className="mt-1 list-disc pl-4">
                        {gap.items.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {data.concepts.length > 0 ? (
        <Panel title="Concept intelligence sections" description="How many of the chapter's concepts have each section.">
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {data.section_coverage.map((section) => (
              <li key={section.key} className="flex justify-between gap-2 border-b border-border py-1">
                <span className={section.concepts === 0 ? 'text-muted-foreground' : 'text-foreground'}>{section.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {section.concepts} of {section.total}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
