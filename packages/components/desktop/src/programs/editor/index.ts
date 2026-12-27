/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { EditorApp } from './app.js';
export {
  exportDocumentBytes,
  openDocumentBytes,
  readDoc,
  readDocx,
  readHtmlDocument,
  readMarkdownBlocks,
  readOdt,
  readRtf,
  writeDocx,
  writeHtmlDocument,
  writeMarkdownBlocks,
  writeOdt,
  writePlainBlocks,
  writeRtf,
  type DecodedDocument,
  type ExportedDocument,
} from './formats/index.js';
export {
  EDITOR_ACCEPT,
  type DiskEntry,
  type DiskPlace,
  type EditorDisk,
  type EditorHost,
  type OpenedDocumentFile,
} from './host.js';
export { editorMenus } from './menus.js';
export {
  asciiToMermaid,
  isAsciiDiagram,
  layoutFlowchart,
  parseFlowchart,
  resolveDiagramGraph,
  type DiagramEdge,
  type DiagramGraph,
  type DiagramNode,
  type FlowchartLayout,
} from './markdown/diagram.js';
export {
  markdownListNumbers,
  parseMarkdownDocument,
  readMarkdownInline,
} from './markdown/parse.js';
export {
  deleteMarkdownLines,
  insertMarkdownBlockAfter,
  insertMarkdownLink,
  patchMarkdownLines,
  serializeAlert,
  serializeCodeBlock,
  serializeHeading,
  serializeImage,
  serializeListItem,
  serializeTable,
  toggleInlineWrap,
  toggleMarkdownPrefix,
  toggleTaskLine,
  wrapMarkdownSelection,
} from './markdown/patch.js';
export {
  computeEditorScrollTarget,
  computePreviewScrollTarget,
  ScrollSyncController,
  type SyncBlockEntry,
} from './markdown/scroll-sync.js';
export {
  expandEmojiShortcodes,
  type AlertKind,
  type ColumnAlign,
  type MarkdownBlock,
} from './markdown/types.js';
export {
  allLanguages,
  detectDocument,
  detectLineEnding,
  languageLabel,
  POPULAR_LANGUAGES,
  type DetectionResult,
} from './model/detect.js';
export {
  computeSmartEnter,
  convertIndentation,
  detectIndentation,
  findMatchingBracket,
  leadingWhitespace,
  lineCommentFor,
  toggleLineComments,
  visualIndentColumns,
} from './model/indent.js';
export {
  documentStats,
  extractOutline,
  type DocumentStats,
  type OutlineItem,
} from './model/outline.js';
export {
  blocksToSource,
  DEFAULT_PREFERENCES,
  sourceToBlocks,
  type Block,
  type DocumentFormat,
  type DocumentMode,
  type EditorPreferences,
  type ExportFormat,
  type IndentConfig,
  type LineEnding,
} from './model/types.js';
export { EditorSession, type EditorState, type EditorTab } from './session.js';
