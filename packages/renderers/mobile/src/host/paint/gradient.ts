/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ColorValue, GradientMaterialIR, UiTheme } from '@kgx/ir';
import { oklchToSrgb, resolveColorToSrgb, type RenderContext } from '@kgx/host';

type Lab = readonly [l: number, a: number, b: number, alpha: number];
type Stops = GradientMaterialIR['stops'];

const linear = (channel: number): number => {
  const v = channel / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** Not by way of sRGB for a colour that is outside of it, or everything up to it would be paler. */
function toLab(color: ColorValue, theme: UiTheme): Lab {
  if (color.kind === 'oklch') {
    const hue = (color.h * Math.PI) / 180;
    return [color.l, color.c * Math.cos(hue), color.c * Math.sin(hue), color.a];
  }
  const [red, green, blue, alpha] = resolveColorToSrgb(color, theme);
  const [r, g, b] = [linear(red), linear(green), linear(blue)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    alpha,
  ];
}

/** A colour between two, as a browser mixes them: by how it looks, and weighed by its alpha. */
function between(from: Lab, to: Lab, t: number): string {
  const alpha = from[3] + (to[3] - from[3]) * t;
  const part = (index: 0 | 1 | 2) =>
    alpha === 0 ? 0 : (from[index] * from[3] * (1 - t) + to[index] * to[3] * t) / alpha;
  const [l, a, b] = [part(0), part(1), part(2)];
  return css(oklchToSrgb(l, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI, alpha));
}

const css = ([r, g, b, a]: readonly [number, number, number, number]): string =>
  a >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;

const percent = (offset: number): string => `${Number((offset * 100).toFixed(1))}%`;

/** How many colours stand between two stops of the gradient. More cannot be told from these. */
const STEPS = 8;

/**
 * A clear colour is a black one, and iOS mixes it as such: halfway to white it is grey. So a clear
 * stop has the colours beside it, twice where those differ.
 */
function stopColors(
  { color }: Stops[number],
  beside: readonly (Stops[number] | undefined)[],
  theme: UiTheme,
): string[] {
  const own = resolveColorToSrgb(color, theme);
  if (own[3] > 0) return [css(own)];
  const colors = beside.flatMap((stop) => {
    if (!stop) return [];
    const [r, g, b] = resolveColorToSrgb(stop.color, theme);
    return [css([r, g, b, 0])];
  });
  return colors.length > 0 ? [...new Set(colors)] : [css(own)];
}

/**
 * The stops of a gradient. A browser mixes colours given in OKLCH by how they look, and React
 * Native mixes all of them as red, green and blue, which is another colour in the middle. So the
 * colours in the middle are written out.
 */
function gradientStops(stops: Stops, context: RenderContext): string {
  const looks = stops.some((stop) => stop.color.kind === 'oklch');
  const parts: string[] = [];
  stops.forEach((stop, index) => {
    const before = stops[index - 1];
    if (looks && before) {
      const from = toLab(before.color, context.theme);
      const to = toLab(stop.color, context.theme);
      for (let step = 1; step < STEPS; step++) {
        const t = step / STEPS;
        parts.push(
          `${between(from, to, t)} ${percent(before.offset + (stop.offset - before.offset) * t)}`,
        );
      }
    }
    for (const color of stopColors(stop, [before, stops[index + 1]], context.theme))
      parts.push(`${color} ${percent(stop.offset)}`);
  });
  return parts.join(', ');
}

/** The gradient that the DOM renderer writes, which React Native parses itself. */
export function gradient(material: GradientMaterialIR, context: RenderContext): string {
  const stops = gradientStops(material.stops, context);
  if (material.gradientType === 'linear')
    return `linear-gradient(${material.angleDeg}deg, ${stops})`;
  const { centerX = 0.5, centerY = 0.5, shape = 'circle' } = material.radial ?? {};
  return `radial-gradient(${shape} at ${centerX * 100}% ${centerY * 100}%, ${stops})`;
}
