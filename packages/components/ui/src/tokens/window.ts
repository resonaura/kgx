/* SPDX-License-Identifier: Apache-2.0. */
import {
  colorToken,
  mixColor,
  rgba,
  type ColorValue,
  type SemanticColorToken,
  type Theme,
  type ThemeMode,
  type UiTheme,
} from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';

/** True follows the accent. Hosts can supply a wallpaper sample or a palette token. */
export type WindowTint =
  | boolean
  | ColorValue
  /** How much of the colour windows take; 1 is what the others do. */
  | { readonly color: ColorValue; readonly strength: number };

const surfaces = [
  'canvas',
  'background',
  'surface',
  'surfaceSecondary',
  'surfaceElevated',
  'surfaceHover',
  'surfaceActive',
  'card',
  'soft',
  'glassRegular',
  'glassRegularActive',
  'glassSidebar',
  'glassField',
  'glassFieldActive',
  'materialTop',
  'materialBottom',
] as const;

/** Resolve against the original palette to avoid recursive token references and cumulative tint. */
export function tintWindowTheme(base: Theme, tint?: WindowTint): Theme {
  if (!tint) return base;
  const { color: source, strength: times } =
    tint === true
      ? { color: colorToken('accent'), strength: 1 }
      : 'strength' in tint
        ? tint
        : { color: tint, strength: 1 };
  function appearance(mode: ThemeMode) {
    const theme = base.forAppearance(mode);
    const [r, g, b, a] = resolveColorToSrgb(source, theme);
    // Tint chroma only. Keep neutral surfaces neutral and preserve their original opacity.
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const strength = a * times * (mode === 'dark' ? 0.055 : 0.04);
    const overrides: Partial<Record<SemanticColorToken, ColorValue>> = {};
    for (const key of surfaces) {
      const [red, green, blue, alpha] = resolveColorToSrgb(theme.color(key), theme);
      const mixed = [
        red + (r - luma) * strength,
        green + (g - luma) * strength,
        blue + (b - luma) * strength,
      ] as const;
      // White takes no more light, so a strong tint takes the other colours out of it.
      const over = times > 1 ? Math.max(0, ...mixed.map((channel) => channel - 255)) : 0;
      const [r2, g2, b2] = mixed;
      overrides[key] = rgba(r2 - over, g2 - over, b2 - over, alpha);
    }
    return overrides;
  }
  return base.extend({ overrides: { dark: appearance('dark'), light: appearance('light') } });
}

const darkFloorSurfaces = ['canvas', 'background', 'surface', 'card'] as const;
const darkSteppedSurfaces: readonly (readonly [SemanticColorToken, number])[] = [
  ['surfaceSecondary', 13],
  ['surfaceElevated', 12],
  ['soft', 12],
  ['surfaceHover', 11],
  ['surfaceActive', 11],
  ['glassRegular', 20],
  ['glassRegularActive', 16],
  ['materialBottom', 20],
  ['materialTop', 18],
  ['glassField', 14],
  ['glassFieldActive', 14],
];

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const darkenBy = (
  [r, g, b, a]: readonly [number, number, number, number],
  drop: number,
): ColorValue => {
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (luma <= 0.001) return rgba(0, 0, 0, a);
  const factor = Math.max(0, (luma - drop) / luma);
  return rgba(r * factor, g * factor, b * factor, a);
};

/**
 * Lowers the dark-mode surface black floor (`0` = standard, `1` = deepest).
 * Drives primary dark window/Explorer surfaces smoothly down to `#000000` while preserving
 * tonal steps and proportional tint chroma across elevated layers. Light mode is untouched.
 */
