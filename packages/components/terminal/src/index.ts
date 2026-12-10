/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Optional xterm terminal widget for the KGX engine renderer: @xterm/headless state painted onto a
 * Skia canvas from @kazumigx/renderer-canvas.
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
