/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Optional xterm terminal widget for the KGX engine renderer: @xterm/headless state painted onto a
 * Skia canvas from @kgx/renderer-canvas.
 */

export { KgxXtermEngine, type KgxXtermEngineOptions } from './engine.js';
export {
  encodeBracketedPaste,
  encodeTerminalKeyEvent,
  type TerminalKeyInput,
  type TerminalKeyModes,
  type TerminalKeyOutcome,
} from './keymap.js';
export {
  extractPlainText,
  extractSelectionText,
  isCellSelected,
  normalizeSelection,
  searchBufferLines,
  selectWordAt,
  type BufferCellPos,
  type BufferSearchMatch,
  type BufferSearchResult,
  type BufferSelection,
} from './search.js';
export { KgxXtermTerminal, type KgxXtermHandle, type KgxXtermTerminalProps } from './surface.js';
export type { TerminalSearchOptions } from './options.js';
export {
  resolvePaletteIndex,
  resolveTerminalPalette,
  rgbIntToCss,
  type TerminalPalette,
} from './theme.js';