export function contrastWindowTheme(base: Theme, contrast?: number): Theme {
  if (contrast === undefined || !Number.isFinite(contrast)) return base;
  const c = clamp01(contrast);
  if (c <= 0.001) return base;

  const theme = base.forAppearance('dark');
  const read = (key: SemanticColorToken) => resolveColorToSrgb(theme.color(key), theme);
  const darkOverrides: Partial<Record<SemanticColorToken, ColorValue>> = {};

  for (const key of darkFloorSurfaces) {
    const [r, g, b, a] = read(key);
    darkOverrides[key] = rgba(r * (1 - c), g * (1 - c), b * (1 - c), a);
  }
  const [gr, gg, gb, ga] = read('glassSidebar');
  darkOverrides.glassSidebar = rgba(gr * (1 - c), gg * (1 - c), gb * (1 - c), ga);
  for (const [key, drop] of darkSteppedSurfaces) {
    darkOverrides[key] = darkenBy(read(key), drop * c);
  }

  return base.extend({ overrides: { dark: darkOverrides } });
}

function luminance(color: ColorValue, theme: UiTheme) {
  const [r, g, b] = resolveColorToSrgb(color, theme);
  const channel = (c: number) => (c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function legible(foreground: ColorValue, background: ColorValue, theme: UiTheme, ratio: number) {
  const bg = luminance(background, theme);
  const ink = colorToken('textPrimary');
  for (let step = 0; step < 20; step++) {
    const color = step ? mixColor(foreground, ink, step / 20) : foreground;
    const fg = luminance(color, theme);
    if ((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05) >= ratio) return color;
  }
  return ink;
}

/** Shared desktop roles. The references use white/30 for content, 4–5% alternate rows,
 * 10% separators and a stronger selection in light appearance. All hues come from the theme. */
function windowRoles(theme: UiTheme) {
  const dark = theme.mode === 'dark';
  const accent = colorToken('accent');
  const [r, g, b] = resolveColorToSrgb(accent, theme);
  const colored = Math.max(r, g, b) - Math.min(r, g, b) > 12;
  const [sr, sg, sb] = resolveColorToSrgb(theme.color('surface'), theme);
  const surfaceLuma = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
  const standardDarkContent = mixColor(
    colorToken('surfaceSecondary'),
    colorToken('textPrimary'),
    0.015,
  );
  // As contrast lowers the dark `surface` floor from its ~19.8 default to 0, smoothly bring
  // window/Explorer content down to `surface` (`#000000`) while `surfaceSecondary` keeps its step.
  const floorDepth = dark ? clamp01((19 - surfaceLuma) / 19) : 0;
  const content = dark
    ? floorDepth <= 0
      ? standardDarkContent
      : floorDepth >= 1
        ? colorToken('surface')
        : mixColor(standardDarkContent, colorToken('surface'), floorDepth)
    : colorToken('surface');
  const sidebar = dark ? colorToken('glassRegular') : colorToken('glassSidebar');
  const selection = colored ? mixColor(accent, rgba(0, 0, 0), dark ? 0.18 : 0.23) : accent;
  const marker = (color: ColorValue) => (dark ? mixColor(color, rgba(255, 255, 255), 0.18) : color);
  const sidebarBorder =
    floorDepth > 0
      ? rgba(255, 255, 255, Number((0.09 * floorDepth).toFixed(4)))
      : rgba(255, 255, 255, 0);
  const windowBorder =
    floorDepth > 0
      ? rgba(255, 255, 255, Number((0.08 + 0.06 * floorDepth).toFixed(4)))
      : colorToken('materialEdge');
  return {
    content,
    sidebar,
    sidebarBorder,
    windowBorder,
    selection,
    alternateRow: colorToken('textPrimary', dark ? 0.048 : 0.04),
    separator: colorToken('textPrimary', 0.1),
    inspector: colorToken('textPrimary', dark ? 0.04 : 0.055),
    sidebarIcon: colored
      ? legible(marker(accent), colorToken('surfaceSecondary'), theme, 3)
      : accent,
    link: legible(accent, colorToken('soft'), theme, 4.5),
    selectedIcon: colored ? marker(accent) : colorToken('textMuted'),
    folder: colored ? accent : colorToken('textSecondary'),
  };
}
const cache = new WeakMap<UiTheme, ReturnType<typeof windowRoles>>();
export function resolveWindowColors(theme: UiTheme) {
  const cached = cache.get(theme);
  if (cached) return cached;
  const colors = windowRoles(theme);
  cache.set(theme, colors);
  return colors;
}
