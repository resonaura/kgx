/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { colorToken, mixColor, type SemanticColorToken, type UiStyleSpec } from '@kgx/ir';
import type { SyntaxTheme, SyntaxTokenAppearance, SyntaxTokenRole } from './types.js';

/** A hue as thin letters: with some ink in it, so that it reads on white as well as on black. */
const written = (hue: SemanticColorToken) =>
  mixColor(colorToken(hue), colorToken('textPrimary'), 0.28);

/**
 * Default syntax palette backed strictly by KGX global semantic color tokens (`hue*`,
 * `text*`, `success`, `critical`), adapting automatically across dark/light modes and themes.
 */
export const DEFAULT_SYNTAX_THEME: SyntaxTheme = {
  plain: { color: colorToken('textPrimary') },
  comment: { color: colorToken('textMuted') },
  keyword: { color: written('hueViolet'), weight: 600 },
  operator: { color: written('hueCyan') },
  string: { color: written('hueGreen') },
  number: { color: written('hueAmber') },
  type: { color: written('hueTeal'), weight: 500 },
  function: { color: written('hueBlue'), weight: 500 },
  property: { color: written('hueCyan') },
  variable: { color: written('hueRose') },
  constant: { color: written('hueOrange') },
  macro: { color: written('hueOrange'), weight: 600 },
  tag: { color: written('hueRed'), weight: 500 },
  regexp: { color: written('hueCyan') },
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
