/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { GradientMaterial, rgba, SolidMaterial, type ColorValue } from '@kgx/ir';
import { solarKeyframePhase } from './solar.js';
import type {
  ResolvedWallpaper,
  SolarState,
  WallpaperBehavior,
  WallpaperFamily,
  WallpaperFit,
  WallpaperGradientSpec,
  WallpaperImageSpec,
  WallpaperRgb,
  WallpaperSolarKeyframe,
  WallpaperVariant,
} from './types.js';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const lerpRgb = (a: WallpaperRgb, b: WallpaperRgb, t: number): WallpaperRgb => [
  Math.round(lerp(a[0], b[0], t)),
  Math.round(lerp(a[1], b[1], t)),
  Math.round(lerp(a[2], b[2], t)),
];

const lerpAngle = (a: number, b: number, t: number): number => {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
};

export const rgbToHex = ([r, g, b]: WallpaperRgb): string =>
  `#${[r, g, b]
    .map((c) =>
      Math.max(0, Math.min(255, Math.round(c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

export const rgbLuminance = ([r, g, b]: WallpaperRgb): number =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

export function isWallpaperImageSpec(
  value: WallpaperGradientSpec | WallpaperImageSpec,
): value is WallpaperImageSpec {
  return 'src' in value;
}

export function gradientMaterialOf(spec: WallpaperGradientSpec): GradientMaterial | SolidMaterial {
  const { stops, angle } = spec;
  if (stops.length <= 1) {
    const [r, g, b] = stops[0] ?? [32, 34, 42];
    return new SolidMaterial(rgba(r, g, b));
  }
  return new GradientMaterial(
    stops.map(([r, g, b], index): { offset: number; color: ColorValue } => ({
      offset: index / (stops.length - 1),
      color: rgba(r, g, b),
    })),
    angle,
  );
}

function interpolateGradient(
  from: WallpaperGradientSpec,
  to: WallpaperGradientSpec,
  t: number,
): WallpaperGradientSpec {
  const count = Math.max(from.stops.length, to.stops.length);
  const stopAt = (spec: WallpaperGradientSpec, index: number): WallpaperRgb => {
    if (spec.stops.length === 0) return [32, 34, 42];
    const scaled = (index / Math.max(1, count - 1)) * (spec.stops.length - 1);
    const lo = Math.floor(scaled);
    const hi = Math.min(spec.stops.length - 1, Math.ceil(scaled));
    const frac = scaled - lo;
    return lerpRgb(spec.stops[lo] ?? [32, 34, 42], spec.stops[hi] ?? [32, 34, 42], frac);
  };
  const stops: WallpaperRgb[] = [];
  for (let i = 0; i < count; i++) {
    stops.push(lerpRgb(stopAt(from, i), stopAt(to, i), t));
  }
  return { angle: lerpAngle(from.angle, to.angle, t), stops };
}

function sampleSolarKeyframes(
  keyframes: readonly WallpaperSolarKeyframe[],
  phase: number,
): { readonly gradient: WallpaperGradientSpec; readonly tint: WallpaperRgb } {
  const sorted = [...keyframes].sort((a, b) => a.phase - b.phase);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) {
    return {
      gradient: {
        angle: 155,
        stops: [
          [30, 34, 46],
          [18, 20, 28],
        ],
      },
      tint: [80, 110, 170],
    };
  }
  if (sorted.length === 1) return { gradient: first.gradient, tint: first.tint };
  const p = ((phase % 1) + 1) % 1;
  let prev = last;
  let next = first;
  let span = 1 - last.phase + first.phase;
  let offset = p >= last.phase ? p - last.phase : 1 - last.phase + p;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (p >= a.phase && p <= b.phase) {
      prev = a;
      next = b;
      span = b.phase - a.phase;
      offset = p - a.phase;
      break;
    }
  }
  const t = span > 0 ? Math.max(0, Math.min(1, offset / span)) : 0;
  return {
    gradient: interpolateGradient(prev.gradient, next.gradient, t),
    tint: lerpRgb(prev.tint, next.tint, t),
  };
}

/** Resolves a wallpaper variant against appearance, behavior, fit, and live solar state. */
export function resolveWallpaper(options: {
  readonly variant: WallpaperVariant;
  readonly family?: WallpaperFamily;
  readonly systemDark: boolean;
  readonly behavior: WallpaperBehavior;
  readonly fit: WallpaperFit;
  readonly solar: SolarState;
}): ResolvedWallpaper {
  const { variant, family, systemDark, behavior, fit, solar } = options;

  const effectiveDark =
    behavior === 'light'
      ? false
      : behavior === 'dark'
        ? true
        : behavior === 'dynamic'
          ? solar.daylight < 0.5
          : systemDark;
  const appearance: 'light' | 'dark' = effectiveDark ? 'dark' : 'light';

  // 1. Dynamic multi-keyframe solar gradient
  if (behavior === 'dynamic' && variant.solar && variant.solar.length > 0) {
    const sampled = sampleSolarKeyframes(variant.solar, solarKeyframePhase(solar));
    const topStop = sampled.gradient.stops[0] ?? [32, 34, 42];
    return {
      variant,
      family,
      appearance,
      behavior,
      fit,
      backdropMaterial: gradientMaterialOf(sampled.gradient),
      tint: sampled.tint,
      hue: variant.tint,
      washHex: rgbToHex(variant.tint.dark),
      topTone: rgbLuminance(topStop) > 140 ? 'light' : 'dark',
    };
  }

  // 2. Image wallpaper (supports dual Light/Dark pairs + smooth Dynamic solar crossfade!)
  if (
    variant.kind === 'image' &&
    isWallpaperImageSpec(variant.light) &&
    isWallpaperImageSpec(variant.dark)
  ) {
    const lightImg = variant.light;
    const darkImg = variant.dark;
    if (behavior === 'dynamic' && variant.supportsDynamic !== false) {
      const daylight = solar.daylight;
      const backdrop = interpolateGradient(darkImg.fallback, lightImg.fallback, daylight);
      const tint = lerpRgb(variant.tint.dark, variant.tint.light, daylight);
      const lightTop =
        variant.topLuminance?.light ?? rgbLuminance(lightImg.fallback.stops[0] ?? [200, 200, 200]);
      const darkTop =
        variant.topLuminance?.dark ?? rgbLuminance(darkImg.fallback.stops[0] ?? [20, 20, 24]);
      const topLum = lerp(darkTop, lightTop, daylight);
      const solarOverlay =
        solar.warmth > 0.12
          ? new GradientMaterial(
              [
                { offset: 0, color: rgba(255, 174, 108, Number((solar.warmth * 0.16).toFixed(3))) },
                {
                  offset: 0.55,
                  color: rgba(240, 128, 122, Number((solar.warmth * 0.08).toFixed(3))),
                },
                { offset: 1, color: rgba(46, 36, 84, Number((solar.warmth * 0.12).toFixed(3))) },
              ],
              solar.minutes < 720 ? 135 : 225,
            )
          : undefined;
      return {
        variant,
        family,
        appearance,
        behavior,
        fit,
        backdropMaterial: gradientMaterialOf(backdrop),
        primaryImage: { src: darkImg.src, thumb: darkImg.thumb, opacity: 1 },
        ...(daylight > 0.01 && lightImg.src !== darkImg.src
          ? {
              secondaryImage: {
                src: lightImg.src,
                thumb: lightImg.thumb,
                opacity: Number(daylight.toFixed(3)),
              },
            }
          : {}),
        ...(solarOverlay ? { solarOverlay } : {}),
        tint,
        hue: variant.tint,
        washHex: rgbToHex(variant.tint.dark),
        topTone: topLum > 140 ? 'light' : 'dark',
      };
    }

    const chosen = effectiveDark ? darkImg : lightImg;
    const topLum =
      (effectiveDark ? variant.topLuminance?.dark : variant.topLuminance?.light) ??
      rgbLuminance(chosen.fallback.stops[0] ?? [32, 34, 42]);
    return {
      variant,
      family,
      appearance,
      behavior,
      fit,
      backdropMaterial: gradientMaterialOf(chosen.fallback),
      primaryImage: { src: chosen.src, thumb: chosen.thumb, opacity: 1 },
      tint: effectiveDark ? variant.tint.dark : variant.tint.light,
      hue: variant.tint,
      washHex: rgbToHex(variant.tint.dark),
      topTone: topLum > 140 ? 'light' : 'dark',
    };
  }

  // 3. Dual-mode gradient or solid wallpaper (also smoothly interpolates if Dynamic!)
  const lightGrad = isWallpaperImageSpec(variant.light) ? variant.light.fallback : variant.light;
  const darkGrad = isWallpaperImageSpec(variant.dark) ? variant.dark.fallback : variant.dark;
  const gradient =
    behavior === 'dynamic'
      ? interpolateGradient(darkGrad, lightGrad, solar.daylight)
      : effectiveDark
        ? darkGrad
        : lightGrad;
  const tint =
    behavior === 'dynamic'
      ? lerpRgb(variant.tint.dark, variant.tint.light, solar.daylight)
      : effectiveDark
        ? variant.tint.dark
        : variant.tint.light;
  const topStop = gradient.stops[0] ?? [32, 34, 42];
  return {
    variant,
    family,
    appearance,
    behavior,
    fit,
    backdropMaterial: gradientMaterialOf(gradient),
    tint,
    hue: variant.tint,
    washHex: rgbToHex(variant.tint.dark),
    topTone: rgbLuminance(topStop) > 140 ? 'light' : 'dark',
  };
}
