/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export {
  highlightCode,
  listSyntaxLanguages,
  registerSyntaxLanguage,
  resolveSyntaxLanguage,
} from './engine.js';
export { tokenizeGeneric } from './generic.js';
export {
  CodeHighlight,
  SyntaxThemeProvider,
  useSyntaxTheme,
  type CodeHighlightProps,
} from './highlight.js';
export { createSyntaxTheme, DEFAULT_SYNTAX_THEME, syntaxTokenStyle } from './theme.js';
export type {
  HighlightResult,
  SyntaxTheme,
  SyntaxToken,
  SyntaxTokenAppearance,
  SyntaxTokenRole,
} from './types.js';
