/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type SemanticColorToken, type UiTheme } from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';

export interface StagePalette {
  readonly isDark: boolean;
  readonly clearColor: number;
  readonly floorColor: number;
  readonly floorEdgeColor: number;
  readonly ringColor: number;
  readonly gridColor: number;
  readonly shadowColor: number;
  readonly cabinetAssigned: number;
  readonly cabinetIdle: number;
  readonly baffleColor: number;
  readonly fabricColor: number;
  readonly surroundColor: number;
  readonly coneColor: number;
  readonly metalColor: number;
  readonly tweeterColor: number;
  readonly woodConsoleColor: number;
  readonly sofaColor: number;
  readonly sofaCushionColor: number;
  readonly screenFrameColor: number;
  readonly screenGlassColor: number;
  readonly hemiSkyColor: number;
  readonly keyLightColor: number;
  readonly rimLightColor: number;
  readonly fillLightColor: number;
  readonly accentPrimary: number;
  readonly accentSuccess: number;
  readonly accentWarning: number;
  readonly accentCritical: number;
  readonly signature: string;
}

type Rgb = readonly [number, number, number];

function readRgb(theme: UiTheme, token: SemanticColorToken): Rgb {
  const [r, g, b] = resolveColorToSrgb(colorToken(token), theme);
  return [r, g, b];
}

function rgbToHex(rgb: Rgb): number {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0])));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1])));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2])));
  return (r << 16) | (g << 8) | b;
}

function mixRgb(a: Rgb, b: Rgb, ratio: number): Rgb {
  const t = Math.max(0, Math.min(1, ratio));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function shiftLightness(rgb: Rgb, delta: number, high: Rgb, low: Rgb): Rgb {
  return delta >= 0 ? mixRgb(rgb, high, delta) : mixRgb(rgb, low, -delta);
}

function chromaSpread(rgb: Rgb): number {
  return Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2]);
}

/**
 * Derives every 3D acoustic room, studio lighting, and speaker material color directly from
 * the active KazumiGX `UiTheme` tokens so Dark, Light, Graphite, Warm, Ocean, and custom
 * system accents match the OS palette with zero hardcoded color constants.
 */
