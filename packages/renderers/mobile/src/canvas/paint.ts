/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Paints and transforms of a 2D canvas that SVG has no element for. */

import type { CanvasGradientLike } from './svg-helpers.js';

export type Matrix = readonly [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The transform that applies `next` first and then `current`, as a canvas adds them up. */
export function multiply(current: Matrix, next: Matrix): Matrix {
  const [a, b, c, d, e, f] = current;
  const [na, nb, nc, nd, ne, nf] = next;
  return [
    a * na + c * nb,
    b * na + d * nb,
    a * nc + c * nd,
    b * nc + d * nd,
    a * ne + c * nf + e,
    b * ne + d * nf + f,
  ];
}

type Stop = CanvasGradientLike['stops'][number];

/** Stops counted from the centre. SVG starts there, and a canvas at the smaller circle. */
export function radialStops({ stops, r0 = 0, r1 = 0 }: CanvasGradientLike): readonly Stop[] {
  if (r0 <= 0 || r1 <= r0) return stops;
  return stops.map(({ offset, color }) => ({ offset: (r0 + offset * (r1 - r0)) / r1, color }));
}

type Rgba = readonly [number, number, number, number];

/** Reads the colours the library writes: hex, `rgb()` and `rgba()`. */
function parseColor(color: string): Rgba | undefined {
  const hex = /^#([\da-f]{3,8})$/i.exec(color.trim())?.[1];
  if (hex) {
    const wide = hex.length < 6 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const part = (at: number) => Number.parseInt(wide.slice(at, at + 2), 16);
    return [part(0), part(2), part(4), wide.length === 8 ? part(6) / 255 : 1];
  }
  const parts = /^rgba?\(([^)]+)\)$/i
    .exec(color.trim())?.[1]
    ?.split(/[\s,/]+/)
    .map(Number);
  if (!parts || parts.length < 3 || parts.some(Number.isNaN)) return undefined;
  const [r = 0, g = 0, b = 0, a = 1] = parts;
  return [r, g, b, a];
}

function colorAt(stops: readonly Stop[], offset: number): string {
  const after = stops.findIndex((stop) => stop.offset >= offset);
  const to = stops[after < 0 ? stops.length - 1 : after];
  const from = stops[after <= 0 ? (after < 0 ? stops.length - 1 : 0) : after - 1];
  if (!to || !from) return 'none';
  const [a, b] = [parseColor(from.color), parseColor(to.color)];
  if (!a || !b || to.offset === from.offset) return to.color;
  const part = (offset - from.offset) / (to.offset - from.offset);
  const mix = (index: 0 | 1 | 2 | 3) => a[index] + (b[index] - a[index]) * part;
  return `rgba(${Math.round(mix(0))}, ${Math.round(mix(1))}, ${Math.round(mix(2))}, ${Number(mix(3).toFixed(3))})`;
}

/** Enough that no step between two colours shows. */
const WEDGES = 120;

/** Wedges around a point. Each reaches under the next one, so that no seam shows between them. */
export function conicWedges(gradient: CanvasGradientLike, radius: number): string {
  const { x0, y0, startAngle = 0 } = gradient;
  const stops = [...gradient.stops].sort((one, other) => one.offset - other.offset);
  const share = (Math.PI * 2) / WEDGES;
  // The far edge of a wedge is straight, so it lies closer than its corners.
  const reach = radius / Math.cos(share * 2);
  const at = (angle: number) =>
    `${(x0 + Math.cos(angle) * reach).toFixed(2)} ${(y0 + Math.sin(angle) * reach).toFixed(2)}`;
  return Array.from({ length: WEDGES }, (_, index) => {
    const from = startAngle + index * share;
    const color = colorAt(stops, (index + 0.5) / WEDGES);
    return `<path d="M${x0.toFixed(2)} ${y0.toFixed(2)}L${at(from)}L${at(from + share * (index === WEDGES - 1 ? 1 : 2))}Z" fill="${color}" />`;
  }).join('');
}
