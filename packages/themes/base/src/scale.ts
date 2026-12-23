/* SPDX-License-Identifier: Apache-2.0. */
import { rgba, type ColorValue, type SemanticColorToken } from '@kgx/ir';

export const rgb = (value: number) => rgba(value >> 16, (value >> 8) & 255, value & 255);

/** Keep opaque desktop surfaces and all consumers of the accent in sync. */
export function surfaceScale(scale: {
  canvas: number;
  surface: number;
  inset: number;
  ink: number;
  muted: number;
  outline: number;
  accent?: number;
  onAccent?: number;
  hover?: number;
}): Partial<Record<SemanticColorToken, ColorValue>> {
  const canvas = rgb(scale.canvas);
  const surface = rgb(scale.surface);
  const inset = rgb(scale.inset);
  const ink = rgb(scale.ink);
  const muted = rgb(scale.muted);
  const outline = rgb(scale.outline);
  const accent = scale.accent === undefined ? undefined : rgb(scale.accent);
  return {
    canvas,
    background: canvas,
    surface,
    surfaceElevated: surface,
    card: surface,
    surfaceSecondary: inset,
    soft: inset,
    glassRegular: inset,
    glassSidebar: inset,
    controlFill: inset,
    controlBorderActive: outline,
    border: outline,
    textPrimary: ink,
    ink,
    textSecondary: muted,
    textMuted: muted,
    placeholder: muted,
    focusRing: outline,
    ...(accent
      ? {
          accent,
          accentForeground: rgb(scale.onAccent ?? 0xffffff),
          accentHover: scale.hover === undefined ? accent : rgb(scale.hover),
          controlAccent: accent,
          switchOn: accent,
        }
      : {}),
  };
}
