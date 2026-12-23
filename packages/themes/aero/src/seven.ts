/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Windows 7 measurements from 7.css 0.21.1 (MIT, Copyright (c) 2021 Khang Nguyen Duy; see
 * THIRD_PARTY_NOTICES.md). Colours, gradient stops, radii and sizes only; 7.css's SVG glyphs
 * are not used. 7.css only has a light look, so resting colours go through Sky's light palette
 * tokens and Aero Dark keeps deriving its own.
 */

import {
  GradientMaterial,
  colorToken,
  mixColor,
  rgba,
  type BorderSpec,
  type ColorValue,
  type ShadowPulseSpec,
  type ShadowSpec,
  type TextShadowSpec,
} from '@kgx/ir';

export function hex(value: string, alpha = 1): ColorValue {
  const n = Number.parseInt(value.slice(1), 16);
  return rgba((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

/** CSS `linear-gradient(<angle>deg, …)` with explicit stop offsets (0..1). */
export const stops = (...list: readonly (readonly [number, ColorValue])[]) =>
  new GradientMaterial(
    list.map(([offset, color]) => ({ offset, color })),
    180,
  );

const inset = (x: number, y: number, blur: number, spread: number, color: ColorValue) =>
  ({ offsetX: x, offsetY: y, blurRadius: blur, spreadRadius: spread, color, inset: true }) as const;

const fill = colorToken('controlFill');
const hover = colorToken('controlFillHover');
const active = colorToken('controlFillActive');

/** A 1 px solid border with one colour per side. */
function sides(top: string, right: string, bottom: string, left: string): BorderSpec {
  return {
    width: 1,
    style: 'solid',
    color: hex(top),
    sides: {
      right: { color: hex(right) },
      bottom: { color: hex(bottom) },
      left: { color: hex(left) },
    },
  };
}
const black = rgba(0, 0, 0);

/** Light palette values that 7.css sets and the theme reads through tokens. */
export const SEVEN_LIGHT = {
  controlFill: hex('#f2f2f2'),
  controlBorderActive: hex('#8e8f8f'),
} as const;

export const SEVEN = {
  /** `--w7-el-grad`: #f2f2f2 to 45 %, a hard step to #ebebeb, then #cfcfcf. The darker stops
   *  mix the fill toward black (sRGB) so light Sky lands on 7.css's values exactly. */
  rest: stops(
    [0, fill],
    [0.45, fill],
    [0.45, mixColor(fill, black, 7 / 242)],
    [1, mixColor(fill, black, 35 / 242)],
  ),
  restShadows: [inset(0, 0, 0, 1, colorToken('materialRim'))] as readonly ShadowSpec[],
  hover: stops(
    [0, hover],
    [0.45, hover],
    [0.45, mixColor(hover, active, 0.5)],
    [1, mixColor(hover, active, 0.8)],
  ),
  hoverBorder: hex('#3c7fb1'),
  pressed: stops(
    [0, hover],
    [0.3, mixColor(hover, active, 0.45)],
    [0.5, mixColor(hover, active, 0.45)],
    [0.5, active],
    [1, mixColor(active, colorToken('accent'), 0.35)],
  ),
  pressedBorder: hex('#6d91ab'),
  pressedShadows: [
    inset(1, 1, 0, 0, hex('#000000', 0.2)),
    inset(-1, 1, 0, 0, hex('#000000', 0.07)),
  ] as readonly ShadowSpec[],
  /** Focus and default buttons: hover face, #5586a3 border, the pulse's resting cyan glow. */
  focusBorder: hex('#5586a3'),
  /** `pulse-anim`: a cyan inner glow easing between 3 px and 1 px blur, 1 s each way. */
  focusShadows: [inset(0, 0, 3, 1, hex('#34deff', 0.87))] as readonly ShadowSpec[],
  focusPulse: {
    shadows: [inset(0, 0, 1, 1, hex('#34deff', 0.87))],
    periodMs: 1000,
  } satisfies ShadowPulseSpec,
  /** #f4f4f4 on light Sky, derived from the fill so Aero Dark stays dark. */
  disabled: mixColor(fill, rgba(255, 255, 255), 2 / 13),
  disabledBorder: hex('#adb2b5'),
  disabledText: hex('#838383'),
  /** Text fields: each side its own colour (top, right, bottom, left), as in 7.css. */
  field: {
    rest: sides('#abadb3', '#dbdfe6', '#e3e9ef', '#e2e3ea'),
    hover: sides('#5794bf', '#b7d5ea', '#c7e2f1', '#c5daed'),
    focus: sides('#3d7bad', '#a4c9e3', '#b7d9ed', '#b5cfe7'),
    disabled: { width: 1, style: 'solid', color: hex('#afafaf') } satisfies BorderSpec,
  },
  /** Title text: eight stacked 10 px glows in the window colour (white on light Sky). */
  captionGlow: Array.from({ length: 8 }, (): TextShadowSpec => ({
    offsetX: 0,
    offsetY: 0,
    blurRadius: 10,
    color: colorToken('card'),
  })),
  /** `.window` and `.title-bar`: 70 % black hairline, 67 % white inner line, 6 px caps. */
  frameBorder: hex('#000000', 0.7),
  frameShadows: [
    inset(0, 0, 0, 1, hex('#ffffff', 0.67)),
    { offsetX: 2, offsetY: 2, blurRadius: 10, spreadRadius: 1, color: hex('#000000', 0.7) },
  ] as readonly ShadowSpec[],
  /** `--w7-w-bg`, the caption colour under the glass. */
  sevenTint: hex('#4580c4'),
  progressFill: hex('#0bd82c'),
} as const;
