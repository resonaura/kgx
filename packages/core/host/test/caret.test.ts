/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { describe, expect, it } from 'vitest';
import { Theme, colorToken, oklch, rgba } from '@kgx/ir';
import {
  resolveCaretCssColor,
  resolveColorToCss,
  resolvePaintColorToCss,
  resolveSelectionCssColor,
} from '../src/index.js';

const theme = Theme.default.forAppearance('dark');
const textPrimary = resolveColorToCss(theme.color('textPrimary'), theme, false);
const accent = resolveColorToCss(theme.color('accent'), theme, false);

describe('caret and selection CSS colour helpers', () => {
  it('resolves the caret colour from explicit paint, prismatic accent, or text', () => {
    expect(resolveCaretCssColor(undefined, theme, false)).toBe(textPrimary);
    expect(resolveCaretCssColor({ variant: 'glow' }, theme, false)).toBe(textPrimary);
    expect(resolveCaretCssColor({ variant: 'prismatic' }, theme, false)).toBe(accent);
    expect(resolveCaretCssColor({ variant: 'glow', color: '  #22c55e  ' }, theme, false)).toBe(
      '#22c55e',
    );
    expect(resolveCaretCssColor({ color: rgba(4, 5, 6, 1) }, theme, false)).toBe('rgb(4, 5, 6)');
    expect(resolveCaretCssColor({ color: rgba(4, 5, 6, 0.5) }, theme, true)).toBe(
      'rgba(4, 5, 6, 0.5)',
    );
    expect(resolveCaretCssColor({ color: oklch(0.6, 0.1, 200) }, theme, true)).toBe(
      'oklch(0.6 0.1 200 / 1)',
    );
  });

  it('resolves paint strings and falls back from blank strings to the theme text colour', () => {
    expect(resolvePaintColorToCss('', theme, false)).toBe(textPrimary);
    expect(resolvePaintColorToCss('   ', theme, false)).toBe(textPrimary);
    expect(resolvePaintColorToCss('  rgb(1, 2, 3)  ', theme, false)).toBe('rgb(1, 2, 3)');
    expect(resolvePaintColorToCss(colorToken('accent'), theme, false)).toBe(accent);
  });

  it('resolves the selection wash with explicit overrides and the 35% accent default', () => {
    const defaultSelection = resolveColorToCss(colorToken('accent', 0.35), theme, false);
    expect(resolveSelectionCssColor(undefined, theme)).toBe(defaultSelection);
    expect(resolveSelectionCssColor('  rgba(10, 20, 30, 0.4)  ', theme)).toBe(
      'rgba(10, 20, 30, 0.4)',
    );
    expect(resolveSelectionCssColor(rgba(10, 20, 30, 0.4), theme)).toBe('rgba(10, 20, 30, 0.4)');
    expect(resolveSelectionCssColor(colorToken('accent', 0.5), theme)).not.toBe(defaultSelection);
    expect(resolveSelectionCssColor(colorToken('accent', 0.5), theme, true)).toBe(
      resolveColorToCss(colorToken('accent', 0.5), theme, true),
    );
  });
});
