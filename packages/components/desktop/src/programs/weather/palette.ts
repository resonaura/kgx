/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { GradientMaterial, rgba, type ColorValue } from '@kgx/ir';
import type { WeatherSceneKind } from './types.js';

export type Rgb = readonly [number, number, number];

export interface SkyPalette {
  /** Top, upper-mid, lower-mid, horizon sky RGB stops for smooth pixel-accurate sky dome. */
  readonly skyRgb: readonly [Rgb, Rgb, Rgb, Rgb];
  readonly irStops: readonly [ColorValue, ColorValue, ColorValue];
  /** Illuminated upper cloud crest RGB. */
  readonly cloudLit: Rgb;
  /** Mid-density cloud body RGB. */
  readonly cloudMid: Rgb;
  /** Deep self-shadowed cloud underbelly RGB. */
  readonly cloudShadow: Rgb;
  /** Overall cloud opacity 0..1. */
  readonly cloudOpacity: number;
  /** Density threshold (higher = sparser puffy clouds, lower = dense storm overcast). */
  readonly cloudThreshold: number;
  /** Softness of cloud edge transition. */
  readonly cloudSoftness: number;
  /** Vertical extent where clouds fade toward horizon (0..1 of viewport height). */
  readonly cloudFloor: number;
  readonly starOpacity: number;
  readonly sunOpacity: number;
  readonly sunRgb: Rgb;
  readonly sunPos: readonly [number, number];
  readonly moonGlow: number;
  readonly fogOpacity: number;
  readonly cardTint: ColorValue;
  readonly accent: ColorValue;
  readonly accentCss: string;
}

