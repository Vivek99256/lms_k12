import type { PdfExtractionPreviewPage } from './idms-api';

/** Which single-page view is asked for. Whole-document markdown or text is never an option. */
export type PageContentKind = 'markdown' | 'text';

export type PageContentState =
  /** Nothing is selected in Pages & Tables. */
  | { state: 'none_selected' }
  /** The page number is not in the extraction. */
  | { state: 'unknown_page' }
  /** The server did not send this field for the page (older extraction). */
  | { state: 'missing' }
  /** The page exists and has no content of this kind. */
  | { state: 'empty' }
  | { state: 'ok'; text: string };

export const NONE_SELECTED_MESSAGE = 'Select a page in Pages & Tables to see its content.';

export function findPage(pages: PdfExtractionPreviewPage[], selectedPage: number | null): PdfExtractionPreviewPage | null {
  if (selectedPage === null) return null;
  return pages.find((p) => p.page_number === selectedPage) ?? null;
}

/**
 * Content of ONE page for the Markdown and Selected text views. It never falls back to the whole-document
 * markdown or selected text: a page without its own markdown is reported as missing.
 */
export function pageContent(
  pages: PdfExtractionPreviewPage[],
  selectedPage: number | null,
  kind: PageContentKind,
): PageContentState {
  if (selectedPage === null) return { state: 'none_selected' };
  const page = findPage(pages, selectedPage);
  if (!page) return { state: 'unknown_page' };
  const value = kind === 'markdown' ? page.markdown : page.selected_text;
  if (value === undefined || value === null) return { state: 'missing' };
  if (value.trim() === '') return { state: 'empty' };
  return { state: 'ok', text: value };
}

/** Message shown instead of content for every state that is not 'ok'. */
export function pageContentMessage(result: PageContentState, kind: PageContentKind): string | null {
  switch (result.state) {
    case 'none_selected':
      return NONE_SELECTED_MESSAGE;
    case 'unknown_page':
      return 'The selected page is not part of this extraction. Choose another page.';
    case 'missing':
      return kind === 'markdown'
        ? 'Markdown for this page is not available in this extraction. Read the document again to generate it.'
        : 'Selected text for this page is not available in this extraction.';
    case 'empty':
      return kind === 'markdown' ? 'No Markdown was extracted on this page.' : 'No text was extracted on this page.';
    case 'ok':
      return null;
  }
}

/** Next selection when a row is clicked: the same page is collapsed (selection kept), another is expanded. */
export function toggleExpanded(expanded: number | null, clicked: number): number | null {
  return expanded === clicked ? null : clicked;
}
