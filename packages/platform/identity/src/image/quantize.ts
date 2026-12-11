/* SPDX-License-Identifier: Apache-2.0. */
import type { Rgba } from './png.js';

/** An RGB colour. */
export type Rgb = readonly [number, number, number];

/** The 16 colours of the standard Windows (VGA) palette, in the order Windows icons use. */
export const VGA_PALETTE: readonly Rgb[] = [
  [0, 0, 0],
  [128, 0, 0],
  [0, 128, 0],
  [128, 128, 0],
  [0, 0, 128],
  [128, 0, 128],
  [0, 128, 128],
  [192, 192, 192],
  [128, 128, 128],
  [255, 0, 0],
  [0, 255, 0],
  [255, 255, 0],
  [0, 0, 255],
  [255, 0, 255],
  [0, 255, 255],
  [255, 255, 255],
];

/** Pixels at or above this alpha are drawn; the rest go to the icon's transparency mask. */
export const OPAQUE = 128;

/**
 * A palette of at most `size` colours for the opaque pixels of `image`, by median cut: the box
 * with the widest channel range is split at its median until there are enough boxes.
 */
export function medianCutPalette(image: Rgba, size: number): Rgb[] {
  const pixels: Rgb[] = [];
  for (let i = 0; i < image.data.length; i += 4) {
    if ((image.data[i + 3] ?? 0) >= OPAQUE) {
      pixels.push([image.data[i] ?? 0, image.data[i + 1] ?? 0, image.data[i + 2] ?? 0]);
    }
  }
  if (!pixels.length) return [[0, 0, 0]];
  const range = (box: Rgb[], channel: number) => {
    let min = 255;
    let max = 0;
    for (const pixel of box) {
      min = Math.min(min, pixel[channel] ?? 0);
      max = Math.max(max, pixel[channel] ?? 0);
    }
    return max - min;
  };
  const boxes: Rgb[][] = [pixels];
  while (boxes.length < size) {
    let widest = -1;
    let channel = 0;
    let spread = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (let c = 0; c < 3; c += 1) {
        const r = range(box, c);
        if (r > spread) {
          spread = r;
          widest = i;
          channel = c;
        }
      }
    });
    if (widest < 0) break;
    const box = (boxes[widest] ?? []).sort((p, q) => (p[channel] ?? 0) - (q[channel] ?? 0));
    const half = box.length >> 1;
    boxes.splice(widest, 1, box.slice(0, half), box.slice(half));
  }
  return boxes.map((box): Rgb => {
    let [r, g, b] = [0, 0, 0];
    for (const [pr, pg, pb] of box) {
      r += pr;
      g += pg;
      b += pb;
    }
    return [Math.round(r / box.length), Math.round(g / box.length), Math.round(b / box.length)];
  });
}

function nearest(palette: readonly Rgb[], r: number, g: number, b: number): number {
  let best = 0;
  let distance = Infinity;
  palette.forEach(([pr, pg, pb], i) => {
    // Weighted for how strongly the eye sees each channel.
    const d = 3 * (r - pr) ** 2 + 4 * (g - pg) ** 2 + 2 * (b - pb) ** 2;
    if (d < distance) {
      distance = d;
      best = i;
    }
  });
  return best;
}

/**
 * Maps every opaque pixel through `pick` (which returns the stored value and the colour it shows)
 * with Floyd–Steinberg error diffusion between opaque pixels. Transparent pixels get 0.
 */
function diffuse(
  image: Rgba,
  pick: (r: number, g: number, b: number) => [number, Rgb],
): Uint32Array {
  const { width, height, data } = image;
  const error = new Float32Array(width * height * 3);
  const out = new Uint32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      if ((data[p * 4 + 3] ?? 0) < OPAQUE) continue;
      const want = [0, 1, 2].map((c) =>
        Math.min(255, Math.max(0, (data[p * 4 + c] ?? 0) + (error[p * 3 + c] ?? 0))),
      );
      const [value, got] = pick(want[0] ?? 0, want[1] ?? 0, want[2] ?? 0);
      out[p] = value;
      for (let c = 0; c < 3; c += 1) {
        const e = (want[c] ?? 0) - (got[c] ?? 0);
        const spread = (dx: number, dy: number, share: number) => {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= width || ny >= height) return;
          const q = ny * width + nx;
          if ((data[q * 4 + 3] ?? 0) >= OPAQUE)
            error[q * 3 + c] = (error[q * 3 + c] ?? 0) + e * share;
        };
        spread(1, 0, 7 / 16);
        spread(-1, 1, 3 / 16);
        spread(0, 1, 5 / 16);
        spread(1, 1, 1 / 16);
      }
    }
  }
  return out;
}

/** Palette indices for `image` with dithering; transparent pixels get index 0. */
export function ditherToPalette(image: Rgba, palette: readonly Rgb[]): Uint8Array {
  return Uint8Array.from(
    diffuse(image, (r, g, b) => {
      const index = nearest(palette, r, g, b);
      return [index, palette[index] ?? [0, 0, 0]];
    }),
  );
}

/** 16-bit 5-5-5 colours (`0RRRRRGGGGGBBBBB`) for `image`, dithered; transparent pixels get 0. */
export function ditherTo555(image: Rgba): Uint16Array {
  const level = (v: number) => Math.round((v * 31) / 255);
  const back = (v: number) => Math.round((v * 255) / 31);
  return Uint16Array.from(
    diffuse(image, (r, g, b) => {
      const [lr, lg, lb] = [level(r), level(g), level(b)];
      return [(lr << 10) | (lg << 5) | lb, [back(lr), back(lg), back(lb)]];
    }),
  );
}
