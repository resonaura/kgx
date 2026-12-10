/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { describe, expect, it } from 'vitest';
import { darkThemeTokens, getThemeTokens, lightThemeTokens } from '../src/tokens/index.js';

describe('theme tokens', () => {
  it('provides complete dark and light tokens with consistent keys', () => {
    expect(darkThemeTokens.mode).toBe('dark');
    expect(lightThemeTokens.mode).toBe('light');
    expect(darkThemeTokens.colors.background).toBe('#0d0f12');
    expect(lightThemeTokens.colors.background).toBe('#f9fafb');
    expect(darkThemeTokens.typography.fontSize.body).toBe('14px');
    expect(darkThemeTokens.spacing[16]).toBe('16px');
    expect(darkThemeTokens.radii.lg).toBe('16px');
    expect(getThemeTokens('dark')).toEqual(darkThemeTokens);
    expect(getThemeTokens('light')).toEqual(lightThemeTokens);
  });
});
