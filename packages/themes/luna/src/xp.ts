/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Luna Blue measurements from XP.css 0.2.6 (MIT, Copyright 2020 Adam Hammad, Jordan Scales; see
 * THIRD_PARTY_NOTICES.md). Colours, gradient stops, radii and sizes only; XP.css's pixel-art
 * SVG glyphs and bundled fonts are not used.
 */

import {
  GradientMaterial,
  SolidMaterial,
  corners,
  insets,
  px,
  rgba,
  type BorderSpec,
  type ColorValue,
  type ShadowSpec,
  type TextShadowSpec,
} from '@kgx/ir';
import { slot } from '@kgx/theme';

function hex(value: string): ColorValue {
  const n = Number.parseInt(value.slice(1), 16);
  return rgba((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/** CSS `linear-gradient(<angle>deg, …)` with explicit stop offsets (0..1). */
export const stops = (angle: number, ...list: readonly (readonly [number, string])[]) =>
  new GradientMaterial(
    list.map(([offset, color]) => ({ offset, color: hex(color) })),
    angle,
  );

/** CSS `inset <x>px <y>px <color>` (no blur). Listed first = painted on top, as in CSS. */
export const ring = (x: number, y: number, color: string): ShadowSpec => ({
  offsetX: x,
  offsetY: y,
  blurRadius: 0,
  color: hex(color),
  inset: true,
});

export const XP = {
  face: hex('#ece9d8'),
  buttonBorder: hex('#003c74'),
  buttonFace: stops(180, [0, '#ffffff'], [0.86, '#ecebe5'], [1, '#d8d0c4']),
  buttonPressed: stops(180, [0, '#cdcac3'], [0.08, '#e3e3db'], [0.94, '#e5e5de'], [1, '#f2f2f1']),
  buttonHover: [
    ring(-1, 1, '#fff0cf'),
    ring(1, 2, '#fdd889'),
    ring(-2, 2, '#fbc761'),
    ring(2, -2, '#e5a01a'),
  ],
  buttonFocus: [
    ring(-1, 1, '#cee7ff'),
    ring(1, 2, '#98b8ea'),
    ring(-2, 2, '#bcd4f6'),
    ring(1, -1, '#89ade4'),
    ring(2, -2, '#89ade4'),
  ],
  /** Blue caption, top to bottom. */
  caption: stops(
    180,
    [0, '#0997ff'],
    [0.08, '#0053ee'],
    [0.4, '#0050ee'],
    [0.88, '#0066ff'],
    [0.93, '#0066ff'],
    [0.95, '#005bff'],
    [0.96, '#003dd7'],
    [1, '#003dd7'],
  ),
  /** Blue window frame: three two-tone rings, darkest outside. */
  frame: [
    ring(-1, -1, '#00138c'),
    ring(1, 1, '#0831d9'),
    ring(-2, -2, '#001ea0'),
    ring(2, 2, '#166aee'),
    ring(-3, -3, '#003bda'),
    ring(3, 3, '#0855dd'),
  ],
} as const;

const white = hex('#ffffff');

/** 21 px content + 3 px padding above and below + 1 px top border = 28 px. */
function captionWith(
  material: GradientMaterial,
  extra?: { readonly border: BorderSpec; readonly textShadow: readonly TextShadowSpec[] },
) {
  return slot.style({
    material,
    corners: { topLeft: 8, topRight: 7, bottomLeft: 0, bottomRight: 0, shape: 'round' },
    layout: { height: px(28), padding: insets(3, 5, 3, 6) },
    typography: {
      fontFamily: 'display',
      weight: 700,
      size: 13,
      color: white,
      ...(extra ? { shadows: extra.textShadow } : {}),
    },
    ...(extra ? { border: extra.border } : {}),
  });
}

export const xpSlots = {
  frame: slot.style({
    material: new SolidMaterial(XP.face),
    shadows: XP.frame,
    corners: { topLeft: 8, topRight: 8, bottomLeft: 0, bottomRight: 0, shape: 'round' },
  }),
  titlebar: captionWith(XP.caption, {
    // XP.css `.title-bar`: light top and left edges, a darker right edge, no bottom.
    border: {
      width: 0,
      style: 'solid',
      color: hex('#0831d9'),
      sides: { top: { width: 1 }, left: { width: 1 }, right: { width: 1, color: hex('#001ea0') } },
    },
    textShadow: [{ offsetX: 1, offsetY: 1, blurRadius: 0, color: hex('#0f1089') }],
  }),
  titlebarWith: captionWith,
  checkbox: slot.style({
    material: stops(135, [0, '#dcdcd7'], [1, '#ffffff']),
    border: { width: 1, style: 'solid', color: hex('#1d5281') },
    corners: corners(0, 'round'),
    states: {
      hover: { shadows: [ring(-2, -2, '#f8b636'), ring(2, 2, '#fedf9c')] },
      pressed: { material: stops(135, [0, '#b0b0a7'], [1, '#e3e1d2']) },
      disabled: {
        material: new SolidMaterial(white),
        border: { width: 1, color: hex('#cac8bb') },
      },
    },
  }),
  progressTrack: slot.style({
    material: new SolidMaterial(white),
    border: { width: 1, style: 'solid', color: hex('#686868') },
    corners: corners(4, 'round'),
    layout: { height: px(14) },
  }),
  progressFill: slot.style({
    material: stops(
      180,
      [0, '#acedad'],
      [0.14, '#7be47d'],
      [0.28, '#4cda50'],
      [0.42, '#2ed330'],
      [0.57, '#42d845'],
      [0.71, '#76e275'],
      [0.85, '#8fe791'],
      [1, '#ffffff'],
    ),
    corners: corners(2, 'round'),
  }),
  tabsTrack: slot.style({
    material: stops(180, [0, '#fcfcfe'], [1, '#f4f3ee']),
    border: { width: 1, style: 'solid', color: hex('#919b9c') },
    corners: corners(0, 'round'),
  }),
  /** Selected tab: white face, orange hot-track line along the top. */
  tabsIndicator: slot.style({
    material: new SolidMaterial(hex('#fcfcfe')),
    border: { width: 1, style: 'solid', color: hex('#919b9c') },
    shadows: [ring(0, 1, '#e68b2c'), ring(0, 2, '#ffc73c')],
    corners: { topLeft: 3, topRight: 3, bottomLeft: 0, bottomRight: 0, shape: 'round' },
  }),
  /** Group box (XP.css `fieldset`). */
  card: slot.style({
    material: new SolidMaterial(white),
    border: { width: 1, style: 'solid', color: hex('#d0d0bf') },
    corners: corners(4, 'round'),
  }),
  scrollbarTrack: slot.style({
    material: stops(90, [0, '#edece5'], [1, '#faf9f5']),
    border: { width: 1, style: 'solid', color: hex('#d4d0c8') },
    corners: corners(3, 'round'),
  }),
  scrollbarThumb: slot.style({
    material: stops(90, [0, '#eff4ff'], [0.45, '#c6d6fd'], [1, '#a9c1f7']),
    border: { width: 1, style: 'solid', color: hex('#8cb0e6') },
    corners: corners(3, 'round'),
  }),
  scrollbarThumbHover: slot.style({
    material: stops(90, [0, '#f5f8ff'], [0.45, '#d7e4ff'], [1, '#9abaf8']),
    border: { width: 1, style: 'solid', color: hex('#6894db') },
    corners: corners(3, 'round'),
  }),
};
