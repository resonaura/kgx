/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

/** Colours for one syntax capture class each. Every field is a CSS colour. */
export interface SyntaxTheme {
  comment?: string
  keyword?: string
  string?: string
  stringSpecial?: string
  escape?: string
  number?: string
  boolean?: string
  typeName?: string
  typeBuiltin?: string
  constructor?: string
  function?: string
  functionBuiltin?: string
  macroName?: string
  property?: string
  constant?: string
  variable?: string
  variableSpecial?: string
  parameter?: string
  operator?: string
  punctuation?: string
  tag?: string
  attribute?: string
  label?: string
  invalid?: string
}

/**
 * Every number that decides layout in the native text components.
 *
 * These live in the theme, not in Rust constants, so tuning a row height or a
 * heading scale is a framework render and needs no native rebuild.
 */
export interface KazumiGXMetrics {
  // Code blocks. Shared by <code> and the markdown fenced block.
  codeTextSize?: number
  codeLineHeight?: number
  codeGutterDigitWidth?: number
  codeGutterPaddingRight?: number
  codeGutterMinWidth?: number

  // Diffs
  diffTextSize?: number
  diffLineHeight?: number
  diffFileHeaderHeight?: number
  diffHunkHeaderHeight?: number
  diffNoticeHeight?: number
  diffBodyBottomPad?: number
  diffGutterWidth?: number
  diffMarkerWidth?: number
  diffAccentBarWidth?: number
  diffRowPaddingX?: number

  // Markdown
  mdTextSize?: number
  mdLineHeight?: number
  mdBlockGap?: number
  /** `[h1, h2, h3, h4to6]`. A shorter array leaves the rest at their defaults. */
  mdHeadingSizes?: number[]
  mdHeadingLineHeights?: number[]
  mdTableCellPadding?: number
  mdTableMinColumnWidth?: number
  mdTableMinColumnContent?: number
  mdInlineCodeRadius?: number
  /**
   * The fenced-block card. `<code>` paints no card, so these are
   * markdown-only: style a `<code>` block with its own `style` prop instead.
   */
  mdCodePaddingX?: number
  mdCodePaddingY?: number
  mdCodeRadius?: number
  mdCodeHeaderPaddingY?: number
  mdCodeHeaderTextSize?: number
}

/** Caret shape, glow and animation for native text editors. */
export interface KazumiGXCaretStyle {
  /** `"glow"` (default) paints the caret with a soft halo. */
  variant?: "plain" | "glow" | "prismatic"
  /** `"text"` (default) sizes the caret by the letters, `"line"` by the height of the line. */
  fit?: "text" | "line"
  /** CSS colour; defaults to the theme caret (which defaults to the text colour). */
  color?: string
  /** CSS colour for the halo; defaults to the caret colour. */
  glowColor?: string
  /** Halo spread in pixels. Defaults to 6. */
  glowRadius?: number
  /** Halo opacity multiplier. Defaults to 0.55. */
  glowIntensity?: number
  /** Caret bar width in pixels, beside letters of 14 with `fit: "text"`. Defaults to 2. */
  width?: number
  /** Corner radius in pixels; defaults to a pill (`width / 2`). */
  radius?: number
  /** `"pulse"` (default) is a soft opacity breath; `"blink"` is hard on/off. */
  animation?: "pulse" | "blink" | "steady"
  /** Full pulse/blink period in milliseconds. Defaults to 1060. */
  periodMs?: number
  /** Lowest opacity reached by `pulse`. Defaults to 0.3. */
  minOpacity?: number
  /** One full prismatic hue rotation in milliseconds. Defaults to 2400. */
  cycleMs?: number
  /** Starting prismatic hue in degrees. Defaults to 210. */
  hueStart?: number
  /** Hue difference between the top and bottom gradient stops. Defaults to 140. */
  hueSpan?: number
  /** Saturation (0..1) of the prismatic gradient. Defaults to 0.85. */
  saturation?: number
  /** OKLCH lightness override; resolved per dark/light appearance when omitted. */
  lightness?: number
  /** Prismatic gradient angle in degrees; 180 is top-to-bottom. Defaults to 180. */
  angle?: number
}

/**
 * Theme tokens for the native text components. Every field is optional and
 * layers on top of the built-in dark theme (or light, via `appearance`).
 */
export interface KazumiGXTheme {
  appearance?: "dark" | "light"
  bg?: string
  border?: string
  text?: string
  textMuted?: string
  textFaint?: string
  textDim?: string
  accent?: string
  caret?: string
  /** Selection wash colour; defaults to the accent at 35% alpha. */
  selection?: string
  /** Caret shape, glow and animation; defaults to a soft glowing text-coloured pulse. */
  caretStyle?: KazumiGXCaretStyle
  codeText?: string
  codeWash?: string
  diffAdd?: string
  diffDel?: string
  diffHunkBg?: string
  fontSans?: string
  fontMono?: string
  syntax?: SyntaxTheme
  metrics?: KazumiGXMetrics
}
