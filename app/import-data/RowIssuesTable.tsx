'use client';

import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export type RowIssue = { row: number; status: 'failed' | 'skipped'; reason: string };

// A leading = + - @ makes a spreadsheet read the cell as a formula, and reasons can
// echo values from the uploaded file.
const csvCell = (value: string | number) => {
  const text = String(value);
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

function downloadCsv(issues: RowIssue[]) {
  const lines = [
    ['Row in file', 'Result', 'Reason'].map(csvCell).join(','),
    ...issues.map((i) => [i.row, i.status === 'failed' ? 'Not imported' : 'Skipped', i.reason].map(csvCell).join(',')),
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'import-issues.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export default function RowIssuesTable({ issues }: { issues: RowIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <section className="mt-6 overflow-hidden rounded-xl border border-slate-200" aria-label="Rows that were not imported">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-slate-50 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Rows that were not imported</h3>
          <p className="text-xs text-slate-500">
            Row numbers match your file, where row 1 is the header. Fix these rows and import the file again.
          </p>
        </div>
        <Button variant="outline" size="sm" className="gap-2" onClick={() => downloadCsv(issues)}>
          <Download className="size-4" />
          Download list
        </Button>
      </div>
      <div className="max-h-[360px] overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[110px]">Row in file</TableHead>
              <TableHead className="w-[140px]">Result</TableHead>
              <TableHead>Reason</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {issues.map((issue) => (
              <TableRow key={`${issue.row}-${issue.status}`}>
                <TableCell className="font-mono text-sm tabular-nums">{issue.row}</TableCell>
                <TableCell>
                  <Badge variant={issue.status === 'failed' ? 'destructive' : 'secondary'}>
                    {issue.status === 'failed' ? 'Not imported' : 'Skipped'}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm text-slate-700">{issue.reason}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
