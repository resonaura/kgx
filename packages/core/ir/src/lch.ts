/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Red, green and blue from 0 to 255. */
export type Srgb = readonly [red: number, green: number, blue: number];

/** A colour of OKLCH, where steps that are as large look as large. */
export interface Lch {
  /** Lightness from 0 to 1. */
  readonly l: number;
  /** How vivid it is; 0 is gray. */
  readonly c: number;
  /** The hue in radians. */
  readonly h: number;
}

const linear = (part: number): number => {
  const value = part / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const coded = (value: number): number =>
  255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** The matrices are those of Björn Ottosson, who gave them to the public domain. */
export function srgbToLch([red, green, blue]: Srgb): Lch {
  const [r, g, b] = [linear(red), linear(green), linear(blue)];
  const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const middle = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * long - 2.428592205 * middle + 0.4505937099 * short;
  const y = 0.0259040371 * long + 0.7827717662 * middle - 0.808675766 * short;
  return {
    l: 0.2104542553 * long + 0.793617785 * middle - 0.0040720468 * short,
    c: Math.hypot(x, y),
    h: Math.atan2(y, x),
  };
}

function plain({ l, c, h }: Lch): Srgb {
  const [x, y] = [c * Math.cos(h), c * Math.sin(h)];
  const long = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3;
  const middle = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3;
  const short = (l - 0.0894841775 * x - 1.291485548 * y) ** 3;
  return [
    coded(4.0767416621 * long - 3.3077115913 * middle + 0.2309699292 * short),
    coded(-1.2684380046 * long + 2.6097574011 * middle - 0.3413193965 * short),
    coded(-0.0041960863 * long - 0.7034186147 * middle + 1.707614701 * short),
  ];
}

const shows = (color: Srgb): boolean => color.every((part) => part > -0.5 && part < 255.5);

/** As light and of the same hue, and as vivid as a screen can show it. */
export function lchToSrgb({ l, c, h }: Lch): Srgb {
  let chroma = c;
  let made = plain({ l, c, h });
  while (!shows(made) && chroma > 0.001) {
    chroma *= 0.97;
    made = plain({ l, c: chroma, h });
  }
  const [red, green, blue] = made;
  const whole = (part: number): number => Math.max(0, Math.min(255, Math.round(part)));
  return [whole(red), whole(green), whole(blue)];
}

/** The way from one hue to another by the shorter side, in radians. */
export const hueWay = (from: number, to: number): number =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));
