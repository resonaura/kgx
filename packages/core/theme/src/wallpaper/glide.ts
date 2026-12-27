/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { familyFromPackManifest } from './manager.js';
import type { WallpaperFamily, WallpaperPackManifest } from './types.js';

/**
 * Built-in Glide v2 pack manifest (7 colorways x Light & Dark).
 * Asset paths resolve relative to `/wallpapers/glide` on the web or
 * `/usr/share/yuzuos/wallpapers/glide` on Linux.
 */
export const GLIDE_PACK_MANIFEST: WallpaperPackManifest = {
  schemaVersion: 1,
  id: 'glide',
  name: 'Glide',
  subtitle: '7 color variations · Light & Dark',
  category: 'collections',
  author: 'Andrii Vynohradov',
  license: 'Apache-2.0',
  defaultVariant: 'glide-ocean',
  variants: [
    {
      id: 'glide-ocean',
      name: 'Ocean',
      swatch: [88, 152, 204],
      supportsDynamic: true,
      light: {
        file: 'ocean-light.webp',
        thumb: 'thumbs/ocean-light.webp',
        fallback: {
          angle: 145,
          stops: [
            [147, 183, 212],
            [134, 173, 205],
            [160, 195, 220],
          ],
        },
      },
      dark: {
        file: 'ocean-dark.webp',
        thumb: 'thumbs/ocean-dark.webp',
        fallback: {
          angle: 145,
          stops: [
            [9, 22, 42],
            [25, 45, 67],
            [38, 68, 95],
          ],
        },
      },
      tint: { light: [129, 169, 203], dark: [37, 66, 92] },
      topLuminance: { light: 177, dark: 21 },
    },
    {
      id: 'glide-copper',
      name: 'Copper',
      swatch: [218, 128, 82],
      supportsDynamic: true,
      light: {
        file: 'copper-light.webp',
        thumb: 'thumbs/copper-light.webp',
        fallback: {
          angle: 145,
          stops: [
            [228, 163, 120],
            [224, 151, 107],
            [235, 175, 133],
          ],
        },
      },
      dark: {
        file: 'copper-dark.webp',
        thumb: 'thumbs/copper-dark.webp',
        fallback: {
          angle: 145,
          stops: [
            [43, 13, 6],
            [73, 32, 17],
            [107, 50, 25],
          ],
        },
      },
      tint: { light: [223, 149, 104], dark: [131, 64, 32] },
      topLuminance: { light: 174, dark: 19 },
    },
    {
      id: 'glide-forest',
      name: 'Forest',
      swatch: [108, 152, 114],
      supportsDynamic: true,
      light: {
        file: 'forest-light.webp',
        thumb: 'thumbs/forest-light.webp',
        fallback: {
          angle: 145,
          stops: [
            [163, 188, 158],
            [149, 178, 147],
            [177, 199, 168],
          ],
        },
      },
      dark: {
        file: 'forest-dark.webp',
        thumb: 'thumbs/forest-dark.webp',
        fallback: {
          angle: 145,
          stops: [
            [11, 28, 21],
            [33, 51, 39],
            [52, 75, 57],
          ],
        },
      },
      tint: { light: [159, 185, 154], dark: [36, 57, 43] },
      topLuminance: { light: 181, dark: 24 },
    },
    {
      id: 'glide-iris',
      name: 'Iris',
      swatch: [148, 122, 188],
      supportsDynamic: true,
      light: {
        file: 'iris-light.webp',
        thumb: 'thumbs/iris-light.webp',
        fallback: {
          angle: 145,
          stops: [
            [185, 167, 206],
            [175, 155, 198],
            [197, 178, 213],
          ],
        },
      },
      dark: {
        file: 'iris-dark.webp',
        thumb: 'thumbs/iris-dark.webp',
        fallback: {
          angle: 145,
          stops: [
            [24, 18, 44],
            [46, 38, 68],
            [69, 58, 96],
          ],
        },
      },
      tint: { light: [176, 156, 199], dark: [56, 46, 81] },
      topLuminance: { light: 174, dark: 21 },
    },
    {
      id: 'glide-petrol',
      name: 'Petrol',
      swatch: [78, 146, 154],
      supportsDynamic: true,
      light: {
        file: 'petrol-light.webp',
        thumb: 'thumbs/petrol-light.webp',
        fallback: {
          angle: 145,
          stops: [
            [146, 187, 190],
            [132, 178, 182],
            [160, 199, 200],
          ],
        },
      },
      dark: {
        file: 'petrol-dark.webp',
        thumb: 'thumbs/petrol-dark.webp',
        fallback: {
          angle: 145,
          stops: [
            [7, 26, 33],
            [24, 49, 55],
            [38, 72, 79],
          ],
        },
      },
      tint: { light: [132, 177, 182], dark: [30, 61, 68] },
      topLuminance: { light: 179, dark: 22 },
    },
    {
      id: 'glide-slate',
      name: 'Slate',
      swatch: [122, 140, 168],
      supportsDynamic: true,
      light: {
        file: 'slate-light.webp',
        thumb: 'thumbs/slate-light.webp',
        fallback: {
          angle: 145,
          stops: [
            [174, 185, 198],
            [162, 175, 191],
            [187, 195, 204],
          ],
        },
      },
      dark: {
        file: 'slate-dark.webp',
        thumb: 'thumbs/slate-dark.webp',
        fallback: {
          angle: 145,
          stops: [
            [13, 19, 30],
            [34, 41, 55],
            [51, 62, 81],
          ],
        },
      },
      tint: { light: [166, 178, 193], dark: [40, 50, 66] },
      topLuminance: { light: 184, dark: 19 },
    },
    {
      id: 'glide-graphite',
      name: 'Graphite',
      swatch: [116, 118, 124],
      supportsDynamic: true,
      light: {
        file: 'graphite-light.webp',
        thumb: 'thumbs/graphite-light.webp',
        fallback: {
          angle: 145,
          stops: [
            [181, 181, 181],
            [170, 170, 170],
            [193, 193, 193],
          ],
        },
      },
      dark: {
        file: 'graphite-dark.webp',
        thumb: 'thumbs/graphite-dark.webp',
        fallback: {
          angle: 145,
          stops: [
            [19, 19, 19],
            [42, 42, 42],
            [63, 63, 63],
          ],
        },
      },
      tint: { light: [181, 181, 181], dark: [42, 42, 42] },
      topLuminance: { light: 181, dark: 19 },
    },
  ],
};

/** Resolves a web-relative path into an absolute http(s) URL when running in a browser / WASM page. */
export function resolveWebAssetUrl(relativePath: string): string {
  const clean = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  if (typeof globalThis !== 'undefined' && 'location' in globalThis) {
    const href = (globalThis as { location?: { href?: string } }).location?.href;
    if (typeof href === 'string' && /^https?:\/\//i.test(href)) {
      try {
        return new URL(clean, href).href;
      } catch {
        return clean;
      }
    }
  }
  return clean;
}

export function createGlideFamily(
  resolveAsset: (relativeFile: string) => string = (file) =>
    resolveWebAssetUrl(`/wallpapers/glide/${file}`),
  origin: 'builtin' | 'system' | 'user' = 'builtin',
): WallpaperFamily {
  return familyFromPackManifest(GLIDE_PACK_MANIFEST, resolveAsset, origin);
}
