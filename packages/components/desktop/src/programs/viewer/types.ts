/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  MarkupItem,
  MarkupPoint,
  MarkupTool,
  PageRotation,
  PdfDocumentModel,
  PdfPageModel,
  PdfTextSpan,
} from './pdf/types.js';

export type {
  MarkupItem,
  MarkupPoint,
  MarkupTool,
  PageRotation,
  PdfDocumentModel,
  PdfPageModel,
  PdfTextSpan,
};

export type FilterPresetId =
  | 'original'
  | 'vivid'
  | 'warm-glow'
  | 'dramatic'
  | 'noir'
  | 'silver'
  | 'portra'
  | 'velvia'
  | 'cine-teal'
  | 'matte-fade'
  | 'polaroid'
  | 'sepia';

export interface ColorAdjustments {
  readonly exposure: number;
  readonly brightness: number;
  readonly contrast: number;
  readonly highlights: number;
  readonly shadows: number;
  readonly saturation: number;
  readonly vibrance: number;
  readonly warmth: number;
  readonly tint: number;
  readonly clarity: number;
  readonly blur: number;
  readonly fade: number;
  readonly vignette: number;
  readonly halation: number;
}

export interface GrainConfig {
  /** 0..100 organic film grain intensity. */
  readonly amount: number;
  /** 1..3 grain crystal size (1 = Fine 35mm, 2 = Medium, 3 = Coarse 16mm). */
  readonly size: number;
  /** False = classic monochrome silver halide; true = subtle RGB dye grain. */
  readonly colored: boolean;
  readonly seed: number;
}

export interface CropRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ImageTransform {
  readonly rotation: PageRotation;
  readonly flipH: boolean;
  readonly flipV: boolean;
  /** Fine horizon straighten angle in degrees (-45..45). */
  readonly straighten: number;
  readonly crop: CropRect | null;
}

export interface PhotoEditState {
  readonly preset: FilterPresetId;
  /** 0..1 blend strength of the active filter preset. */
  readonly presetIntensity: number;
  readonly adjustments: ColorAdjustments;
  readonly grain: GrainConfig;
  readonly transform: ImageTransform;
  readonly markup: readonly MarkupItem[];
}

export interface RgbHistogram {
  readonly r: Uint16Array;
  readonly g: Uint16Array;
  readonly b: Uint16Array;
  readonly luma: Uint16Array;
  readonly peak: number;
}

export interface SavedSignature {
  readonly id: string;
  readonly label: string;
  readonly strokes: readonly (readonly MarkupPoint[])[];
}

export type InspectorTab = 'filters' | 'adjust' | 'markup' | 'info';

export interface MarkupStyle {
  readonly tool: MarkupTool;
  readonly color: string;
  readonly strokeWidth: number;
  readonly opacity: number;
  readonly filled: boolean;
  readonly fontSize: number;
}

export const MARKUP_COLORS = [
  '#ff3b30',
  '#ff9500',
  '#ffcc00',
  '#34c759',
  '#007aff',
  '#af52de',
  '#ffffff',
  '#141418',
] as const;

export const DEFAULT_MARKUP_STYLE: MarkupStyle = {
  tool: 'pen',
  color: '#ff3b30',
  strokeWidth: 3,
  opacity: 1,
  filled: false,
  fontSize: 18,
};