const PALETTES: Readonly<Record<WeatherSceneKind, SkyPalette>> = {
  'clear-day': {
    skyRgb: [
      [20, 88, 186],
      [44, 124, 214],
      [88, 162, 232],
      [148, 204, 246],
    ],
    irStops: [rgba(20, 88, 186), rgba(44, 124, 214), rgba(148, 204, 246)],
    cloudLit: [255, 255, 255],
    cloudMid: [228, 240, 252],
    cloudShadow: [152, 188, 226],
    cloudOpacity: 0.32,
    cloudThreshold: 0.64,
    cloudSoftness: 0.22,
    cloudFloor: 0.62,
    starOpacity: 0,
    sunOpacity: 0.95,
    sunRgb: [255, 246, 204],
    sunPos: [0.78, 0.17],
    moonGlow: 0,
    fogOpacity: 0,
    cardTint: rgba(14, 44, 88, 0.36),
    accent: rgba(255, 214, 94),
    accentCss: '#ffd65e',
  },
  'clear-night': {
    skyRgb: [
      [4, 8, 20],
      [9, 18, 38],
      [17, 32, 62],
      [28, 48, 86],
    ],
    irStops: [rgba(4, 8, 20), rgba(9, 18, 38), rgba(28, 48, 86)],
    cloudLit: [92, 118, 162],
    cloudMid: [38, 54, 86],
    cloudShadow: [14, 22, 42],
    cloudOpacity: 0.24,
    cloudThreshold: 0.66,
    cloudSoftness: 0.22,
    cloudFloor: 0.56,
    starOpacity: 1,
    sunOpacity: 0,
    sunRgb: [220, 236, 255],
    sunPos: [0.8, 0.16],
    moonGlow: 0.85,
    fogOpacity: 0,
    cardTint: rgba(10, 18, 36, 0.48),
    accent: rgba(130, 202, 255),
    accentCss: '#82caff',
  },
  sunset: {
    skyRgb: [
      [22, 32, 68],
      [78, 56, 98],
      [182, 102, 94],
      [246, 178, 100],
    ],
    irStops: [rgba(22, 32, 68), rgba(182, 102, 94), rgba(246, 178, 100)],
    cloudLit: [255, 214, 148],
    cloudMid: [212, 126, 112],
    cloudShadow: [68, 52, 92],
    cloudOpacity: 0.82,
    cloudThreshold: 0.42,
    cloudSoftness: 0.23,
    cloudFloor: 0.72,
    starOpacity: 0,
    sunOpacity: 0.92,
    sunRgb: [255, 206, 122],
    sunPos: [0.72, 0.44],
    moonGlow: 0,
    fogOpacity: 0.08,
    cardTint: rgba(24, 20, 42, 0.42),
    accent: rgba(255, 204, 102),
    accentCss: '#ffcc66',
  },
  'partly-cloudy-day': {
    skyRgb: [
      [28, 86, 158],
      [54, 118, 184],
      [98, 156, 210],
      [152, 194, 228],
    ],
    irStops: [rgba(28, 86, 158), rgba(54, 118, 184), rgba(152, 194, 228)],
    cloudLit: [252, 254, 255],
    cloudMid: [212, 226, 240],
    cloudShadow: [122, 150, 182],
    cloudOpacity: 0.92,
    cloudThreshold: 0.44,
    cloudSoftness: 0.2,
    cloudFloor: 0.72,
    starOpacity: 0,
    sunOpacity: 0.62,
    sunRgb: [255, 245, 214],
    sunPos: [0.78, 0.17],
    moonGlow: 0,
    fogOpacity: 0,
    cardTint: rgba(18, 40, 72, 0.4),
    accent: rgba(140, 222, 255),
    accentCss: '#8cdeff',
  },
  'partly-cloudy-night': {
    skyRgb: [
      [8, 15, 32],
      [16, 28, 52],
      [26, 42, 72],
      [36, 56, 88],
    ],
    irStops: [rgba(8, 15, 32), rgba(16, 28, 52), rgba(36, 56, 88)],
    cloudLit: [128, 150, 184],
    cloudMid: [58, 76, 106],
    cloudShadow: [18, 28, 48],
    cloudOpacity: 0.78,
    cloudThreshold: 0.49,
    cloudSoftness: 0.22,
    cloudFloor: 0.64,
    starOpacity: 0.65,
    sunOpacity: 0,
    sunRgb: [220, 232, 250],
    sunPos: [0.78, 0.16],
    moonGlow: 0.55,
    fogOpacity: 0,
    cardTint: rgba(12, 20, 36, 0.48),
    accent: rgba(126, 206, 255),
    accentCss: '#7eceff',
  },
  overcast: {
    skyRgb: [
      [32, 43, 56],
      [48, 62, 78],
      [66, 82, 98],
      [82, 98, 114],
    ],
    irStops: [rgba(32, 43, 56), rgba(48, 62, 78), rgba(82, 98, 114)],
    cloudLit: [174, 188, 202],
    cloudMid: [104, 118, 134],
    cloudShadow: [42, 52, 66],
    cloudOpacity: 0.88,
    cloudThreshold: 0.34,
    cloudSoftness: 0.28,
    cloudFloor: 0.72,
    starOpacity: 0,
    sunOpacity: 0.08,
    sunRgb: [230, 236, 245],
    sunPos: [0.74, 0.2],
    moonGlow: 0,
    fogOpacity: 0.14,
    cardTint: rgba(20, 30, 44, 0.44),
    accent: rgba(152, 214, 248),
    accentCss: '#98d6f8',
  },
  fog: {
    skyRgb: [
      [44, 56, 68],
      [68, 82, 96],
      [96, 112, 126],
      [122, 136, 148],
    ],
    irStops: [rgba(44, 56, 68), rgba(68, 82, 96), rgba(122, 136, 148)],
    cloudLit: [212, 222, 232],
    cloudMid: [148, 162, 176],
    cloudShadow: [78, 92, 108],
    cloudOpacity: 0.7,
    cloudThreshold: 0.32,
    cloudSoftness: 0.34,
    cloudFloor: 0.86,
    starOpacity: 0,
    sunOpacity: 0.14,
    sunRgb: [245, 242, 230],
    sunPos: [0.7, 0.24],
    moonGlow: 0,
    fogOpacity: 0.44,
    cardTint: rgba(26, 38, 52, 0.44),
    accent: rgba(186, 224, 242),
    accentCss: '#bae0f2',
  },
  drizzle: {
    skyRgb: [
      [22, 33, 48],
      [32, 46, 65],
      [42, 60, 82],
      [52, 72, 96],
    ],
    irStops: [rgba(22, 33, 48), rgba(32, 46, 65), rgba(52, 72, 96)],
    cloudLit: [132, 152, 174],
    cloudMid: [66, 84, 106],
    cloudShadow: [24, 34, 48],
    cloudOpacity: 0.86,
    cloudThreshold: 0.34,
    cloudSoftness: 0.28,
    cloudFloor: 0.66,
    starOpacity: 0,
    sunOpacity: 0,
    sunRgb: [210, 224, 240],
    sunPos: [0.72, 0.2],
    moonGlow: 0,
    fogOpacity: 0.14,
    cardTint: rgba(16, 26, 40, 0.48),
    accent: rgba(114, 212, 255),
    accentCss: '#72d4ff',
  },
  rain: {
    skyRgb: [
      [14, 24, 38],
      [22, 36, 55],
      [30, 48, 70],
      [38, 58, 82],
    ],
    irStops: [rgba(14, 24, 38), rgba(22, 36, 55), rgba(38, 58, 82)],
    cloudLit: [116, 134, 154],
    cloudMid: [54, 70, 90],
    cloudShadow: [16, 24, 38],
    cloudOpacity: 0.92,
    cloudThreshold: 0.32,
    cloudSoftness: 0.28,
    cloudFloor: 0.64,
    starOpacity: 0,
    sunOpacity: 0,
    sunRgb: [200, 218, 240],
    sunPos: [0.72, 0.2],
    moonGlow: 0,
    fogOpacity: 0.12,
    cardTint: rgba(14, 25, 40, 0.48),
    accent: rgba(96, 208, 255),
    accentCss: '#60d0ff',
  },
  'heavy-rain': {
    skyRgb: [
      [10, 17, 28],
      [16, 28, 44],
      [24, 39, 58],
      [30, 48, 70],
    ],
    irStops: [rgba(10, 17, 28), rgba(16, 28, 44), rgba(30, 48, 70)],
    cloudLit: [92, 108, 128],
    cloudMid: [40, 52, 70],
    cloudShadow: [10, 16, 26],
    cloudOpacity: 0.95,
    cloudThreshold: 0.29,
    cloudSoftness: 0.27,
    cloudFloor: 0.66,
    starOpacity: 0,
    sunOpacity: 0,
    sunRgb: [180, 200, 224],
    sunPos: [0.72, 0.2],
    moonGlow: 0,
    fogOpacity: 0.18,
    cardTint: rgba(12, 20, 34, 0.52),
    accent: rgba(92, 202, 255),
    accentCss: '#5ccaff',
  },
  thunderstorm: {
    skyRgb: [
      [8, 12, 24],
      [16, 22, 42],
      [24, 33, 58],
      [32, 42, 68],
    ],
    irStops: [rgba(8, 12, 24), rgba(16, 22, 42), rgba(32, 42, 68)],
    cloudLit: [108, 120, 152],
    cloudMid: [40, 48, 72],
    cloudShadow: [10, 14, 26],
    cloudOpacity: 0.96,
    cloudThreshold: 0.28,
    cloudSoftness: 0.26,
    cloudFloor: 0.68,
    starOpacity: 0,
    sunOpacity: 0,
    sunRgb: [200, 214, 255],
    sunPos: [0.72, 0.2],
    moonGlow: 0,
    fogOpacity: 0.14,
    cardTint: rgba(12, 18, 34, 0.52),
    accent: rgba(164, 188, 255),
    accentCss: '#a4bcff',
  },
  snow: {
    skyRgb: [
      [34, 48, 66],
      [52, 70, 92],
      [74, 96, 120],
      [102, 124, 148],
    ],
    irStops: [rgba(34, 48, 66), rgba(52, 70, 92), rgba(102, 124, 148)],
    cloudLit: [228, 238, 248],
    cloudMid: [152, 172, 194],
    cloudShadow: [70, 88, 110],
    cloudOpacity: 0.88,
    cloudThreshold: 0.34,
    cloudSoftness: 0.3,
    cloudFloor: 0.72,
    starOpacity: 0,
    sunOpacity: 0.14,
    sunRgb: [244, 250, 255],
    sunPos: [0.72, 0.22],
    moonGlow: 0,
    fogOpacity: 0.22,
    cardTint: rgba(22, 36, 54, 0.44),
    accent: rgba(188, 232, 255),
    accentCss: '#bce8ff',
  },
  sleet: {
    skyRgb: [
      [24, 36, 52],
      [38, 54, 74],
      [54, 74, 96],
      [70, 92, 114],
    ],
    irStops: [rgba(24, 36, 52), rgba(38, 54, 74), rgba(70, 92, 114)],
    cloudLit: [172, 188, 206],
    cloudMid: [82, 100, 122],
    cloudShadow: [26, 38, 54],
    cloudOpacity: 0.9,
    cloudThreshold: 0.32,
    cloudSoftness: 0.28,
    cloudFloor: 0.68,
    starOpacity: 0,
    sunOpacity: 0,
    sunRgb: [210, 224, 240],
    sunPos: [0.72, 0.2],
    moonGlow: 0,
    fogOpacity: 0.18,
    cardTint: rgba(16, 28, 42, 0.48),
    accent: rgba(144, 224, 255),
    accentCss: '#90e0ff',
  },
};

