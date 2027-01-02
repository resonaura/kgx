/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ArtworkPalette } from './types.js';

export const DEFAULT_PALETTE: ArtworkPalette = {
  primary: [224, 38, 86],
  secondary: [72, 34, 138],
  tertiary: [22, 108, 178],
  accent: [255, 92, 120],
};

function hslToRgb(h: number, s: number, l: number): readonly [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** Deterministic vibrant mesh gradient palette from track/album identity when pixels aren't readable. */
export function paletteFromSeed(seed: string): ArtworkPalette {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const h1 = Math.abs(hash) % 360;
  const h2 = (h1 + 42) % 360;
  const h3 = (h1 + 205) % 360;
  return {
    primary: hslToRgb(h1, 0.72, 0.42),
    secondary: hslToRgb(h2, 0.68, 0.28),
    tertiary: hslToRgb(h3, 0.64, 0.24),
    accent: hslToRgb(h1, 0.86, 0.62),
  };
}

/**
 * Extracts 4 vibrant dominant colors from an album cover URL in real time using offscreen canvas
 * downsampling (falling back cleanly to deterministic seed harmony under headless/CORS contexts).
 */
export async function extractArtworkPalette(
  artworkUrl: string | undefined,
  seed: string,
): Promise<ArtworkPalette> {
  const fallback = paletteFromSeed(seed);
  if (
    !artworkUrl ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof document.createElement !== 'function'
  ) {
    return fallback;
  }
  return new Promise<ArtworkPalette>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(fallback), 1600);
    img.onerror = () => {
      clearTimeout(timer);
      resolve(fallback);
    };
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(fallback);
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        const buckets: { r: number; g: number; b: number; sat: number; count: number }[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i] ?? 0;
          const g = data[i + 1] ?? 0;
          const b = data[i + 2] ?? 0;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const luma = (r * 299 + g * 587 + b * 114) / 1000;
          if (luma < 24 || luma > 240) continue;
          const existing = buckets.find(
            (bk) => Math.abs(bk.r - r) + Math.abs(bk.g - g) + Math.abs(bk.b - b) < 75,
          );
          if (existing) {
            existing.r = (existing.r * existing.count + r) / (existing.count + 1);
            existing.g = (existing.g * existing.count + g) / (existing.count + 1);
            existing.b = (existing.b * existing.count + b) / (existing.count + 1);
            existing.sat = Math.max(existing.sat, sat);
            existing.count += 1;
          } else {
            buckets.push({ r, g, b, sat, count: 1 });
          }
        }
        buckets.sort((a, b) => b.count * (0.4 + b.sat) - a.count * (0.4 + a.sat));
        const pick = (
          idx: number,
          fb: readonly [number, number, number],
        ): readonly [number, number, number] => {
          const b = buckets[idx];
          return b ? [Math.round(b.r), Math.round(b.g), Math.round(b.b)] : fb;
        };
        resolve({
          primary: pick(0, fallback.primary),
          secondary: pick(1, fallback.secondary),
          tertiary: pick(2, fallback.tertiary),
          accent: pick(0, fallback.accent),
        });
      } catch {
        resolve(fallback);
      }
    };
    img.src = artworkUrl;
  });
}
