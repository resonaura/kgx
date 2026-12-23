/* SPDX-License-Identifier: Apache-2.0. */
import {
  colorToken,
  corners,
  GradientMaterial,
  rgba,
  SolidMaterial,
  transparentColor,
  type BorderSpec,
  type ColorValue,
  type ShadowSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import type { RetroLook } from './retro.js';

export const classicRaised: readonly ShadowSpec[] = [
  { offsetX: 1, offsetY: 1, blurRadius: 0, color: colorToken('materialRim'), inset: true },
  { offsetX: -1, offsetY: -1, blurRadius: 0, color: colorToken('materialEdge'), inset: true },
  { offsetX: 2, offsetY: 2, blurRadius: 0, color: colorToken('borderSubtle'), inset: true },
  { offsetX: -2, offsetY: -2, blurRadius: 0, color: colorToken('border'), inset: true },
];

export const classicSunken: readonly ShadowSpec[] = [
  { offsetX: 1, offsetY: 1, blurRadius: 0, color: colorToken('border'), inset: true },
  { offsetX: -1, offsetY: -1, blurRadius: 0, color: colorToken('materialRim'), inset: true },
  { offsetX: 2, offsetY: 2, blurRadius: 0, color: colorToken('materialEdge'), inset: true },
  { offsetX: -2, offsetY: -2, blurRadius: 0, color: colorToken('borderSubtle'), inset: true },
];

export const thinBorder = (color: ColorValue, width = 1): BorderSpec => ({
  width,
  style: 'solid',
  color,
});

export function buildClassicLook(dark: boolean): RetroLook {
  const infoBg = dark ? colorToken('surfaceElevated') : rgba(255, 255, 225);
  const infoInk = dark ? colorToken('textPrimary') : rgba(0, 0, 0);
  return {
    kind: 'classic',
    motion: { mode: 'instant', durationMs: 0, transitionMs: 0 },
    radii: { panel: 0, card: 0, control: 0, field: 0, chip: 0, badge: 0, kbd: 0, item: 0 },
    raised: classicRaised,
    sunken: classicSunken,
    tooltipSurface: {
      material: new SolidMaterial(infoBg),
      corners: corners(0),
      border: thinBorder(dark ? colorToken('border') : rgba(0, 0, 0)),
      typography: { color: infoInk, size: 11 },
    },
    tooltipTextColor: infoInk,
    menuSurface: {
      material: new SolidMaterial(colorToken('surface')),
      corners: corners(0),
      border: thinBorder(colorToken('materialEdge')),
      shadows: classicRaised,
    },
    menuItem: {
      corners: corners(0),
      border: { width: 0, style: 'none', color: transparentColor },
      typography: { size: 11.5, weight: 400, color: colorToken('textPrimary') },
      transitionMs: 0,
    },
    menuItemActive: {
      material: new SolidMaterial(colorToken('accent')),
      corners: corners(0),
      typography: { color: colorToken('accentForeground') },
    },
    menuSeparator: {
      material: new SolidMaterial(colorToken('border')),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('materialRim'),
        sides: { bottom: { width: 1, color: colorToken('materialRim') } },
      },
    },
    panelSurface: {
      material: new SolidMaterial(colorToken('surface')),
      corners: corners(0),
      border: thinBorder(colorToken('materialEdge')),
      shadows: classicRaised,
    },
    fieldSurface: {
      material: new SolidMaterial(colorToken('surfaceSecondary')),
      corners: corners(0),
      border: { width: 0, style: 'none', color: transparentColor },
      shadows: classicSunken,
    },
    columnHeader: {
      material: new SolidMaterial(colorToken('surface')),
      corners: corners(0),
      shadows: classicRaised.slice(0, 2),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('border'),
        sides: {
          right: { width: 1, color: colorToken('border') },
          bottom: { width: 1, color: colorToken('materialEdge') },
        },
      },
    },
    kbdSurface: {
      material: new SolidMaterial(colorToken('surface')),
      corners: corners(0),
      shadows: classicRaised.slice(0, 2),
      border: thinBorder(colorToken('materialEdge')),
    },
    headerBar: {
      material: new GradientMaterial(
        [
          { offset: 0, color: colorToken('accent') },
          { offset: 1, color: colorToken('accentHover') },
        ],
        90,
      ),
      corners: corners(0),
    },
    headerTextColor: colorToken('accentForeground'),
    alternateRow: transparentColor,
    rowRadius: 0,
    selectionStyle: (active): UiStyleSpec => ({
      material: new SolidMaterial(active ? colorToken('accent') : transparentColor),
      corners: corners(0),
    }),
    selectionInk: (active) => (active ? colorToken('accentForeground') : colorToken('textPrimary')),
  };
}

export function buildMetroLook(): RetroLook {
  return {
    kind: 'metro',
    motion: { mode: 'metro', durationMs: 240, transitionMs: 140 },
    radii: { panel: 0, card: 0, control: 0, field: 0, chip: 0, badge: 0, kbd: 0, item: 0 },
    raised: [],
    sunken: [],
    tooltipSurface: {
      material: new SolidMaterial(colorToken('surfaceElevated')),
      corners: corners(0),
      border: thinBorder(colorToken('border'), 2),
      typography: { color: colorToken('textPrimary'), size: 12 },
    },
    tooltipTextColor: colorToken('textPrimary'),
    menuSurface: {
      material: new SolidMaterial(colorToken('surfaceElevated')),
      corners: corners(0),
      border: thinBorder(colorToken('border'), 2),
    },
    menuItem: {
      corners: corners(0),
      border: { width: 0, style: 'none', color: transparentColor },
      typography: { size: 13, weight: 400, color: colorToken('textPrimary') },
      transitionMs: 80,
    },
    menuItemActive: {
      material: new SolidMaterial(colorToken('accent')),
      corners: corners(0),
      typography: { color: colorToken('accentForeground') },
    },
    menuSeparator: { material: new SolidMaterial(colorToken('borderSubtle')) },
    panelSurface: {
      material: new SolidMaterial(colorToken('surfaceElevated')),
      corners: corners(0),
      border: thinBorder(colorToken('accent'), 2),
    },
    fieldSurface: {
      material: new SolidMaterial(colorToken('surface')),
      corners: corners(0),
      border: thinBorder(colorToken('controlBorderActive'), 2),
    },
    columnHeader: {
      material: new SolidMaterial(colorToken('surface')),
      corners: corners(0),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('borderSubtle'),
        sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
      },
    },
    kbdSurface: {
      material: new SolidMaterial(colorToken('surfaceSecondary')),
      corners: corners(0),
      border: thinBorder(colorToken('border'), 2),
    },
    headerBar: { material: new SolidMaterial(colorToken('accent')), corners: corners(0) },
    headerTextColor: colorToken('accentForeground'),
    alternateRow: transparentColor,
    rowRadius: 0,
    selectionStyle: (active): UiStyleSpec => ({
      material: new SolidMaterial(active ? colorToken('accent') : transparentColor),
      corners: corners(0),
    }),
    selectionInk: (active) => (active ? colorToken('accentForeground') : colorToken('textPrimary')),
  };
}
