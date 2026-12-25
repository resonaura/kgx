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
  base64ToBytes,
  bytesToBase64,
  EDITOR_ACCEPT,
  type DiskEntry,
  type DiskPlace,
  type EditorDisk,
  type EditorHost,
  type OpenedDocumentFile,
} from './host.js';
export { editorMenus } from './menus.js';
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
