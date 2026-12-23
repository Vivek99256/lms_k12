'use client';

// ---------------------------------------------------------------------------
// The Exams tab's PDF affordances: a template picker beside the toolbar
// buttons, and a per-row action that turns that exam into a question paper.
//
// This is the same engine the Question paper templates tab uses -- the chosen
// blueprint, the exam's own questions from the ERP, and the signed-in school's
// letterhead. Nothing about the paper is typed in or stubbed here.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ExternalLink, FileDown, Loader2 } from 'lucide-react';
import { splitSectionsByContent } from '@/lib/question-paper/sections';
import { validateResolvedPaper } from '@/lib/question-paper/validation';
import { buildSessionContext, createAuthHeaders } from '@/lib/erp-client';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { fetchPaperContext, fetchTemplateIndex, readSchoolBranding } from './api';
import { generateQuestionPaperPdf } from './pdf';
import { resolvePaper } from './resolve';
import type { QuestionPaperTemplate } from './types';

function templateKey(template: QuestionPaperTemplate): string {
  return template.is_preset ? `preset:${template.preset_key}` : `template:${template.id}`;
}

export type ExamPaperPdfController = ReturnType<typeof useExamPaperPdf>;

/**
 * Loads the school's templates once for the Exams tab and exposes the one
 * action the table needs: turn paper `paperId` into a PDF.
 */
