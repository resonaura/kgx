/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { encodeMouse, type MouseReport, type MouseTracking } from './input/mouse.js';
export * from './input/keys.js';
export type { TerminalSearchOptions } from './state/options.js';
export type { CellColor, Row, Run } from './state/rows.js';
export {
  Screen,
  type Cursor,
  type CursorShape,
  type Picture,
  type ScreenOptions,
  type Span,
} from './state/screen.js';
export * from './state/search.js';
export * from './theme.js';
export {
  Console,
  type ConsoleCommand,
  type ConsoleHandle,
  type ConsoleProps,
} from './view/console.js';
