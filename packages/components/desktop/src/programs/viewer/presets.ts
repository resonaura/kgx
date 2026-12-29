/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { areTonesPlain, PLAIN_CURVES, PLAIN_LEVELS } from './grade/tones.js';
import { shiftsOf } from './grade/hues.js';
import type {
  ColorAdjustments,
  FilterPresetId,
  GrainConfig,
  ImageTransform,
  PhotoEditState,
} from './types.js';

export const DEFAULT_ADJUSTMENTS: ColorAdjustments = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  saturation: 0,
  vibrance: 0,
  warmth: 0,
  tint: 0,
  clarity: 0,
  blur: 0,
  fade: 0,
  vignette: 0,
  halation: 0,
  brilliance: 0,
  blackPoint: 0,
  sharpness: 0,
  noise: 0,
  sepia: 0,
  monochrome: 0,
  light: 0,
  color: 0,
  chroma: 0,
  cast: 0,
  neutrals: 0,
  tone: 0,
};

export const DEFAULT_GRAIN: GrainConfig = {
  amount: 0,
  size: 1.4,
  colored: false,
  seed: 42,
};

export const DEFAULT_TRANSFORM: ImageTransform = {
  rotation: 0,
  flipH: false,
  flipV: false,
  straighten: 0,
  vertical: 0,
  horizontal: 0,
  crop: null,
};

export const DEFAULT_PHOTO_EDIT: PhotoEditState = {
  preset: 'original',
  presetIntensity: 1,
  adjustments: DEFAULT_ADJUSTMENTS,
  grain: DEFAULT_GRAIN,
  levels: PLAIN_LEVELS,
  curves: PLAIN_CURVES,
  selective: [],
  retouch: [],
  erased: null,
  size: { x: 1, y: 1, dpi: 72 },
  transform: DEFAULT_TRANSFORM,
  markup: [],
};

export interface FilterPresetSpec {
  readonly id: FilterPresetId;
  readonly label: string;
  readonly category: 'natural' | 'film' | 'mono' | 'cinema';
  readonly exposure?: number;
  readonly contrast?: number;
  readonly highlights?: number;
  readonly shadows?: number;
  readonly saturation?: number;
  readonly vibrance?: number;
  readonly warmth?: number;
  readonly tint?: number;
  readonly fade?: number;
  readonly vignette?: number;
  readonly halation?: number;
  readonly monochrome?: readonly [number, number, number];
  readonly sepia?: number;
  readonly shadowTint?: readonly [number, number, number];
  readonly highlightTint?: readonly [number, number, number];
  readonly suggestedGrain?: number;
}

export const FILTER_PRESETS: readonly FilterPresetSpec[] = [
  { id: 'original', label: 'Original', category: 'natural' },
  {
    id: 'vivid',
    label: 'Vivid',
    category: 'natural',
    contrast: 16,
    saturation: 24,
    vibrance: 26,
    highlights: 8,
    shadows: 10,
  },
  {
    id: 'vivid-warm',
    label: 'Vivid Warm',
    category: 'natural',
    contrast: 16,
    saturation: 22,
    vibrance: 24,
    highlights: 6,
    shadows: 10,
    warmth: 24,
    tint: 4,
  },
  {
    id: 'vivid-cool',
    label: 'Vivid Cool',
    category: 'natural',
    contrast: 16,
    saturation: 20,
    vibrance: 24,
    highlights: 8,
    shadows: 8,
    warmth: -24,
  },
  {
    id: 'warm-glow',
    label: 'Warm',
    category: 'natural',
    exposure: 6,
    warmth: 28,
    tint: 6,
    saturation: 12,
    halation: 18,
    highlightTint: [14, 6, -8],
  },
  {
    id: 'dramatic',
    label: 'Dramatic',
    category: 'cinema',
    contrast: 34,
    shadows: -24,
    highlights: -10,
    saturation: -14,
    vignette: 26,
    shadowTint: [-6, 2, 12],
  },
  {
    id: 'dramatic-warm',
    label: 'Dramatic Warm',
    category: 'cinema',
    contrast: 32,
    shadows: -22,
    highlights: -10,
    saturation: -12,
    warmth: 22,
    vignette: 24,
    highlightTint: [8, 3, -6],
  },
  {
    id: 'dramatic-cool',
    label: 'Dramatic Cool',
    category: 'cinema',
    contrast: 34,
    shadows: -24,
    highlights: -8,
    saturation: -18,
    warmth: -22,
    vignette: 26,
    shadowTint: [-8, 2, 14],
  },
  {
    id: 'portrait',
    label: 'Portrait',
    category: 'film',
    exposure: 8,
    contrast: -6,
    shadows: 18,
    warmth: 16,
    tint: 8,
    saturation: -6,
    fade: 14,
    shadowTint: [4, 6, 10],
    highlightTint: [12, 5, -4],
    suggestedGrain: 22,
  },
  {
    id: 'slide',
    label: 'Slide',
    category: 'film',
    contrast: 22,
    saturation: 38,
    vibrance: 20,
    shadows: -10,
    tint: -6,
    vignette: 14,
    suggestedGrain: 14,
  },
  {
    id: 'cine-teal',
    label: 'Cine Teal',
    category: 'cinema',
    contrast: 20,
    shadows: -8,
    saturation: 6,
    vignette: 22,
    halation: 14,
    shadowTint: [-18, 12, 22],
    highlightTint: [20, 8, -14],
    suggestedGrain: 18,
  },
  {
    id: 'matte-fade',
    label: 'Matte',
    category: 'film',
    contrast: -12,
    saturation: -18,
    fade: 34,
    warmth: 8,
    vignette: 12,
    shadowTint: [8, 4, 14],
    suggestedGrain: 26,
  },
  {
    id: 'instant',
    label: 'Instant',
    category: 'film',
    contrast: 8,
    warmth: 18,
    tint: 10,
    fade: 22,
    vignette: 28,
    shadowTint: [-10, 8, 14],
    highlightTint: [16, 12, -10],
    suggestedGrain: 30,
  },
  {
    id: 'mono',
    label: 'Mono',
    category: 'mono',
    contrast: 6,
    monochrome: [0.3, 0.59, 0.11],
  },
  {
    id: 'noir',
    label: 'Noir',
    category: 'mono',
    contrast: 44,
    shadows: -28,
    highlights: 16,
    vignette: 34,
    monochrome: [0.34, 0.56, 0.1],
    suggestedGrain: 32,
  },
  {
    id: 'silver',
    label: 'Silver',
    category: 'mono',
    contrast: 16,
    shadows: 12,
    fade: 10,
    monochrome: [0.28, 0.59, 0.13],
    suggestedGrain: 24,
  },
  {
    id: 'sepia',
    label: 'Sepia',
    category: 'mono',
    contrast: 10,
    fade: 14,
    vignette: 22,
    sepia: 0.88,
    suggestedGrain: 20,
  },
];

