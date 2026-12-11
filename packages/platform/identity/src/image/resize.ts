/* SPDX-License-Identifier: Apache-2.0. */
import type { Rgba } from './png.js';

interface Tap {
  readonly index: number;
  readonly weight: number;
}

/**
 * Source taps for each target index. Shrinking averages the covered area exactly (fractional
 * edges included); growing interpolates linearly between the two nearest source pixels.
 */
function taps(source: number, target: number): Tap[][] {
  const scale = source / target;
  return Array.from({ length: target }, (_, i) => {
    if (scale >= 1) {
      const start = i * scale;
      const end = start + scale;
      const out: Tap[] = [];
      for (let j = Math.floor(start); j < Math.ceil(end); j += 1) {
        const weight = Math.min(end, j + 1) - Math.max(start, j);
        if (weight > 0) out.push({ index: j, weight: weight / scale });
      }
      return out;
    }
    const center = (i + 0.5) * scale - 0.5;
    const j = Math.floor(center);
    const t = center - j;
    const clamp = (k: number) => Math.min(source - 1, Math.max(0, k));
    return [
      { index: clamp(j), weight: 1 - t },
      { index: clamp(j + 1), weight: t },
    ];
  });
}

/** Resizes in premultiplied alpha, so transparent pixels do not bleed their colour into edges. */
export function resize(image: Rgba, width: number, height: number): Rgba {
  if (image.width === width && image.height === height) return image;
  const { data } = image;
  const across = taps(image.width, width);
  const down = taps(image.height, height);
  // Horizontal pass: image.height rows × width columns, premultiplied floats.
  const mid = new Float32Array(image.height * width * 4);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const { index, weight } of across[x] ?? []) {
        const s = (y * image.width + index) * 4;
        const alpha = ((data[s + 3] ?? 0) / 255) * weight;
        r += (data[s] ?? 0) * alpha;
        g += (data[s + 1] ?? 0) * alpha;
        b += (data[s + 2] ?? 0) * alpha;
        a += alpha;
      }
      const o = (y * width + x) * 4;
      mid[o] = r;
      mid[o + 1] = g;
      mid[o + 2] = b;
      mid[o + 3] = a;
    }
  }
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const { index, weight } of down[y] ?? []) {
        const s = (index * width + x) * 4;
        r += (mid[s] ?? 0) * weight;
        g += (mid[s + 1] ?? 0) * weight;
        b += (mid[s + 2] ?? 0) * weight;
        a += (mid[s + 3] ?? 0) * weight;
      }
      const o = (y * width + x) * 4;
      if (a > 0) {
        out[o] = Math.round(Math.min(255, r / a));
        out[o + 1] = Math.round(Math.min(255, g / a));
        out[o + 2] = Math.round(Math.min(255, b / a));
      }
      out[o + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  return { width, height, data: out };
}
