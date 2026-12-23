/* SPDX-License-Identifier: Apache-2.0. */
import {
  BackdropMaterial,
  colorToken,
  corners,
  rgba,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type UiStyleSpec,
} from '@kgx/ir';
import type { RetroLook } from './retro.js';
import { thinBorder } from './retro-classic.js';

const frosted = (
  tintColor: ColorValue,
  tintOpacity: number,
  blurRadius: number,
  saturation: number,
  reducedTransparency: boolean,
) =>
  reducedTransparency
    ? new SolidMaterial(tintColor)
    : new BackdropMaterial(
        { blurRadius, saturation, tintColor, tintOpacity },
        { fallbackColor: tintColor },
      );

/** Windows 10 Fluent Design System (real Acrylic blur, Reveal 2px borders, 0px corners). */
export function buildAcrylLook(dark: boolean, reducedTransparency = false): RetroLook {
  const acrylicTint = dark ? rgba(43, 43, 43) : rgba(242, 242, 242);
  const acrylicMenu = frosted(acrylicTint, dark ? 0.72 : 0.76, 30, 1.4, reducedTransparency);
  const acrylicPanel = frosted(
    dark ? rgba(38, 38, 38) : rgba(246, 246, 246),
    dark ? 0.74 : 0.78,
    32,
    1.4,
    reducedTransparency,
  );
  const edge = dark ? rgba(255, 255, 255, 0.16) : rgba(0, 0, 0, 0.18);
  const leftAccent = {
    width: 0,
    style: 'solid' as const,
    color: colorToken('accent'),
    sides: { left: { width: 3, color: colorToken('accent') } },
  };
  return {
    kind: 'acryl',
    motion: { mode: 'acryl', durationMs: 167, transitionMs: 120 },
    radii: { panel: 0, card: 0, control: 0, field: 0, chip: 0, badge: 0, kbd: 0, item: 0 },
    raised: [],
    sunken: [],
    tooltipSurface: {
      material: frosted(
        dark ? rgba(43, 43, 43) : rgba(245, 245, 245),
        0.92,
        18,
        1.25,
        reducedTransparency,
      ),
      corners: corners(0),
      border: thinBorder(edge, 1),
      shadows: [
        { offsetX: 0, offsetY: 4, blurRadius: 12, color: rgba(0, 0, 0, dark ? 0.42 : 0.16) },
      ],
      typography: { color: colorToken('textPrimary'), size: 12 },
    },
    tooltipTextColor: colorToken('textPrimary'),
    menuSurface: {
      material: acrylicMenu,
      corners: corners(0),
      border: thinBorder(edge, 1),
      shadows: [
        { offsetX: 0, offsetY: 8, blurRadius: 22, color: rgba(0, 0, 0, dark ? 0.48 : 0.2) },
      ],
    },
    menuItem: {
      corners: corners(0),
      border: thinBorder(transparentColor, 1),
      typography: { size: 13, weight: 400, color: colorToken('textPrimary') },
      transitionMs: 90,
    },
    menuItemActive: {
      material: new SolidMaterial(colorToken('selectionHighlight')),
      corners: corners(0),
      border: thinBorder(colorToken('border'), 1),
      typography: { color: colorToken('textPrimary') },
    },
    menuSeparator: { material: new SolidMaterial(colorToken('separator')) },
    panelSurface: {
      material: acrylicPanel,
      corners: corners(0),
      border: thinBorder(colorToken('accent'), 1),
      shadows: [
        { offsetX: 0, offsetY: 12, blurRadius: 28, color: rgba(0, 0, 0, dark ? 0.5 : 0.22) },
      ],
    },
    fieldSurface: {
      material: new SolidMaterial(colorToken('card')),
      corners: corners(0),
      border: thinBorder(colorToken('controlBorderActive'), 2),
    },
    columnHeader: {
      material: new SolidMaterial(colorToken('surface')),
      corners: corners(0),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('separator'),
        sides: {
          right: { width: 1, color: colorToken('separator') },
          bottom: { width: 1, color: colorToken('separator') },
        },
      },
    },
    kbdSurface: {
      material: new SolidMaterial(colorToken('controlFill')),
      corners: corners(0),
      border: thinBorder(colorToken('border'), 1),
    },
    headerBar: {
      material: new SolidMaterial(transparentColor),
      corners: corners(0),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('separator'),
        sides: { bottom: { width: 1, color: colorToken('separator') } },
      },
    },
    headerTextColor: colorToken('textPrimary'),
    alternateRow: transparentColor,
    rowRadius: 0,
    selectionStyle: (active): UiStyleSpec =>
      active
        ? {
            material: new SolidMaterial(colorToken('selectionHighlight')),
            corners: corners(0),
            border: leftAccent,
          }
        : { material: new SolidMaterial(transparentColor), corners: corners(0) },
    selectionInk: () => colorToken('textPrimary'),
    calendarSelection: (active): UiStyleSpec =>
      active
        ? { material: new SolidMaterial(colorToken('accent')), corners: corners(0) }
        : { material: new SolidMaterial(transparentColor), corners: corners(0) },
    calendarSelectionInk: (active) =>
      active ? colorToken('accentForeground') : colorToken('textPrimary'),
  };
}