export function deriveStagePalette(theme: UiTheme): StagePalette {
  const isDark = theme.mode === 'dark';
  const bg = readRgb(theme, 'background');
  const surface = readRgb(theme, 'surface');
  const surfaceSec = readRgb(theme, 'surfaceSecondary');
  const border = readRgb(theme, 'border');
  const ink = readRgb(theme, 'textPrimary');
  const muted = readRgb(theme, 'textMuted');
  const shadow = readRgb(theme, 'shadow');
  const themeAccent = readRgb(theme, 'accent');
  const themeInfo = readRgb(theme, 'info');
  const themeSuccess = readRgb(theme, 'success');
  const themeWarning = readRgb(theme, 'warning');
  const themeCritical = readRgb(theme, 'critical');
  const lightPole = isDark ? ink : surface;
  const darkPole = isDark ? bg : shadow;

  const accentSource = chromaSpread(themeAccent) >= 18 ? themeAccent : themeInfo;

  const clearRgb = isDark ? mixRgb(surfaceSec, bg, 0.24) : mixRgb(surfaceSec, surface, 0.35);
  const floorRgb = isDark
    ? shiftLightness(clearRgb, 0.055, lightPole, darkPole)
    : shiftLightness(clearRgb, -0.05, lightPole, darkPole);
  const floorEdgeRgb = isDark
    ? shiftLightness(floorRgb, 0.07, lightPole, darkPole)
    : shiftLightness(floorRgb, -0.07, lightPole, darkPole);
  const gridRgb = isDark ? mixRgb(border, muted, 0.28) : mixRgb(border, muted, 0.34);
  const ringRgb = isDark ? mixRgb(border, ink, 0.24) : mixRgb(border, ink, 0.26);
  const shadowRgb = isDark ? darkPole : mixRgb(clearRgb, shadow, 0.45);

  const cabinetAssignedRgb = isDark ? mixRgb(surface, ink, 0.14) : mixRgb(ink, surface, 0.18);
  const cabinetIdleRgb = isDark ? mixRgb(surface, bg, 0.12) : mixRgb(muted, surface, 0.34);
  const baffleRgb = isDark
    ? shiftLightness(cabinetAssignedRgb, -0.45, lightPole, darkPole)
    : shiftLightness(cabinetAssignedRgb, -0.26, lightPole, darkPole);
  const fabricRgb = isDark
    ? mixRgb(cabinetAssignedRgb, ink, 0.08)
    : mixRgb(surfaceSec, muted, 0.28);
  const surroundRgb = shiftLightness(baffleRgb, isDark ? -0.52 : -0.4, lightPole, darkPole);
  const coneRgb = isDark ? mixRgb(surface, ink, 0.1) : mixRgb(ink, surface, 0.28);
  const metalRgb = isDark ? mixRgb(muted, ink, 0.42) : mixRgb(muted, surface, 0.35);
  const tweeterRgb = mixRgb(metalRgb, baffleRgb, 0.52);
  const woodConsoleRgb = isDark
    ? mixRgb(surfaceSec, themeWarning, 0.14)
    : mixRgb(surfaceSec, themeWarning, 0.16);
  const sofaRgb = isDark ? mixRgb(surfaceSec, ink, 0.09) : mixRgb(surfaceSec, muted, 0.24);
  const sofaCushionRgb = isDark ? mixRgb(sofaRgb, ink, 0.07) : mixRgb(surface, sofaRgb, 0.55);
  const screenFrameRgb = isDark
    ? shiftLightness(surface, -0.35, lightPole, darkPole)
    : mixRgb(ink, surface, 0.14);
  const screenGlassRgb = isDark ? mixRgb(bg, surface, 0.22) : mixRgb(ink, surface, 0.14);

  const hemiSkyRgb = isDark ? mixRgb(ink, lightPole, 0.35) : lightPole;
  const keyLightRgb = mixRgb(lightPole, themeWarning, isDark ? 0.05 : 0.04);
  const rimLightRgb = mixRgb(lightPole, border, 0.15);
  const fillLightRgb = lightPole;

  const clearColor = rgbToHex(clearRgb);
  const floorColor = rgbToHex(floorRgb);
  const accentPrimary = rgbToHex(accentSource);
  const signature = `${isDark ? 'd' : 'l'}:${clearColor.toString(16)}:${accentPrimary.toString(16)}:${floorColor.toString(16)}`;

  return {
    isDark,
    clearColor,
    floorColor,
    floorEdgeColor: rgbToHex(floorEdgeRgb),
    ringColor: rgbToHex(ringRgb),
    gridColor: rgbToHex(gridRgb),
    shadowColor: rgbToHex(shadowRgb),
    cabinetAssigned: rgbToHex(cabinetAssignedRgb),
    cabinetIdle: rgbToHex(cabinetIdleRgb),
    baffleColor: rgbToHex(baffleRgb),
    fabricColor: rgbToHex(fabricRgb),
    surroundColor: rgbToHex(surroundRgb),
    coneColor: rgbToHex(coneRgb),
    metalColor: rgbToHex(metalRgb),
    tweeterColor: rgbToHex(tweeterRgb),
    woodConsoleColor: rgbToHex(woodConsoleRgb),
    sofaColor: rgbToHex(sofaRgb),
    sofaCushionColor: rgbToHex(sofaCushionRgb),
    screenFrameColor: rgbToHex(screenFrameRgb),
    screenGlassColor: rgbToHex(screenGlassRgb),
    hemiSkyColor: rgbToHex(hemiSkyRgb),
    keyLightColor: rgbToHex(keyLightRgb),
    rimLightColor: rgbToHex(rimLightRgb),
    fillLightColor: rgbToHex(fillLightRgb),
    accentPrimary,
    accentSuccess: rgbToHex(themeSuccess),
    accentWarning: rgbToHex(themeWarning),
    accentCritical: rgbToHex(themeCritical),
    signature,
  };
}
