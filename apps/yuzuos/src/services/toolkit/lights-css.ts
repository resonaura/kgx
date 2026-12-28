/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { pathToFileURL } from 'node:url';
import { wallpaperHue, type Wishes } from '@kgx/desktop';
import { superellipseToContinuousRadiusRatio, Theme, type ColorValue } from '@kgx/ir';
import { FRAME } from '@kgx/shell';
import { systemSpectrum, systemSwatch } from '@kgx/theme-mizu';
import { paintLight, type LightPaint } from '@kgx/ui';
import { trafficLightRimDataUri } from './rim.js';

/** Matches `WindowFrame`'s `corners(FRAME.radius, 'superellipse', 1.4)` diagonal inset in CSS. */
export const TOOLKIT_WINDOW_RADIUS_PX = Number(
  (FRAME.radius * superellipseToContinuousRadiusRatio(1.4)).toFixed(2),
);

/**
 * Exact 14x14 traffic-light glyph paths matching `packages/components/ui/src/primitives/navigation/files/lights.tsx`.
 * Keep in sync with `WindowControls` so GTK/Chrome/Firefox buttons match native YuzuOS windows 1:1.
 */
export const GLYPHS = {
  close:
    'M4.6 3.4 7 5.8 9.4 3.4 10.6 4.6 8.2 7 10.6 9.4 9.4 10.6 7 8.2 4.6 10.6 3.4 9.4 5.8 7 3.4 4.6Z',
  minimize: 'M3.2 6.1H10.8V7.9H3.2Z',
  maximize: 'M4 4H9L4 9ZM10 10H5L10 5Z',
  restore: 'M4 8H8V4ZM10 6H6V10Z',
} as const;

export type ToolkitWishes = Pick<
  Wishes,
  'dark' | 'accent' | 'onAccent' | 'tintColors' | 'wallpaper' | 'contrast' | 'fonts'
>;

export interface TrafficLightPalette {
  readonly close: LightPaint;
  readonly minimize: LightPaint;
  readonly zoom: LightPaint;
  readonly accentRgb: readonly [number, number, number];
  readonly accentFg: string;
  readonly dark: boolean;
  readonly highContrast: boolean;
  readonly uiFont: string;
  readonly monoFont: string;
}

const cssColor = (value: ColorValue | undefined): string => {
  if (!value || value.kind !== 'rgba') return 'rgba(142, 142, 148, 0.5)';
  const a = value.a ?? 1;
  return a >= 1
    ? `rgb(${Math.round(value.r)}, ${Math.round(value.g)}, ${Math.round(value.b)})`
    : `rgba(${Math.round(value.r)}, ${Math.round(value.g)}, ${Math.round(value.b)}, ${Number(a.toFixed(3))})`;
};

export const hexColor = ([r, g, b]: readonly [number, number, number]): string =>
  `#${[r, g, b]
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

export const circleSvgXml = (
  stops: readonly [string, string, string],
  glyph?: { readonly path: string; readonly fill: string },
): string => {
  const [c0, c1, c2] = stops;
  const glyphEl = glyph ? `<path fill="${glyph.fill}" d="${glyph.path}"/>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="${c0}"/><stop offset="50%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/>` +
    `</linearGradient></defs>` +
    `<circle cx="7" cy="7" r="7" fill="url(#g)"/>` +
    `${glyphEl}</svg>`
  );
};

export const circleSvgDataUri = (
  stops: readonly [string, string, string],
  glyph?: { readonly path: string; readonly fill: string },
): string => `url("data:image/svg+xml,${encodeURIComponent(circleSvgXml(stops, glyph))}")`;

export const glassStops = (stops: readonly ColorValue[]): readonly [string, string, string] => [
  cssColor(stops[0]),
  cssColor(stops[1] ?? stops[0]),
  cssColor(stops[2] ?? stops[1] ?? stops[0]),
];

export const INACTIVE_STOPS = [
  'rgba(160, 160, 165, 0.55)',
  'rgba(142, 142, 148, 0.48)',
  'rgba(160, 160, 165, 0.55)',
] as const;

