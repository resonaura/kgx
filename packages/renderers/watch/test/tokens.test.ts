/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFileSync, writeFileSync } from 'node:fs';
import { exportThemeData, resolveTheme } from '@kgx/theme';
import { base } from '@kgx/theme-base';
import { describe, expect, it } from 'vitest';
import { kotlinTokens, swiftTokens, watchTokens } from '../src/index.js';

const tokens = watchTokens(exportThemeData(resolveTheme(base, { appearance: 'dark' })));
const files = [
  ['apple/Sources/KgxWatch/Tokens.swift', swiftTokens(tokens)],
  ['android/src/main/kotlin/dev/kazumigx/watch/Tokens.kt', kotlinTokens(tokens)],
] as const;

/** Contrast after WCAG, of a colour on the black of a watch. */
function onBlack(hex: string): number {
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => {
    const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) / 0.05;
}

describe('the tokens of a theme for a watch', () => {
  // WRITE_TOKENS=1 writes them after a change of the theme.
  it.each(files)('are in %s as the theme has them now', (file, code) => {
    const path = new URL(`../${file}`, import.meta.url);
    if (process.env.WRITE_TOKENS) writeFileSync(path, code);
    expect(readFileSync(path, 'utf8')).toBe(code);
  });

  it('can be read on black', () => {
    const { textPrimary, textSecondary, warning, critical, success } = tokens.colors;
    expect(onBlack(textPrimary)).toBeGreaterThan(12);
    for (const color of [textSecondary, warning, critical, success])
      expect(onBlack(color)).toBeGreaterThan(4.5);
  });

  it('come only from a dark theme', () => {
    const light = exportThemeData(resolveTheme(base, { appearance: 'light' }));
    expect(() => watchTokens(light)).toThrow('dark');
  });
});
