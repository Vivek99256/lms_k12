'use client';

import { ArrowLeft, CheckCircle2, Circle, LoaderCircle, Upload } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import AlertBanner from './AlertBanner';

type TableField = { field: string; display_field: string; is_required: number };

const SKIP = '0';

export default function SetDefaultsStep({
  totalRows,
  headers,
  sampleRow,
  tableFields,
  mapping,
  customText,
  processing,
  onMappingChange,
  onCustomTextChange,
  onBack,
  onImport,
}: {
  totalRows: number;
  headers: string[];
  sampleRow: string[] | undefined;
  tableFields: TableField[];
  mapping: Record<number, string>;
  customText: Record<number, string>;
  processing: boolean;
  onMappingChange: (index: number, field: string) => void;
  onCustomTextChange: (index: number, value: string) => void;
  onBack: () => void;
  onImport: () => void;
}) {
  const mappedFields = new Set(Object.values(mapping).filter((v) => v !== SKIP));
  const mappedCount = headers.filter((_, idx) => (mapping[idx] ?? SKIP) !== SKIP).length;
  const progress = headers.length ? (mappedCount / headers.length) * 100 : 0;
  const missingRequired = tableFields.filter((f) => f.is_required && !mappedFields.has(f.field));
  const labelFor = (field: string) => tableFields.find((f) => f.field === field)?.display_field ?? field;

  return (
    <Card className="bg-white shadow-sm">
      <CardHeader className="border-b">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Step 3</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-xl">
            Set defaults
            <Badge variant="secondary">{totalRows} rows detected</Badge>
          </CardTitle>
          <div className="w-full max-w-[260px]">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-slate-500">Columns mapped</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {mappedCount} / {headers.length}
              </span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-slate-200"
              role="progressbar"
              aria-label="Columns mapped"
              aria-valuemin={0}
              aria-valuemax={headers.length}
              aria-valuenow={mappedCount}
            >
              <div className="h-full rounded-full bg-indigo-600 transition-[width]" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {missingRequired.length > 0 && (
          <div className="border-b px-4 py-3">
            <AlertBanner variant="warning" title="Required fields not mapped yet">
              Choose a column for: {missingRequired.map((f) => f.display_field).join(', ')}.
            </AlertBanner>
          </div>
        )}

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[56px]">
                  <span className="sr-only">Mapped</span>
                </TableHead>
                <TableHead>CSV column</TableHead>
                <TableHead>Sample value</TableHead>
                <TableHead className="w-[240px]">Map to field</TableHead>
                <TableHead className="w-[220px]">Override value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {headers.map((header, idx) => {
                const selected = mapping[idx] ?? SKIP;
                const isMapped = selected !== SKIP;
                const sample = sampleRow?.[idx];
                return (
                  <TableRow key={idx} className={cn(isMapped && 'bg-indigo-50/40')}>
                    <TableCell>
                      {isMapped ? (
                        <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Circle className="size-4 text-slate-300" aria-hidden="true" />
                      )}
                      <span className="sr-only">{isMapped ? 'Mapped' : 'Not mapped'}</span>
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-sm font-medium text-slate-900">{header}</span>
                      <span className="ml-2 font-mono text-[11px] text-slate-400">#{idx + 1}</span>
                    </TableCell>
                    <TableCell className="max-w-[260px]">
                      {sample ? (
                        <span className="inline-block max-w-full truncate rounded-md bg-slate-100 px-2 py-0.5 align-middle font-mono text-xs text-slate-700">
                          {sample}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Empty in first row</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Select value={selected} onValueChange={(val) => { if (val) onMappingChange(idx, val); }}>
                        <SelectTrigger className="h-9" aria-label={`Map ${header} to field`}>
                          <SelectValue>
                            {(value: string) =>
                              !value || value === SKIP ? (
                                <span className="text-slate-400">Skip this column</span>
                              ) : (
                                labelFor(value)
                              )
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={SKIP}>Skip this column</SelectItem>
                          {tableFields.map((field) => (
                            <SelectItem
                              key={field.field}
                              value={field.field}
                              // One file column per field: a taken field is unavailable elsewhere.
                              disabled={mappedFields.has(field.field) && selected !== field.field}
                            >
                              {field.display_field}
                              {field.is_required ? ' (required)' : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input
                        className="h-9 text-xs"
                        placeholder="Use value from file"
                        aria-label={`Override value for ${header}`}
                        value={customText[idx] ?? ''}
                        onChange={(e) => onCustomTextChange(idx, e.target.value)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <div className="flex items-center justify-between border-t px-4 py-3">
          <Button variant="ghost" onClick={onBack} className="gap-2">
            <ArrowLeft className="size-4" /> Back
          </Button>
          <div className="flex items-center gap-3">
            <Button
              onClick={onImport}
              disabled={processing}
              className="gap-2 bg-indigo-600 hover:bg-indigo-700"
            >
              {processing ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}
              {processing ? 'Importing…' : `Import ${totalRows} rows`}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
