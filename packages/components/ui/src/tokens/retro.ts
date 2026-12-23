/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  rgba,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type ShadowSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { readToken } from '@kgx/theme';
import { useKgxUi } from '../primitives/context.js';
import type { DesignState } from '../design/resolve.js';
import { buildClassicLook, buildMetroLook, thinBorder } from './retro-classic.js';
import { buildAcrylLook, buildFluentLook } from './retro-modern.js';

export type RetroKind = 'classic' | 'luna' | 'aero' | 'metro' | 'acryl' | 'fluent';

export interface RetroMotionProfile {
  readonly mode: 'instant' | 'fade' | 'aero' | 'metro' | 'acryl' | 'fluent';
  readonly durationMs: number;
  readonly transitionMs: number;
}

export interface RetroLook {
  readonly kind: RetroKind;
  readonly motion: RetroMotionProfile;
  readonly radii: {
    readonly panel: number;
    readonly card: number;
    readonly control: number;
    readonly field: number;
    readonly chip: number;
    readonly badge: number;
    readonly kbd: number;
    readonly item: number;
  };
  readonly raised: readonly ShadowSpec[];
  readonly sunken: readonly ShadowSpec[];
  readonly tooltipSurface: UiStyleSpec;
  readonly tooltipTextColor: ColorValue;
  readonly menuSurface: UiStyleSpec;
  readonly menuItem: UiStyleSpec;
  readonly menuItemActive: UiStyleSpec;
  readonly menuSeparator: UiStyleSpec;
  readonly panelSurface: UiStyleSpec;
  readonly fieldSurface: UiStyleSpec;
  readonly columnHeader: UiStyleSpec;
  readonly kbdSurface: UiStyleSpec;
  readonly headerBar: UiStyleSpec;
  readonly headerTextColor: ColorValue;
  readonly alternateRow: ColorValue;
  readonly rowRadius: number;
  readonly selectionStyle: (active: boolean) => UiStyleSpec;
  readonly selectionInk: (active: boolean) => ColorValue;
  readonly calendarSelection?: (active: boolean) => UiStyleSpec;
  readonly calendarSelectionInk?: (active: boolean) => ColorValue;
}

export function getRetroKind(design: DesignState | undefined): RetroKind | undefined {
  if (!design) return undefined;
  const value = readToken(design.resolved.tokens, 'desktop.explorer');
  return value === 'classic' ||
    value === 'luna' ||
    value === 'aero' ||
    value === 'metro' ||
    value === 'acryl' ||
    value === 'fluent'
    ? value
    : undefined;
}