export function skyPaletteOf(scene: WeatherSceneKind): SkyPalette {
  return PALETTES[scene];
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [lerpNum(a[0], b[0], t), lerpNum(a[1], b[1], t), lerpNum(a[2], b[2], t)];
}

/** Smoothly blends every numeric and RGB sky parameter during live weather or city transitions. */
export function blendSkyPalettes(from: SkyPalette, to: SkyPalette, t: number): SkyPalette {
  const k = Math.max(0, Math.min(1, t));
  if (k <= 0) return from;
  if (k >= 1) return to;
  return {
    skyRgb: [
      lerpRgb(from.skyRgb[0], to.skyRgb[0], k),
      lerpRgb(from.skyRgb[1], to.skyRgb[1], k),
      lerpRgb(from.skyRgb[2], to.skyRgb[2], k),
      lerpRgb(from.skyRgb[3], to.skyRgb[3], k),
    ],
    irStops: k < 0.5 ? from.irStops : to.irStops,
    cloudLit: lerpRgb(from.cloudLit, to.cloudLit, k),
    cloudMid: lerpRgb(from.cloudMid, to.cloudMid, k),
    cloudShadow: lerpRgb(from.cloudShadow, to.cloudShadow, k),
    cloudOpacity: lerpNum(from.cloudOpacity, to.cloudOpacity, k),
    cloudThreshold: lerpNum(from.cloudThreshold, to.cloudThreshold, k),
    cloudSoftness: lerpNum(from.cloudSoftness, to.cloudSoftness, k),
    cloudFloor: lerpNum(from.cloudFloor, to.cloudFloor, k),
    starOpacity: lerpNum(from.starOpacity, to.starOpacity, k),
    sunOpacity: lerpNum(from.sunOpacity, to.sunOpacity, k),
    sunRgb: lerpRgb(from.sunRgb, to.sunRgb, k),
    sunPos: [lerpNum(from.sunPos[0], to.sunPos[0], k), lerpNum(from.sunPos[1], to.sunPos[1], k)],
    moonGlow: lerpNum(from.moonGlow, to.moonGlow, k),
    fogOpacity: lerpNum(from.fogOpacity, to.fogOpacity, k),
    cardTint: k < 0.5 ? from.cardTint : to.cardTint,
    accent: k < 0.5 ? from.accent : to.accent,
    accentCss: k < 0.5 ? from.accentCss : to.accentCss,
  };
}

