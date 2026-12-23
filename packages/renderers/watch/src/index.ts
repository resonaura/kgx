/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * The tokens of a theme for a watch. Neither watchOS nor Wear OS runs JavaScript, so the values
 * are written into Swift and Kotlin. The components in `apple` and `android` know only these.
 */

import type { ExportedThemeData } from '@kgx/theme';

type Colors = ExportedThemeData['colors'];

/** What a wrist needs of a palette. */
const COLORS = [
  'accent',
  'accentForeground',
  'textPrimary',
  'textSecondary',
  'success',
  'warning',
  'critical',
] as const satisfies readonly (keyof Colors)[];
type WatchColor = (typeof COLORS)[number];

export interface WatchTokens {
  readonly theme: string;
  readonly colors: Readonly<Record<WatchColor | 'tile' | 'tilePressed', string>>;
  /** Points on watchOS, dp on Wear OS. Text is larger than on a phone: it is read at a glance. */
  readonly sizes: {
    readonly tileRadius: number;
    readonly tileHeight: number;
    readonly gap: number;
    readonly inset: number;
    readonly title: number;
    readonly text: number;
    readonly caption: number;
    readonly value: number;
    readonly icon: number;
    /** The smallest thing that a finger has to hit. */
    readonly target: number;
  };
}

const hex = ({ rgba: [r, g, b, a] }: Colors[keyof Colors]): string =>
  [r, g, b, Math.round(a * 255)].map((part) => part.toString(16).padStart(2, '0')).join('');

/** A dark theme, as a watch shows it: on black, because that is a display that is off. */
export function watchTokens(theme: ExportedThemeData): WatchTokens {
  if (theme.appearance !== 'dark') throw new Error('A watch shows a dark theme.');
  const picked = Object.fromEntries(COLORS.map((name) => [name, hex(theme.colors[name])]));
  return {
    theme: theme.id,
    colors: {
      ...(picked as Record<WatchColor, string>),
      // White over black, so a tile stays a tile in every theme and in the ambient mode.
      tile: 'ffffff24',
      tilePressed: 'ffffff3d',
    },
    sizes: {
      tileRadius: 18,
      tileHeight: 56,
      gap: 6,
      inset: 10,
      title: 16,
      text: 15,
      caption: 13,
      value: 34,
      icon: 20,
      target: 44,
    },
  };
}

const NOTE = 'Written by @kgx/watch from the theme. Do not edit.';
const LICENSE = '/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */';

const channels = (value: string): readonly string[] =>
  [0, 2, 4, 6].map((at) => (Number.parseInt(value.slice(at, at + 2), 16) / 255).toFixed(4));

export function swiftTokens({ theme, colors, sizes }: WatchTokens): string {
  const color = ([name, value]: [string, string]) => {
    const [red, green, blue, opacity] = channels(value);
    return `    ${name}: Color(.sRGB, red: ${red}, green: ${green}, blue: ${blue}, opacity: ${opacity})`;
  };
  return [
    LICENSE,
    `// ${NOTE}`,
    'import SwiftUI',
    '',
    'extension WatchTheme {',
    `  /// The theme \`${theme}\`.`,
    '  public static let standard = WatchTheme(',
    Object.entries(colors).map(color).join(',\n'),
    '  )',
    '}',
    '',
    'enum WatchSize {',
    ...Object.entries(sizes).map(([name, value]) => `  static let ${name}: CGFloat = ${value}`),
    '}',
    '',
  ].join('\n');
}

export function kotlinTokens({ theme, colors, sizes }: WatchTokens): string {
  const color = ([name, value]: [string, string]) =>
    `  ${name} = Color(0x${(value.slice(6) + value.slice(0, 6)).toUpperCase()}),`;
  const text = new Set(['title', 'text', 'caption', 'value']);
  return [
    LICENSE,
    `// ${NOTE}`,
    'package dev.kazumigx.watch',
    '',
    'import androidx.compose.ui.graphics.Color',
    'import androidx.compose.ui.unit.dp',
    'import androidx.compose.ui.unit.sp',
    '',
    `/** The theme \`${theme}\`. */`,
    'public val StandardWatchTheme: WatchTheme = WatchTheme(',
    ...Object.entries(colors).map(color),
    ')',
    '',
    'internal object WatchSize {',
    ...Object.entries(sizes).map(
      ([name, value]) => `  val ${name} = ${value}.${text.has(name) ? 'sp' : 'dp'}`,
    ),
    '}',
    '',
  ].join('\n');
}
