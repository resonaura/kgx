/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { CodeEditor } from './code-editor.js';
export type { CodeEditorProps } from './code-editor.js';
export { MarkdownEditor } from './markdown-editor.js';
export type { MarkdownEditorProps } from './markdown-editor.js';
export { MarkdownPreview } from './markdown-preview.js';
export type { MarkdownPreviewProps } from './markdown-preview.js';
export { FlowchartDiagram } from './diagram-view.js';
export type { FlowchartDiagramProps } from './diagram-view.js';
export { EditableTextBlock } from './preview-text.js';
export type { EditableTextBlockProps, EditableTextualBlock } from './preview-text.js';
export { EditableCodeBlock } from './preview-code.js';
export { EditableImageBlock, EditableMarkdownTable, EditableRuleBlock } from './preview-media.js';
export {
  ALERT_META,
  BlockMicroToolbar,
  DocumentPieces,
  InlineRuns,
  MicroButton,
  headingKindOf,
} from './preview-inline.js';
export {
  ScrollSyncController,
  computeEditorScrollTarget,
  computePreviewScrollTarget,
  writeViewportScrollTop,
} from './scroll-sync.js';
export type { RectBox, ScrollableHandle, SyncBlockEntry } from './scroll-sync.js';
export {
  markdownListNumbers,
  parseMarkdownDocument,
  readMarkdownInline,
} from './markdown-parse.js';
export {
  deleteSourceLines,
  insertSourceBlockAfter,
  patchSourceLines,
  serializeAlert,
  serializeBlockquote,
  serializeCodeBlock,
  serializeFootnote,
  serializeHeading,
  serializeImage,
  serializeListItem,
  serializeTable,
  toggleInlineWrap,
  toggleSourceTaskLine,
} from './markdown-patch.js';
export {
  asciiToMermaid,
  isAsciiDiagram,
  layoutFlowchart,
  parseFlowchart,
  resolveDiagramGraph,
} from './diagram.js';
export type {
  DiagramEdge,
  DiagramGraph,
  DiagramNode,
  FlowchartLayout,
  PositionedEdge,
  PositionedNode,
} from './diagram.js';
export {
  DOC_ACCENT,
  DOC_CLEAR,
  DOC_LINE_HEIGHT,
  docAccent,
  docBaseTypography,
  docCodeTypography,
  docHighlightColor,
  docRunTypography,
  docSizeOfKind,
  docTextColor,
  parseDocHexColor,
} from './look.js';
export { docHeadOf, docMiddleOf, docWordsOfRuns } from './words.js';
export {
  ALERT_KINDS,
  DOC_FONT_FAMILIES,
  DOC_HIGHLIGHTS,
  DOC_LISTS,
  DOC_STYLES,
  DOC_TEXT_COLORS,
  expandEmojiShortcodes,
} from './types.js';
export type {
  AlertKind,
  ColumnAlign,
  DocAlignment,
  DocBlockKind,
  DocFontFamily,
  DocHighlight,
  DocLineSpacing,
  DocMarks,
  DocRun,
  DocTextColor,
  MarkdownBlock,
  MarkdownEditorMode,
  MarkdownListKind,
  MdAlertBlock,
  MdBlockquoteBlock,
  MdCodeBlock,
  MdFootnoteBlock,
  MdHeadingBlock,
  MdImageBlock,
  MdListItemBlock,
  MdParagraphBlock,
  MdRuleBlock,
  MdTableBlock,
} from './types.js';
