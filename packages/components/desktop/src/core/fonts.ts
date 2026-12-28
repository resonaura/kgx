/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ThemePalette } from '@kgx/ir';

/** System typography roles controlled by the Fonts app and applied across the desktop. */
export interface FontRoles {
  readonly ui: string;
  readonly mono: string;
  readonly emoji: string;
}

export const DEFAULT_FONT_ROLES: FontRoles = {
  ui: 'Inter',
  mono: 'JetBrains Mono',
  emoji: 'Yuzu Color Emoji',
};

/** Ordered multi-script fallback chain bundled with YuzuOS (all OFL-1.1). */
export const YUZU_SCRIPT_FALLBACKS: readonly string[] = [
  'Inter',
  'Noto Sans Arabic',
  'Noto Sans Hebrew',
  'Noto Sans Devanagari',
  'Noto Sans Thai',
  'Noto Sans Armenian',
  'Noto Sans Georgian',
  'Noto Sans Bengali',
  'Noto Sans Tamil',
  'Noto Sans Ethiopic',
  'Noto Sans Cherokee',
  'Noto Sans Canadian Aboriginal',
  'Noto Sans Osage',
  'Noto Sans Khmer',
  'Noto Sans Lao',
  'Noto Sans Myanmar',
  'Noto Sans Gujarati',
  'Noto Sans Gurmukhi',
  'Noto Sans Kannada',
  'Noto Sans Malayalam',
  'Noto Sans Telugu',
  'Noto Sans Sinhala',
  'Noto Sans Oriya',
  'Noto Sans Tifinagh',
  'Noto Sans NKo',
  'Noto Sans Adlam',
  'Noto Sans Thaana',
  'Noto Sans Syriac',
  'Noto Sans Mongolian',
  'Noto Sans Ol Chiki',
  'Noto Sans Vai',
  'Noto Sans Yi',
  'Noto Sans Meetei Mayek',
  'Noto Sans Chakma',
  'Noto Serif Tibetan',
  'Noto Sans JP',
  'Noto Sans KR',
  'Noto Sans SC',
  'Noto Sans TC',
];

function quoteFamily(name: string): string {
  const clean = name.trim().replace(/["']/g, '');
  return /\s/.test(clean) ? `"${clean}"` : clean;
}

function dedupeStack(names: readonly string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const clean = name.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(
      clean.startsWith('-') ||
        clean === 'sans-serif' ||
        clean === 'monospace' ||
        clean === 'ui-monospace'
        ? clean
        : quoteFamily(clean),
    );
  }
  return out.join(', ');
}

/** Builds full cross-script + emoji CSS/engine font stacks for the active YuzuOS font roles. */
export function buildFontStacks(
  roles: FontRoles = DEFAULT_FONT_ROLES,
): ThemePalette['fontFamilies'] {
  const ui = roles.ui.trim() || DEFAULT_FONT_ROLES.ui;
  const mono = roles.mono.trim() || DEFAULT_FONT_ROLES.mono;
  const emoji = roles.emoji.trim() || DEFAULT_FONT_ROLES.emoji;

  const sans = dedupeStack([
    ui,
    ...YUZU_SCRIPT_FALLBACKS,
    emoji,
    'Yuzu Color Emoji',
    'Apple Color Emoji',
    'Segoe UI Emoji',
    'Noto Color Emoji',
    '-apple-system',
    'BlinkMacSystemFont',
    'sans-serif',
  ]);

  const monoStack = dedupeStack([
    mono,
    'JetBrains Mono',
    'Fira Code',
    emoji,
    'Yuzu Color Emoji',
    'ui-monospace',
    'Menlo',
    'Consolas',
    'monospace',
  ]);

  const emojiStack = dedupeStack([
    emoji,
    'Yuzu Color Emoji',
    'Apple Color Emoji',
    'Segoe UI Emoji',
    'Noto Color Emoji',
    'sans-serif',
  ]);

  return {
    sans,
    display: sans,
    mono: monoStack,
    emoji: emojiStack,
  };
}