export interface CloudProfile {
  readonly originX: number;
  readonly originY: number;
  readonly detailOffsetX: number;
  readonly detailOffsetY: number;
  readonly macroScale: number;
  readonly warpAmpX: number;
  readonly warpAmpY: number;
  readonly detailMix: number;
  readonly thresholdJitter: number;
  readonly canopyTilt: number;
  readonly flipX: 1 | -1;
  readonly flipY: 1 | -1;
  readonly transpose: boolean;
  readonly driftDir: 1 | -1;
}

function hashSeed(seed: number, salt: number): number {
  const s = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Builds a physically bounded randomized cloud formation profile that preserves FBM realism and seamless tiling. */
export function createCloudProfile(seed: number): CloudProfile {
  const r = (salt: number) => hashSeed(seed, salt);
  return {
    originX: r(1) * 128,
    originY: r(2) * 128,
    detailOffsetX: r(3) * 128,
    detailOffsetY: r(4) * 128,
    macroScale: 0.86 + r(5) * 0.3,
    warpAmpX: 15 + r(6) * 9,
    warpAmpY: 11 + r(7) * 7,
    detailMix: 0.24 + r(8) * 0.11,
    thresholdJitter: (r(9) - 0.5) * 0.05,
    canopyTilt: (r(10) - 0.5) * 0.1,
    flipX: r(11) > 0.5 ? 1 : -1,
    flipY: r(12) > 0.5 ? 1 : -1,
    transpose: r(13) > 0.5,
    driftDir: r(14) > 0.32 ? 1 : -1,
  };
}

/** Smoothly eases continuous cloud shape parameters during city or weather switches without popping. */
export function blendCloudProfiles(from: CloudProfile, to: CloudProfile, t: number): CloudProfile {
  const k = Math.max(0, Math.min(1, t));
  return {
    ...from,
    macroScale: lerpNum(from.macroScale, to.macroScale, k),
    warpAmpX: lerpNum(from.warpAmpX, to.warpAmpX, k),
    warpAmpY: lerpNum(from.warpAmpY, to.warpAmpY, k),
    detailMix: lerpNum(from.detailMix, to.detailMix, k),
    thresholdJitter: lerpNum(from.thresholdJitter, to.thresholdJitter, k),
    canopyTilt: lerpNum(from.canopyTilt, to.canopyTilt, k),
  };
}

export function sampleSkyStop(
  stops: readonly [Rgb, Rgb, Rgb, Rgb],
  v: number,
): readonly [number, number, number] {
  const [a, b, t] =
    v < 0.34
      ? [stops[0], stops[1], v / 0.34]
      : v < 0.7
        ? [stops[1], stops[2], (v - 0.34) / 0.36]
        : [stops[2], stops[3], (v - 0.7) / 0.3];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function skyGradientMaterial(scene: WeatherSceneKind): GradientMaterial {
  const { irStops } = PALETTES[scene];
  return new GradientMaterial(
    [
      { offset: 0, color: irStops[0] },
      { offset: 0.52, color: irStops[1] },
      { offset: 1, color: irStops[2] },
    ],
    176,
    'linear',
  );
}
