// Text service of the v2 engine: script detection, grapheme clusters, measuring, line breaking, fitting, the whiteboard writer and typeset rich text.
// Other packs import from here and never position glyphs by hand.
export {scriptOf, scriptsIn, scriptRuns, scriptCounts, isIndic, langOfScript, scriptOfCodePoint} from './script.ts';
export type {TextScript} from './script.ts';
export {splitGraphemes, graphemeOffsets, graphemeCount, isClusterBoundary, splitWords} from './graphemes.ts';
export {fitText, defaultLineHeight} from './fit.ts';
export type {FitInput, FitResult} from './fit.ts';
export {breakLines, breakParagraph} from './wrap.ts';
export {defaultMeasurer, canvasMeasurer, estimateMeasurer, FONT_ROLES} from './measure.ts';
export type {Measurer, FontSpec, FontRole} from './measure.ts';
export {layoutWrite, wordRects} from './layout.ts';
export type {LineSpec, Laid, LaidLine, LayoutOpts} from './layout.ts';
export {naturalWriteMsText} from './pace.ts';
export {markStrokes, MARK_KINDS} from './hand-shapes.ts';
export type {MarkSpec, MarkKind} from './hand-shapes.ts';
export {useTextReady} from './ready.ts';
export {HandWrite, WriteBlock, naturalWriteMs} from './handwrite.tsx';
export type {HandWriteProps, WriteBlockProps, WriteItem} from './handwrite.tsx';
export {PenTip} from './pen.tsx';
export {RichText, TypeLines} from './rich-text.tsx';
export type {RichTextProps, TypeLinesProps, WordHighlight} from './rich-text.tsx';