/** Windows 11 Fluent 2 / WinUI 3 (Acrylic flyouts, 4/8px radii, elevation hairlines, round day pills). */
export function buildFluentLook(dark: boolean, reducedTransparency = false): RetroLook {
  const flyoutTint = dark ? rgba(44, 44, 44) : rgba(249, 249, 249);
  const flyoutMaterial = frosted(flyoutTint, dark ? 0.78 : 0.82, 28, 1.45, reducedTransparency);
  const hairline = colorToken('borderSubtle');
  const ambient = [
    { offsetX: 0, offsetY: 2, blurRadius: 4, color: rgba(0, 0, 0, dark ? 0.26 : 0.08) },
    { offsetX: 0, offsetY: 8, blurRadius: 20, color: rgba(0, 0, 0, dark ? 0.4 : 0.14) },
  ];
  return {
    kind: 'fluent',
    motion: { mode: 'fluent', durationMs: 250, transitionMs: 140 },
    radii: { panel: 8, card: 8, control: 4, field: 4, chip: 4, badge: 4, kbd: 4, item: 4 },
    raised: [],
    sunken: [],
    tooltipSurface: {
      material: frosted(flyoutTint, dark ? 0.9 : 0.92, 20, 1.3, reducedTransparency),
      corners: corners(4),
      border: thinBorder(hairline, 1),
      shadows: [
        { offsetX: 0, offsetY: 4, blurRadius: 10, color: rgba(0, 0, 0, dark ? 0.34 : 0.12) },
      ],
      typography: { color: colorToken('textPrimary'), size: 12 },
    },
    tooltipTextColor: colorToken('textPrimary'),
    menuSurface: {
      material: flyoutMaterial,
      corners: corners(8),
      border: thinBorder(hairline, 1),
      shadows: ambient,
    },
    menuItem: {
      corners: corners(4),
      border: { width: 0, style: 'none', color: transparentColor },
      typography: { size: 13, weight: 400, color: colorToken('textPrimary') },
      transitionMs: 110,
    },
    menuItemActive: {
      material: new SolidMaterial(colorToken('surfaceHover')),
      corners: corners(4),
      typography: { color: colorToken('textPrimary') },
    },
    menuSeparator: { material: new SolidMaterial(colorToken('separator')) },
    panelSurface: {
      material: flyoutMaterial,
      corners: corners(8),
      border: thinBorder(hairline, 1),
      shadows: ambient,
    },
    fieldSurface: {
      material: new SolidMaterial(colorToken('card')),
      corners: corners(4),
      border: {
        width: 1,
        style: 'solid',
        color: hairline,
        sides: { bottom: { width: 2, color: colorToken('accent') } },
      },
    },
    columnHeader: {
      material: new SolidMaterial(transparentColor),
      corners: corners(0),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('separator'),
        sides: { bottom: { width: 1, color: colorToken('separator') } },
      },
    },
    kbdSurface: {
      material: new SolidMaterial(colorToken('card')),
      corners: corners(4),
      border: {
        width: 1,
        style: 'solid',
        color: hairline,
        sides: { bottom: { width: 1, color: colorToken('border') } },
      },
    },
    headerBar: {
      material: new SolidMaterial(transparentColor),
      corners: corners(0),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('separator'),
        sides: { bottom: { width: 1, color: colorToken('separator') } },
      },
    },
    headerTextColor: colorToken('textPrimary'),
    alternateRow: transparentColor,
    rowRadius: 4,
    selectionStyle: (active): UiStyleSpec =>
      active
        ? { material: new SolidMaterial(colorToken('selectionHighlight')), corners: corners(4) }
        : { material: new SolidMaterial(transparentColor), corners: corners(4) },
    selectionInk: () => colorToken('textPrimary'),
    calendarSelection: (active): UiStyleSpec =>
      active
        ? { material: new SolidMaterial(colorToken('accent')), corners: corners(999, 'round') }
        : { material: new SolidMaterial(transparentColor), corners: corners(999, 'round') },
    calendarSelectionInk: (active) =>
      active ? colorToken('accentForeground') : colorToken('textPrimary'),
  };
}
