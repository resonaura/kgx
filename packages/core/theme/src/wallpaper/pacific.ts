/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolveWebAssetUrl } from './glide.js';
import { familyFromPackManifest } from './manager.js';
import type { WallpaperFamily, WallpaperPackManifest } from './types.js';

/**
 * Built-in Pacific Northwest photo pack (10 unmodified full-resolution Pexels originals).
 * Asset paths resolve relative to `/wallpapers/pacific` on the web or
 * `/usr/share/yuzuos/wallpapers/pacific` on Linux. Credits live in `THIRD_PARTY_NOTICES.md`.
 */
export const PACIFIC_PACK_MANIFEST: WallpaperPackManifest = {
  schemaVersion: 1,
  id: 'pacific-northwest',
  name: 'Pacific Northwest',
  subtitle: 'British Columbia & Canadian Rockies · Original Pexels photos',
  category: 'pictures',
  license: 'Pexels License',
  defaultVariant: 'pacific-moraine-lake',
  variants: [
    {
      id: 'pacific-moraine-lake',
      name: 'Moraine Lake',
      fullName: 'Moraine Lake · Banff National Park, AB',
      supportsDynamic: false,
      light: {
        file: 'moraine-lake.jpg',
        thumb: 'thumbs/moraine-lake.png',
        fallback: {
          angle: 160,
          stops: [
            [88, 108, 117],
            [67, 80, 67],
            [71, 66, 58],
          ],
        },
      },
      dark: {
        file: 'moraine-lake.jpg',
        thumb: 'thumbs/moraine-lake.png',
        fallback: {
          angle: 160,
          stops: [
            [57, 70, 76],
            [44, 52, 44],
            [46, 43, 38],
          ],
        },
      },
      tint: { light: [101, 109, 105], dark: [44, 49, 47] },
      topLuminance: { light: 110, dark: 110 },
    },
    {
      id: 'pacific-lake-louise',
      name: 'Lake Louise',
      fullName: 'Lake Louise · Banff National Park, AB',
      supportsDynamic: false,
      light: {
        file: 'lake-louise.jpg',
        thumb: 'thumbs/lake-louise.png',
        fallback: {
          angle: 160,
          stops: [
            [49, 137, 167],
            [49, 66, 75],
            [57, 80, 85],
          ],
        },
      },
      dark: {
        file: 'lake-louise.jpg',
        thumb: 'thumbs/lake-louise.png',
        fallback: {
          angle: 160,
          stops: [
            [32, 89, 109],
            [32, 43, 49],
            [37, 52, 55],
          ],
        },
      },
      tint: { light: [80, 117, 129], dark: [30, 55, 63] },
      topLuminance: { light: 114, dark: 114 },
    },
    {
      id: 'pacific-sunset-pass',
      name: 'Sunset Pass',
      fullName: 'Icefields Parkway · Sunset Pass, AB',
      supportsDynamic: false,
      light: {
        file: 'sunset-pass.jpg',
        thumb: 'thumbs/sunset-pass.png',
        fallback: {
          angle: 160,
          stops: [
            [101, 123, 129],
            [87, 85, 76],
            [67, 53, 35],
          ],
        },
      },
      dark: {
        file: 'sunset-pass.jpg',
        thumb: 'thumbs/sunset-pass.png',
        fallback: {
          angle: 160,
          stops: [
            [66, 80, 84],
            [57, 55, 49],
            [44, 34, 23],
          ],
        },
      },
      tint: { light: [109, 111, 104], dark: [49, 50, 46] },
      topLuminance: { light: 130, dark: 130 },
    },
    {
      id: 'pacific-wedgemount-lake',
      name: 'Wedgemount Lake',
      fullName: 'Wedgemount Lake · Garibaldi Park, BC',
      supportsDynamic: false,
      light: {
        file: 'wedgemount-lake.jpg',
        thumb: 'thumbs/wedgemount-lake.png',
        fallback: {
          angle: 160,
          stops: [
            [142, 152, 185],
            [80, 58, 59],
            [31, 31, 30],
          ],
        },
      },
      dark: {
        file: 'wedgemount-lake.jpg',
        thumb: 'thumbs/wedgemount-lake.png',
        fallback: {
          angle: 160,
          stops: [
            [92, 99, 120],
            [52, 38, 38],
            [20, 20, 20],
          ],
        },
      },
      tint: { light: [109, 104, 114], dark: [49, 46, 53] },
      topLuminance: { light: 146, dark: 146 },
    },
    {
      id: 'pacific-the-lions',
      name: 'The Lions',
      fullName: 'The Lions · Capilano Lake, North Vancouver, BC',
      supportsDynamic: false,
      light: {
        file: 'the-lions.jpg',
        thumb: 'thumbs/the-lions.png',
        fallback: {
          angle: 160,
          stops: [
            [172, 188, 193],
            [60, 66, 73],
            [21, 23, 22],
          ],
        },
      },
      dark: {
        file: 'the-lions.jpg',
        thumb: 'thumbs/the-lions.png',
        fallback: {
          angle: 160,
          stops: [
            [112, 122, 125],
            [39, 43, 47],
            [14, 15, 14],
          ],
        },
      },
      tint: { light: [109, 115, 118], dark: [49, 53, 56] },
      topLuminance: { light: 143, dark: 143 },
    },
    {
      id: 'pacific-point-atkinson',
      name: 'Point Atkinson',
      fullName: 'Point Atkinson Lighthouse · West Vancouver, BC',
      supportsDynamic: false,
      light: {
        file: 'point-atkinson.jpg',
        thumb: 'thumbs/point-atkinson.png',
        fallback: {
          angle: 160,
          stops: [
            [118, 131, 140],
            [78, 87, 89],
            [35, 42, 43],
          ],
        },
      },
      dark: {
        file: 'point-atkinson.jpg',
        thumb: 'thumbs/point-atkinson.png',
        fallback: {
          angle: 160,
          stops: [
            [77, 85, 91],
            [51, 57, 58],
            [23, 27, 28],
          ],
        },
      },
      tint: { light: [102, 111, 114], dark: [45, 50, 53] },
      topLuminance: { light: 125, dark: 125 },
    },
    {
      id: 'pacific-vancouver-island',
      name: 'Vancouver Island',
      fullName: 'Rocky Shore Sunset · Vancouver Island, BC',
      supportsDynamic: false,
      light: {
        file: 'vancouver-island.jpg',
        thumb: 'thumbs/vancouver-island.png',
        fallback: {
          angle: 160,
          stops: [
            [168, 140, 111],
            [101, 93, 89],
            [68, 68, 66],
          ],
        },
      },
      dark: {
        file: 'vancouver-island.jpg',
        thumb: 'thumbs/vancouver-island.png',
        fallback: {
          angle: 160,
          stops: [
            [109, 91, 72],
            [66, 60, 58],
            [44, 44, 43],
          ],
        },
      },
      tint: { light: [132, 122, 112], dark: [65, 58, 52] },
      topLuminance: { light: 166, dark: 166 },
    },
    {
      id: 'pacific-cascade-falls',
      name: 'Cascade Falls',
      fullName: 'Cascade Falls · Mission, BC',
      supportsDynamic: false,
      light: {
        file: 'cascade-falls.jpg',
        thumb: 'thumbs/cascade-falls.png',
        fallback: {
          angle: 160,
          stops: [
            [48, 47, 26],
            [28, 27, 13],
            [14, 16, 11],
          ],
        },
      },
      dark: {
        file: 'cascade-falls.jpg',
        thumb: 'thumbs/cascade-falls.png',
        fallback: {
          angle: 160,
          stops: [
            [31, 31, 17],
            [18, 18, 8],
            [9, 10, 7],
          ],
        },
      },
      tint: { light: [62, 62, 49], dark: [17, 17, 9] },
      topLuminance: { light: 50, dark: 50 },
    },
    {
      id: 'pacific-helmcken-falls',
      name: 'Helmcken Falls',
      fullName: 'Helmcken Falls · Wells Gray, BC',
      supportsDynamic: false,
      light: {
        file: 'helmcken-falls.jpg',
        thumb: 'thumbs/helmcken-falls.png',
        fallback: {
          angle: 160,
          stops: [
            [137, 138, 138],
            [57, 62, 59],
            [29, 36, 30],
          ],
        },
      },
      dark: {
        file: 'helmcken-falls.jpg',
        thumb: 'thumbs/helmcken-falls.png',
        fallback: {
          angle: 160,
          stops: [
            [89, 90, 90],
            [37, 40, 38],
            [19, 23, 20],
          ],
        },
      },
      tint: { light: [99, 103, 101], dark: [43, 45, 44] },
      topLuminance: { light: 178, dark: 178 },
    },
    {
      id: 'pacific-whale-fluke',
      name: 'Pacific Whale',
      fullName: 'Humpback Whale Fluke · BC Coast',
      supportsDynamic: false,
      light: {
        file: 'whale-fluke.jpg',
        thumb: 'thumbs/whale-fluke.png',
        fallback: {
          angle: 160,
          stops: [
            [51, 51, 43],
            [45, 54, 53],
            [38, 65, 73],
          ],
        },
      },
      dark: {
        file: 'whale-fluke.jpg',
        thumb: 'thumbs/whale-fluke.png',
        fallback: {
          angle: 160,
          stops: [
            [33, 33, 28],
            [29, 35, 34],
            [25, 42, 47],
          ],
        },
      },
      tint: { light: [74, 85, 85], dark: [26, 33, 33] },
      topLuminance: { light: 51, dark: 51 },
    },
  ],
};

export function createPacificFamily(
  resolveAsset: (relativeFile: string) => string = (file) =>
    resolveWebAssetUrl(`/wallpapers/pacific/${file}`),
  origin: 'builtin' | 'system' | 'user' = 'builtin',
): WallpaperFamily {
  return familyFromPackManifest(PACIFIC_PACK_MANIFEST, resolveAsset, origin);
}
