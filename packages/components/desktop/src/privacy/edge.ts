/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { edgeLightPointerAttenuation, edgeLightRgb } from './camfx-math.js';

/** Straight RGBA pixels of a picture that is stretched over the whole screen. */
export interface EdgePicture {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

export interface EdgeLook {
  readonly brightness: number;
  readonly temperature: number;
  /** What stays free at the top, for the menu bar. */
  readonly top?: number;
}

/** Where the ring lies on a screen, in its own points. */
export interface EdgeRing {
  readonly inset: number;
  readonly thickness: number;
  /** Of the middle of the ring. */
  readonly radius: number;
}

/** The light is soft, so a third of the resolution is enough and cheap to follow the pointer. */
const LONGEST = 480;
const POINTER_RADIUS = 190;

const clamp = (value: number): number => Math.max(0, Math.min(1, value));
const smooth = (value: number): number => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

export function edgeRing(width: number, height: number, brightness: number): EdgeRing {
  const side = Math.min(width, height);
  const thickness = side * (0.055 + clamp(brightness) * 0.055);
  return { inset: side * 0.022, thickness, radius: side * 0.2 - thickness / 2 };
}

/** One closed ring: a nearly white band with a coloured glow that is stronger inside. */
export function edgePicture(width: number, height: number, look: EdgeLook): EdgePicture {
  const scale = Math.min(1, LONGEST / Math.max(width, height, 1));
  const columns = Math.max(1, Math.round(width * scale));
  const rows = Math.max(1, Math.round(height * scale));
  const pixels = new Uint8Array(columns * rows * 4);
  const top = look.top ?? 0;
  const { inset, thickness, radius } = edgeRing(width, height - top, look.brightness);
  const tint = edgeLightRgb(look.temperature);
  const core = tint.map((channel) => 255 - (255 - channel) * 0.3);
  const glow = tint.map((channel) => 255 * (channel / 255) ** 5);
  const halfWidth = width / 2 - inset - thickness / 2;
  const halfHeight = (height - top) / 2 - inset - thickness / 2;
  const strength = 0.62 + clamp(look.brightness) * 0.5;
  const feather = 1.5 / scale;

  for (let row = 0; row < rows; row += 1) {
    const y = Math.abs((row + 0.5) / scale - (height + top) / 2) - halfHeight + radius;
    for (let column = 0; column < columns; column += 1) {
      const x = Math.abs((column + 0.5) / scale - width / 2) - halfWidth + radius;
      const side = Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0);
      const middle = side - radius;
      const beyond = Math.abs(middle) - thickness / 2;
      const band = smooth(0.5 - beyond / (2 * feather));
      const reach = thickness * (middle < 0 ? 0.6 : 0.36);
      const halo = Math.exp(-Math.max(0, beyond) / reach) * (middle < 0 ? 0.92 : 0.72);
      const alpha = band + halo * (1 - band);
      const at = (row * columns + column) * 4;
      // The band takes a little of the glow at its rims, like a lamp behind a diffuser.
      const white = band * (1 - 0.35 * smooth(1 + beyond / (thickness * 0.3)));
      for (let channel = 0; channel < 3; channel += 1) {
        const from = glow[channel] ?? 255;
        pixels[at + channel] = Math.round(from + ((core[channel] ?? 255) - from) * white);
      }
      pixels[at + 3] = Math.round(255 * clamp(alpha * strength) * 0.98);
    }
  }
  return { width: columns, height: rows, pixels };
}

export interface EdgePointer {
  /** In points of the screen. */
  readonly x: number;
  readonly y: number;
}

/**
 * The picture at `level` (0 to 1) with the light parted around the pointer. Writes into `out`, so
 * that following the pointer allocates nothing.
 */
export function partEdge(
  picture: EdgePicture,
  screenWidth: number,
  pointer: EdgePointer | null,
  level: number,
  out: Uint8Array,
): void {
  const { width, height, pixels } = picture;
  out.set(pixels);
  const points = screenWidth / width;
  const near = pointer ? POINTER_RADIUS / points : 0;
  const px = pointer ? pointer.x / points : 0;
  const py = pointer ? pointer.y / points : 0;
  for (let row = 0; row < height; row += 1) {
    const crosses = pointer !== null && Math.abs(row + 0.5 - py) < near;
    if (!crosses && level >= 1) continue;
    for (let column = 0; column < width; column += 1) {
      const at = (row * width + column) * 4 + 3;
      const alpha = pixels[at] ?? 0;
      if (alpha === 0) continue;
      const parted = crosses
        ? edgeLightPointerAttenuation(column + 0.5, row + 0.5, px, py, near)
        : 1;
      out[at] = Math.round(alpha * parted * level);
    }
  }
}