export function useExamPaperPdf() {
  const [templates, setTemplates] = useState<QuestionPaperTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState('');
  const [busyPaperId, setBusyPaperId] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);

      try {
        const index = await fetchTemplateIndex();

        if (cancelled) return;

        // The school's own templates first, then the built-in examples, so a
        // school that has saved one lands on it by default.
        const all = [...index.templates, ...index.presets];
        setTemplates(all);
        setSelectedKey((current) => current || (all[0] ? templateKey(all[0]) : ''));
      } catch (loadError) {
        if (cancelled) return;
        setError(
          loadError instanceof Error ? loadError.message : 'Couldn’t load question paper templates.'
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    queueMicrotask(() => void load());

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedTemplate = useMemo(
    () => templates.find((template) => templateKey(template) === selectedKey) ?? templates[0] ?? null,
    [templates, selectedKey]
  );

  const generate = useCallback(
    async (paperId: number, examName: string) => {
      if (!selectedTemplate || !paperId) return;

      setBusyPaperId(paperId);
      setError('');

      try {
        const context = await fetchPaperContext(paperId);

        if (context.questions.length === 0) {
          throw new Error(
            'This exam has no questions on file, so there is nothing to put on a question paper.'
          );
        }

        // Sections that match nothing are left off the paper, so a template
        // whose sections all come up empty would export a letterhead and
        // nothing else. Say so instead, and name the template at fault.
        const placed = resolvePaper(selectedTemplate.blueprint, context, readSchoolBranding());

        if (splitSectionsByContent(placed.sections).printable.length === 0) {
          throw new Error(
            `No section of “${selectedTemplate.name}” matched a question in this exam, so the paper `
              + 'would print empty. Choose another template, or widen its sections.'
          );
        }

        const validation = validateResolvedPaper(context, placed);
        if (!validation.valid) {
          throw new Error(
            `Cannot generate question paper PDF with “${selectedTemplate.name}”: ${validation.errors.join(' ')}`
          );
        }

        await generateQuestionPaperPdf({
          blueprint: selectedTemplate.blueprint,
          context,
          branding: readSchoolBranding(),
          fileName: examName || context.paper.paper_name || 'question-paper',
        });
      } catch (pdfError) {
        setError(
          pdfError instanceof Error ? pdfError.message : 'Couldn’t generate the question paper.'
        );
      } finally {
        setBusyPaperId(null);
      }
    },
    [selectedTemplate]
  );

  return {
    templates,
    loading,
    selectedKey: selectedTemplate ? templateKey(selectedTemplate) : '',
    setSelectedKey,
    selectedTemplate,
    generate,
    busyPaperId,
    error,
    dismissError: () => setError(''),
  };
}

/** Which layout the row-level PDF action will use. */
export function QuestionPaperTemplateSelect({
  controller,
}: {
  controller: ExamPaperPdfController;
}) {
  const { templates, loading, selectedKey, setSelectedKey } = controller;

  return (
    <div className="relative">
      <select
        value={selectedKey}
        onChange={(event) => setSelectedKey(event.target.value)}
        disabled={loading || templates.length === 0}
        aria-label="Question paper template"
        title="Layout used by the PDF action on each exam"
        className="h-10 min-w-[200px] appearance-none rounded-[10px] border border-[#CFD9E6] bg-white px-3.5 pr-9 text-[14px] text-[#24324A] outline-none focus:border-[#7C6CF4] disabled:opacity-60"
      >
        {loading ? <option value="">Loading templates…</option> : null}
        {!loading && templates.length === 0 ? (
          <option value="">No paper templates</option>
        ) : null}
        {templates.map((template) => (
          <option key={templateKey(template)} value={templateKey(template)}>
            {template.name}
            {template.is_preset ? ' (example)' : ''}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7B8798]" />
    </div>
  );
}

const pdfButtonClassName =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-[8px] border border-[#CFD9E6] bg-white px-3 text-[12px] font-semibold text-[#5846EA] transition hover:border-[#5846EA] hover:bg-[#F5F4FF] disabled:cursor-not-allowed disabled:opacity-50';

/**
 * Opens the stored PDF in a new tab. The file route needs the bearer token, which a plain
 * new-tab navigation cannot send, so it is fetched with the session's headers and shown from a
 * blob URL. The tab is opened first, inside the click, so the browser does not treat it as a popup.
 */
async function openStoredPdf(href: string) {
  const tab = window.open('', '_blank');
  const say = (message: string) => {
    if (tab) tab.document.body.textContent = message;
    else window.alert(message);
  };
  say('Opening PDF…');

  try {
    const response = await fetch(href, {
      headers: { ...createAuthHeaders(buildSessionContext()), Accept: 'application/pdf, application/json' },
    });
    const type = response.headers.get('content-type') ?? '';

    if (!response.ok || !type.includes('pdf')) {
      const body = type.includes('json') ? ((await response.json().catch(() => null)) as { message?: string } | null) : null;
      throw new Error(body?.message || 'The PDF could not be opened.');
    }

    const url = URL.createObjectURL(await response.blob());
    if (tab) tab.location.href = url;
    else window.open(url, '_blank');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    say(error instanceof Error ? error.message : 'The PDF could not be opened.');
  }
}

/**
 * The per-row action: this exam, the chosen template, as a PDF.
 *
 * `openHref` is opt-in (Worksheet and Project pass it; Exam/tab 242 does
 * not), and turns the single "PDF" button into a two-option menu: "Open PDF"
 * opens the stored file straight in a new tab via `openHref`, while "Download
 * PDF" keeps the existing template-driven generate-and-save behaviour.
 */
export function ExamPdfButton({
  controller,
  paperId,
  examName,
  openHref,
}: {
  controller: ExamPaperPdfController;
  paperId: number;
  examName: string;
  openHref?: string;
}) {
  const busy = controller.busyPaperId === paperId;
  const disabled = busy || !controller.selectedTemplate || !paperId;
  const downloadTitle = controller.selectedTemplate
    ? `Question paper PDF using "${controller.selectedTemplate.name}"`
    : 'Choose a question paper template first';

  if (!openHref) {
    return (
      <button
        type="button"
        onClick={() => void controller.generate(paperId, examName)}
        disabled={disabled}
        title={downloadTitle}
        className={pdfButtonClassName}
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
        PDF
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={busy}
        title={`Question paper PDF for ${examName || 'this paper'}`}
        className={pdfButtonClassName}
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
        PDF
        <ChevronDown size={12} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => void openStoredPdf(openHref)}>
          <ExternalLink size={14} />
          Open PDF
        </DropdownMenuItem>
        <DropdownMenuItem disabled={disabled} onClick={() => void controller.generate(paperId, examName)}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
          Download PDF
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Surfaces a failed export without disturbing the table. */
export function ExamPdfNotice({ controller }: { controller: ExamPaperPdfController }) {
  if (!controller.error) return null;

  return (
    <div className="flex items-start justify-between gap-3 rounded-[14px] border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-[14px] text-[#B91C1C]">
      <span>{controller.error}</span>
      <button
        type="button"
        onClick={controller.dismissError}
        className="shrink-0 text-[13px] font-semibold underline"
      >
        Dismiss
      </button>
    </div>
  );
}