function buildLunaLook(dark: boolean): RetroLook {
  const tipBg = dark ? colorToken('surfaceElevated') : rgba(255, 255, 225);
  const tipInk = dark ? colorToken('textPrimary') : rgba(0, 0, 0);
  return {
    kind: 'luna',
    motion: { mode: 'fade', durationMs: 110, transitionMs: 90 },
    radii: { panel: 6, card: 4, control: 3, field: 0, chip: 3, badge: 3, kbd: 2, item: 2 },
    raised: [],
    sunken: [],
    tooltipSurface: {
      material: new SolidMaterial(tipBg),
      corners: corners(2),
      border: thinBorder(dark ? colorToken('border') : rgba(0, 0, 0)),
      shadows: [{ offsetX: 2, offsetY: 2, blurRadius: 3, color: rgba(0, 0, 0, 0.25) }],
      typography: { color: tipInk, size: 11.5 },
    },
    tooltipTextColor: tipInk,
    menuSurface: {
      material: new SolidMaterial(colorToken('surfaceElevated')),
      corners: corners(2),
      border: thinBorder(colorToken('controlBorderActive')),
      shadows: [{ offsetX: 2, offsetY: 3, blurRadius: 5, color: rgba(0, 0, 0, 0.28) }],
    },
    menuItem: {
      corners: corners(2),
      border: { width: 0, style: 'none', color: transparentColor },
      typography: { size: 12, weight: 400, color: colorToken('textPrimary') },
      transitionMs: 60,
    },
    menuItemActive: {
      material: new SolidMaterial(colorToken('accent')),
      corners: corners(2),
      typography: { color: colorToken('accentForeground') },
    },
    menuSeparator: { material: new SolidMaterial(colorToken('borderSubtle')) },
    panelSurface: {
      material: new SolidMaterial(colorToken('surface')),
      corners: corners(6),
      border: thinBorder(colorToken('accent'), 2),
      shadows: [{ offsetX: 2, offsetY: 4, blurRadius: 8, color: rgba(0, 0, 0, 0.28) }],
    },
    fieldSurface: {
      material: new SolidMaterial(colorToken('surfaceElevated')),
      corners: corners(0),
      border: thinBorder(colorToken('controlBorderActive')),
    },
    columnHeader: {
      material: new GradientMaterial(
        [
          { offset: 0, color: colorToken('materialTop') },
          { offset: 1, color: colorToken('surface') },
        ],
        180,
      ),
      corners: corners(0),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('borderSubtle'),
        sides: {
          right: { width: 1, color: colorToken('borderSubtle') },
          bottom: { width: 1, color: colorToken('border') },
        },
      },
    },
    kbdSurface: {
      material: new GradientMaterial(
        [
          { offset: 0, color: colorToken('materialTop') },
          { offset: 1, color: colorToken('materialBottom') },
        ],
        180,
      ),
      corners: corners(2),
      border: thinBorder(colorToken('controlBorderActive')),
    },
    headerBar: {
      material: new GradientMaterial(
        [
          { offset: 0, color: colorToken('accentHover') },
          { offset: 1, color: colorToken('accent') },
        ],
        180,
      ),
      corners: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0, shape: 'round' },
    },
    headerTextColor: colorToken('accentForeground'),
    alternateRow: transparentColor,
    rowRadius: 2,
    selectionStyle: (active) => ({
      material: new SolidMaterial(active ? colorToken('accent') : transparentColor),
      corners: corners(2),
    }),
    selectionInk: (active) => (active ? colorToken('accentForeground') : colorToken('textPrimary')),
  };
}