const INACTIVE_CIRCLE = circleSvgDataUri(INACTIVE_STOPS);

const sanitizeFont = (font: string, fallback: string): string => {
  const clean = font.replace(/[\r\n";]/g, '').trim();
  return clean.length > 0 ? clean : fallback;
};

/** Computes the exact Mizu traffic-light and surface palette for third-party Linux toolkits. */
export function resolveToolkitPalette(wishes: ToolkitWishes): TrafficLightPalette {
  const mode = wishes.dark ? 'dark' : 'light';
  const tint = wishes.tintColors ? wallpaperHue(wishes.wallpaper) : undefined;
  const theme = Theme.preset('kazumi').forAppearance(mode);
  const spectrum = systemSpectrum(mode, tint);
  const accentName = wishes.accent === 'theme' ? 'Blue' : wishes.accent;
  const accentRgb = systemSwatch(accentName, mode, tint);
  const accentFg =
    wishes.onAccent === 'black'
      ? '#000000'
      : wishes.onAccent === 'white'
        ? '#ffffff'
        : accentName === 'Yellow'
          ? '#000000'
          : '#ffffff';
  return {
    close: paintLight(spectrum.hueRed, theme),
    minimize: paintLight(spectrum.hueAmber, theme),
    zoom: paintLight(spectrum.hueGreen, theme),
    accentRgb,
    accentFg,
    dark: wishes.dark,
    highContrast: wishes.contrast >= 0.85,
    uiFont: sanitizeFont(wishes.fonts.ui, 'Inter'),
    monoFont: sanitizeFont(wishes.fonts.mono, 'JetBrains Mono'),
  };
}

function surfaceDefines(palette: TrafficLightPalette): string {
  const accentHex = hexColor(palette.accentRgb);
  const [r, g, b] = palette.accentRgb;
  const accentText = palette.dark
    ? `rgb(${Math.min(255, Math.round(r + 24))}, ${Math.min(255, Math.round(g + 24))}, ${Math.min(255, Math.round(b + 24))})`
    : accentHex;
  const bg = palette.dark ? (palette.highContrast ? '#0b0c0e' : '#1c1d20') : '#f6f6f8';
  const header = palette.dark ? (palette.highContrast ? '#111216' : '#232529') : '#eceef1';
  const view = palette.dark ? (palette.highContrast ? '#0e1013' : '#18191c') : '#ffffff';
  const card = palette.dark ? (palette.highContrast ? '#16181d' : '#26282d') : '#ffffff';
  const fg = palette.dark ? '#f2f3f5' : '#1b1d21';
  return [
    `@define-color accent_bg_color ${accentHex};`,
    `@define-color accent_color ${accentText};`,
    `@define-color accent_fg_color ${palette.accentFg};`,
    `@define-color window_bg_color ${bg};`,
    `@define-color window_fg_color ${fg};`,
    `@define-color view_bg_color ${view};`,
    `@define-color view_fg_color ${fg};`,
    `@define-color headerbar_bg_color ${header};`,
    `@define-color headerbar_fg_color ${fg};`,
    `@define-color popover_bg_color ${card};`,
    `@define-color popover_fg_color ${fg};`,
    `@define-color card_bg_color ${card};`,
    `@define-color card_fg_color ${fg};`,
  ].join('\n');
}

function buttonCssBlocks(palette: TrafficLightPalette, version: 3 | 4, assetDir?: string): string {
  const closeStops = glassStops(palette.close.glass);
  const minStops = glassStops(palette.minimize.glass);
  const zoomStops = glassStops(palette.zoom.glass);
  const grad = ([c0, c1, c2]: readonly [string, string, string]): string =>
    `linear-gradient(to bottom, ${c0}, ${c1} 50%, ${c2})`;
  const fileUrl = (name: string): string => `url("${pathToFileURL(`${assetDir}/${name}`).href}")`;
  const pick = (
    name: string,
    stops: readonly [string, string, string],
    glyph?: { readonly path: string; readonly fill: string },
  ): string =>
    version === 4
      ? circleSvgDataUri(stops, glyph)
      : assetDir !== undefined
        ? fileUrl(name)
        : grad(stops);

  const rimLayer = palette.highContrast
    ? undefined
    : version === 4
      ? trafficLightRimDataUri(palette.dark)
      : assetDir !== undefined
        ? fileUrl('rim.png')
        : undefined;
  const withRim = (base: string): string => (rimLayer ? `${rimLayer}, ${base}` : base);

  const closeCircle = withRim(pick('close.svg', closeStops));
  const minCircle = withRim(pick('minimize.svg', minStops));
  const zoomCircle = withRim(pick('maximize.svg', zoomStops));
  const inactiveCircle = withRim(pick('inactive.svg', INACTIVE_STOPS));
  const hover = (
    name: string,
    stops: readonly [string, string, string],
    path: string,
    fill: string,
  ): string => withRim(pick(name, stops, { path, fill }));
  const closeHover = hover('close-hover.svg', closeStops, GLYPHS.close, palette.close.ink);
  const minHover = hover('minimize-hover.svg', minStops, GLYPHS.minimize, palette.minimize.ink);
  const maxHover = hover('maximize-hover.svg', zoomStops, GLYPHS.maximize, palette.zoom.ink);
  const restoreHover = hover('restore-hover.svg', zoomStops, GLYPHS.restore, palette.zoom.ink);

  if (version === 4) {
    return `
windowcontrols,
headerbar windowcontrols {
  border-spacing: 9px;
  padding: 5px 15px 5px 12px;
}

windowcontrols > button,
headerbar windowcontrols > button,
headerbar windowcontrols > button.close,
headerbar windowcontrols > button.minimize,
headerbar windowcontrols > button.maximize {
  min-width: 14px;
  min-height: 14px;
  padding: 0;
  margin: 0;
  border: none;
  border-radius: 9999px;
  color: transparent;
  background-color: transparent;
  background-repeat: no-repeat;
  background-position: center;
  background-size: 14px 14px;
  box-shadow: none;
  transition: opacity 110ms ease, background-image 110ms ease;
}

windowcontrols > button > image,
headerbar windowcontrols > button > image {
  opacity: 0;
  min-width: 0;
  min-height: 0;
  background: none;
  box-shadow: none;
}

windowcontrols > button.close,
headerbar windowcontrols > button.close {
  background-image: ${closeCircle};
}
windowcontrols > button.minimize,
headerbar windowcontrols > button.minimize {
  background-image: ${minCircle};
}
windowcontrols > button.maximize,
headerbar windowcontrols > button.maximize {
  background-image: ${zoomCircle};
}

windowcontrols > button:backdrop,
headerbar windowcontrols > button:backdrop {
  background-image: ${INACTIVE_CIRCLE};
}

windowcontrols:hover > button.close,
windowcontrols:focus-within > button.close,
windowcontrols:backdrop:hover > button.close,
headerbar windowcontrols:hover > button.close,
headerbar windowcontrols:focus-within > button.close,
headerbar windowcontrols:backdrop:hover > button.close {
  background-image: ${closeHover};
}
windowcontrols:hover > button.minimize,
windowcontrols:focus-within > button.minimize,
windowcontrols:backdrop:hover > button.minimize,
headerbar windowcontrols:hover > button.minimize,
headerbar windowcontrols:focus-within > button.minimize,
headerbar windowcontrols:backdrop:hover > button.minimize {
  background-image: ${minHover};
}
windowcontrols:hover > button.maximize,
windowcontrols:focus-within > button.maximize,
windowcontrols:backdrop:hover > button.maximize,
headerbar windowcontrols:hover > button.maximize,
headerbar windowcontrols:focus-within > button.maximize,
headerbar windowcontrols:backdrop:hover > button.maximize {
  background-image: ${maxHover};
}
window.maximized windowcontrols:hover > button.maximize,
window.maximized windowcontrols:focus-within > button.maximize,
window.maximized windowcontrols:backdrop:hover > button.maximize,
window.maximized headerbar windowcontrols:hover > button.maximize,
window.maximized headerbar windowcontrols:focus-within > button.maximize,
window.maximized headerbar windowcontrols:backdrop:hover > button.maximize {
  background-image: ${restoreHover};
}

windowcontrols > button:active {
  opacity: 0.68;
}
windowcontrols > button:disabled {
  opacity: 0.45;
  background-image: ${INACTIVE_CIRCLE};
}
`.trim();
  }

  // GTK 3 (also consumed by Chromium/Chrome GTK theme integration and Firefox GTK CSD titlebars).
  return `
headerbar .left,
.titlebar .left,
headerbar box.left,
.titlebar box.left {
  padding: 5px 15px 5px 12px;
}

headerbar button.titlebutton.close,
headerbar button.titlebutton.minimize,
headerbar button.titlebutton.maximize,
.titlebar button.titlebutton.close,
.titlebar button.titlebutton.minimize,
.titlebar button.titlebutton.maximize,
button.titlebutton.close,
button.titlebutton.minimize,
button.titlebutton.maximize {
  min-width: 14px;
  min-height: 14px;
  padding: 0;
  margin: 0 9px 0 0;
  border: none;
  border-radius: 9999px;
  color: transparent;
  -gtk-icon-source: none;
  -gtk-icon-shadow: none;
  text-shadow: none;
  background-color: transparent;
  background-repeat: no-repeat;
  background-position: center;
  background-size: 14px 14px;
  box-shadow: none;
  transition: opacity 110ms ease;
}

headerbar button.titlebutton:last-child,
.titlebar button.titlebutton:last-child,
button.titlebutton:last-child {
  margin-right: 0;
}

headerbar button.titlebutton.close image,
headerbar button.titlebutton.minimize image,
headerbar button.titlebutton.maximize image,
.titlebar button.titlebutton.close image,
.titlebar button.titlebutton.minimize image,
.titlebar button.titlebutton.maximize image,
button.titlebutton image {
  opacity: 0;
}

headerbar button.titlebutton.close,
.titlebar button.titlebutton.close,
button.titlebutton.close {
  background-image: ${closeCircle};
}
headerbar button.titlebutton.minimize,
.titlebar button.titlebutton.minimize,
button.titlebutton.minimize {
  background-image: ${minCircle};
}
headerbar button.titlebutton.maximize,
.titlebar button.titlebutton.maximize,
button.titlebutton.maximize {
  background-image: ${zoomCircle};
}

headerbar button.titlebutton:backdrop,
.titlebar button.titlebutton:backdrop,
button.titlebutton:backdrop {
  background-image: ${inactiveCircle};
}

headerbar .left:hover button.titlebutton.close,
.titlebar .left:hover button.titlebutton.close,
headerbar:hover button.titlebutton.close:hover,
.titlebar:hover button.titlebutton.close:hover,
headerbar .left:backdrop:hover button.titlebutton.close,
.titlebar .left:backdrop:hover button.titlebutton.close,
headerbar button.titlebutton.close:hover,
button.titlebutton.close:hover {
  background-image: ${closeHover};
}
headerbar .left:hover button.titlebutton.minimize,
.titlebar .left:hover button.titlebutton.minimize,
headerbar:hover button.titlebutton.minimize:hover,
.titlebar:hover button.titlebutton.minimize:hover,
headerbar .left:backdrop:hover button.titlebutton.minimize,
.titlebar .left:backdrop:hover button.titlebutton.minimize,
headerbar button.titlebutton.minimize:hover,
button.titlebutton.minimize:hover {
  background-image: ${minHover};
}
headerbar .left:hover button.titlebutton.maximize,
.titlebar .left:hover button.titlebutton.maximize,
headerbar:hover button.titlebutton.maximize:hover,
.titlebar:hover button.titlebutton.maximize:hover,
headerbar .left:backdrop:hover button.titlebutton.maximize,
.titlebar .left:backdrop:hover button.titlebutton.maximize,
headerbar button.titlebutton.maximize:hover,
button.titlebutton.maximize:hover {
  background-image: ${maxHover};
}
window.maximized headerbar .left:hover button.titlebutton.maximize,
window.maximized .titlebar .left:hover button.titlebutton.maximize,
window.maximized headerbar button.titlebutton.maximize:hover,
window.maximized .titlebar button.titlebutton.maximize:hover,
window.maximized button.titlebutton.maximize:hover {
  background-image: ${restoreHover};
}

headerbar button.titlebutton:active,
.titlebar button.titlebutton:active,
button.titlebutton:active {
  opacity: 0.68;
}
headerbar button.titlebutton:disabled,
.titlebar button.titlebutton:disabled,
button.titlebutton:disabled {
  opacity: 0.45;
  background-image: ${inactiveCircle};
}
`.trim();
}

/** Generates local SVG traffic-light files for GTK 3 (which does not render `data:` image URIs). */
export function buildGtk3Assets(wishes: ToolkitWishes): Readonly<Record<string, string>> {
  const palette = resolveToolkitPalette(wishes);
  const closeStops = glassStops(palette.close.glass);
  const minStops = glassStops(palette.minimize.glass);
  const zoomStops = glassStops(palette.zoom.glass);
  return {
    'close.svg': circleSvgXml(closeStops),
    'minimize.svg': circleSvgXml(minStops),
    'maximize.svg': circleSvgXml(zoomStops),
    'inactive.svg': circleSvgXml(INACTIVE_STOPS),
    'close-hover.svg': circleSvgXml(closeStops, { path: GLYPHS.close, fill: palette.close.ink }),
    'minimize-hover.svg': circleSvgXml(minStops, {
      path: GLYPHS.minimize,
      fill: palette.minimize.ink,
    }),
    'maximize-hover.svg': circleSvgXml(zoomStops, {
      path: GLYPHS.maximize,
      fill: palette.zoom.ink,
    }),
    'restore-hover.svg': circleSvgXml(zoomStops, {
      path: GLYPHS.restore,
      fill: palette.zoom.ink,
    }),
  };
}

/** Generates GTK 3 CSS (for GTK3 and Chrome/Chromium GTK mode). */
export function buildGtk3Css(wishes: ToolkitWishes, assetDir?: string): string {
  const palette = resolveToolkitPalette(wishes);
  const r = TOOLKIT_WINDOW_RADIUS_PX;
  return [
    '/* Generated by YuzuOS — native traffic-light window controls & Mizu palette (GTK 3) */',
    surfaceDefines(palette),
    '',
    `decoration { border-radius: ${r}px; }`,
    `window.csd headerbar, headerbar.titlebar { border-top-left-radius: ${r}px; border-top-right-radius: ${r}px; }`,
    '',
    buttonCssBlocks(palette, 3, assetDir),
  ].join('\n');
}

/** Generates GTK 4 / libadwaita CSS for native traffic-light window controls & Mizu palette. */
export function buildGtk4Css(wishes: ToolkitWishes): string {
  const palette = resolveToolkitPalette(wishes);
  const r = TOOLKIT_WINDOW_RADIUS_PX;
  return [
    '/* Generated by YuzuOS — native traffic-light window controls & Mizu palette (GTK 4) */',
    surfaceDefines(palette),
    '',
    `window.csd, window.csd.background, window.csd.solid-csd { border-radius: ${r}px; }`,
    `window.csd headerbar, window.csd.background headerbar { border-top-left-radius: ${r}px; border-top-right-radius: ${r}px; }`,
    '',
    buttonCssBlocks(palette, 4),
  ].join('\n');
}

/** Key-value overrides for GTK 3 & GTK 4 `settings.ini` (`[Settings]` section). */
export function buildGtkSettingsEntries(wishes: ToolkitWishes): Readonly<Record<string, string>> {
  const palette = resolveToolkitPalette(wishes);
  return {
    'gtk-application-prefer-dark-theme': palette.dark ? '1' : '0',
    'gtk-decoration-layout': 'close,minimize,maximize:',
    'gtk-font-name': `${palette.uiFont} 10`,
    'gtk-enable-animations': '1',
    'gtk-dialogs-use-header': '1',
  };
}