export function presetById(id: FilterPresetId): FilterPresetSpec {
  return FILTER_PRESETS.find((preset) => preset.id === id) ?? FILTER_PRESETS[0]!;
}

/** Its colours are not those of the photo any more. */
export const isGraded = ({
  preset,
  presetIntensity,
  grain,
  adjustments,
  ...edit
}: PhotoEditState): boolean =>
  (preset !== 'original' && presetIntensity > 0) ||
  grain.amount > 0 ||
  edit.erased !== null ||
  edit.retouch.length > 0 ||
  shiftsOf(edit.selective) !== null ||
  !areTonesPlain({ preset, presetIntensity, grain, adjustments, ...edit }) ||
  Object.values(adjustments).some((value) => Math.abs(value) > 0.01);

export function isPhotoEdited(edit: PhotoEditState): boolean {
  if (isGraded(edit)) return true;
  if (edit.markup.length > 0 || edit.keywords !== undefined) return true;
  const { transform, size } = edit;
  return (
    size.x !== 1 ||
    size.y !== 1 ||
    size.dpi !== 72 ||
    transform.rotation !== 0 ||
    transform.flipH ||
    transform.flipV ||
    Math.abs(transform.straighten) > 0.05 ||
    transform.vertical !== 0 ||
    transform.horizontal !== 0 ||
    transform.crop !== null
  );
}

/** Computes balanced auto-enhancement values from a sample pixel buffer's luminance range. */
export function computeAutoEnhance(
  pixels: Uint8Array | Uint8ClampedArray,
): Partial<ColorAdjustments> {
  const bins = new Uint32Array(256);
  let total = 0;
  let satSum = 0;
  const step = Math.max(4, Math.floor(pixels.length / 4 / 16000) * 4);
  for (let i = 0; i + 3 < pixels.length; i += step) {
    const r = pixels[i] ?? 0;
    const g = pixels[i + 1] ?? 0;
    const b = pixels[i + 2] ?? 0;
    const luma = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    bins[luma] = (bins[luma] ?? 0) + 1;
    const hi = Math.max(r, g, b);
    const lo = Math.min(r, g, b);
    satSum += hi > 0 ? (hi - lo) / hi : 0;
    total += 1;
  }
  if (total === 0) return { contrast: 12, vibrance: 16 };
  const lowCut = total * 0.02;
  const highCut = total * 0.98;
  let acc = 0;
  let pLow = 0;
  let pHigh = 255;
  for (let i = 0; i < 256; i += 1) {
    acc += bins[i] ?? 0;
    if (acc >= lowCut && pLow === 0) pLow = i;
    if (acc >= highCut) {
      pHigh = i;
      break;
    }
  }
  const mid = (pLow + pHigh) / 2;
  const spread = Math.max(24, pHigh - pLow);
  const exposure = Math.round(Math.max(-35, Math.min(35, ((128 - mid) / 128) * 32)));
  const contrast = Math.round(Math.max(-10, Math.min(34, ((210 - spread) / 210) * 38)));
  const avgSat = satSum / total;
  const vibrance = Math.round(Math.max(0, Math.min(32, (0.48 - avgSat) * 58)));
  const shadows = pLow < 18 ? 14 : 4;
  const highlights = pHigh > 240 ? -12 : 4;
  return { exposure, contrast, vibrance, shadows, highlights, clarity: 10 };
}
