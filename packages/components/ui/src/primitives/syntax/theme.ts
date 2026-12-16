/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { colorToken, type UiStyleSpec } from '@kgx/ir';
import type { SyntaxTheme, SyntaxTokenAppearance, SyntaxTokenRole } from './types.js';

/**
 * Default syntax palette backed strictly by KGX global semantic color tokens (`hue*`,
 * `text*`, `success`, `critical`), adapting automatically across dark/light modes and themes.
 */
export const DEFAULT_SYNTAX_THEME: SyntaxTheme = {
  plain: { color: colorToken('textPrimary') },
  comment: { color: colorToken('textMuted') },
  keyword: { color: colorToken('hueViolet'), weight: 600 },
  operator: { color: colorToken('hueCyan') },
  string: { color: colorToken('hueGreen') },
  number: { color: colorToken('hueAmber') },
  type: { color: colorToken('hueTeal'), weight: 500 },
  function: { color: colorToken('hueBlue'), weight: 500 },
  property: { color: colorToken('hueCyan') },
  variable: { color: colorToken('hueRose') },
  constant: { color: colorToken('hueOrange') },
  macro: { color: colorToken('hueOrange'), weight: 600 },
  tag: { color: colorToken('hueRed'), weight: 500 },
  regexp: { color: colorToken('hueCyan') },
  punctuation: { color: colorToken('textSecondary') },
  added: { color: colorToken('success'), weight: 500 },
  removed: { color: colorToken('critical'), weight: 500 },
};

/** Derives a custom `SyntaxTheme` by selectively overriding semantic roles over the global palette. */
export function createSyntaxTheme(
  overrides: Partial<Record<SyntaxTokenRole, SyntaxTokenAppearance>> = {},
): SyntaxTheme {
  return { ...DEFAULT_SYNTAX_THEME, ...overrides };
}

/** Builds the renderer-neutral `UiStyleSpec` for a highlighted code token span. */
export function syntaxTokenStyle(
  role: SyntaxTokenRole,
  theme: SyntaxTheme = DEFAULT_SYNTAX_THEME,
  fontSize = 12.5,
  lineHeight = 1.55,
): UiStyleSpec {
  const entry = theme[role] ?? theme.plain;
  return {
    layout: { flexShrink: 0 },
    typography: {
      fontFamily: 'mono',
      size: fontSize,
      lineHeight,
      whiteSpace: 'pre',
      color: entry.color,
      ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
    },
  };
}