function buildAeroLook(dark: boolean): RetroLook {
  const tipInk = dark ? colorToken('textPrimary') : rgba(23, 43, 68);
  const blueWash = new GradientMaterial(
    dark
      ? [
          { offset: 0, color: rgba(45, 92, 134, 0.86) },
          { offset: 1, color: rgba(24, 64, 102, 0.86) },
        ]
      : [
          { offset: 0, color: rgba(235, 244, 253) },
          { offset: 1, color: rgba(207, 230, 252) },
        ],
    180,
  );
  const blueBorder = thinBorder(dark ? colorToken('focusRing') : rgba(125, 162, 206, 0.9));
  return {
    kind: 'aero',
    motion: { mode: 'aero', durationMs: 190, transitionMs: 180 },
    radii: { panel: 6, card: 4, control: 3, field: 2, chip: 3, badge: 3, kbd: 3, item: 3 },
    raised: [],
    sunken: [],
    tooltipSurface: {
      material: new GradientMaterial(
        dark
          ? [
              { offset: 0, color: rgba(34, 54, 78) },
              { offset: 1, color: rgba(20, 34, 52) },
            ]
          : [
              { offset: 0, color: rgba(255, 255, 255) },
              { offset: 1, color: rgba(228, 229, 240) },
            ],
        180,
      ),
      corners: corners(3),
      border: thinBorder(dark ? colorToken('border') : rgba(118, 118, 118)),
      shadows: [{ offsetX: 2, offsetY: 2, blurRadius: 5, color: rgba(0, 0, 0, 0.25) }],
      typography: { color: tipInk, size: 11.5 },
    },
    tooltipTextColor: tipInk,
    menuSurface: {
      material: new SolidMaterial(dark ? colorToken('surfaceElevated') : rgba(240, 240, 240)),
      corners: corners(3),
      border: thinBorder(dark ? colorToken('border') : rgba(151, 151, 151)),
      shadows: [
        {
          offsetX: 0,
          offsetY: 0,
          blurRadius: 0,
          spreadRadius: 1,
          color: rgba(255, 255, 255, dark ? 0.14 : 0.72),
          inset: true,
        },
        { offsetX: 2, offsetY: 4, blurRadius: 12, color: rgba(0, 0, 0, 0.34) },
      ],
    },
    menuItem: {
      corners: corners(3),
      border: thinBorder(transparentColor),
      typography: { size: 12, weight: 400, color: colorToken('textPrimary') },
      transitionMs: 120,
    },
    menuItemActive: {
      material: blueWash,
      corners: corners(3),
      border: blueBorder,
      typography: { color: colorToken('textPrimary') },
    },
    menuSeparator: {
      material: new SolidMaterial(dark ? colorToken('borderSubtle') : rgba(215, 215, 215)),
    },
    panelSurface: {
      material: new SolidMaterial(colorToken('surfaceElevated')),
      corners: corners(6),
      border: thinBorder(rgba(0, 0, 0, 0.6)),
      shadows: [
        {
          offsetX: 0,
          offsetY: 0,
          blurRadius: 0,
          spreadRadius: 1,
          color: rgba(255, 255, 255, dark ? 0.22 : 0.68),
          inset: true,
        },
        { offsetX: 0, offsetY: 6, blurRadius: 18, color: rgba(0, 0, 0, 0.42) },
      ],
    },
    fieldSurface: {
      material: new SolidMaterial(colorToken('card')),
      corners: corners(2),
      border: thinBorder(colorToken('controlBorderActive')),
    },
    columnHeader: {
      material: new GradientMaterial(
        [
          { offset: 0, color: colorToken('materialTop') },
          { offset: 0.48, color: colorToken('surfaceSecondary') },
          { offset: 1, color: colorToken('materialBottom') },
        ],
        180,
      ),
      corners: corners(0),
      border: {
        width: 0,
        style: 'solid',
        color: colorToken('borderSubtle'),
        sides: {
          right: { width: 1, color: colorToken('borderSubtle') },
          bottom: { width: 1, color: colorToken('borderSubtle') },
        },
      },
    },
    kbdSurface: {
      material: new GradientMaterial(
        [
          { offset: 0, color: colorToken('materialTop') },
          { offset: 0.48, color: colorToken('controlFill') },
          { offset: 1, color: colorToken('materialBottom') },
        ],
        180,
      ),
      corners: corners(3),
      border: thinBorder(colorToken('controlBorderActive')),
    },
    headerBar: {
      material: new GradientMaterial(
        [
          { offset: 0, color: rgba(255, 255, 255, dark ? 0.16 : 0.44) },
          { offset: 0.48, color: rgba(255, 255, 255, dark ? 0.04 : 0.14) },
          { offset: 1, color: colorToken('surfaceSecondary') },
        ],
        180,
      ),
      corners: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0, shape: 'round' },
    },
    headerTextColor: colorToken('textPrimary'),
    alternateRow: transparentColor,
    rowRadius: 2,
    selectionStyle: (active) =>
      active
        ? { material: blueWash, corners: corners(2), border: blueBorder }
        : { material: new SolidMaterial(transparentColor), corners: corners(2) },
    selectionInk: () => colorToken('textPrimary'),
  };
}

export function resolveRetroLook(
  design: DesignState | undefined,
  dark = false,
  reducedTransparency = false,
): RetroLook | undefined {
  const kind = getRetroKind(design);
  if (!kind) return undefined;
  if (kind === 'classic') return buildClassicLook(dark);
  if (kind === 'luna') return buildLunaLook(dark);
  if (kind === 'aero') return buildAeroLook(dark);
  if (kind === 'metro') return buildMetroLook();
  if (kind === 'acryl') return buildAcrylLook(dark, reducedTransparency);
  return buildFluentLook(dark, reducedTransparency);
}

export function useRetroLook(): RetroLook | undefined {
  const { design, theme, viewport } = useKgxUi();
  const dark = theme.mode === 'dark';
  const reduced = Boolean(viewport.reducedTransparency);
  return React.useMemo(() => resolveRetroLook(design, dark, reduced), [design, dark, reduced]);
}
