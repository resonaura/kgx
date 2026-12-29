/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  MarkupFont,
  MarkupItem,
  MarkupPoint,
  MarkupTool,
  PageRotation,
  PdfDocumentModel,
  PdfPageModel,
  PdfTextSpan,
  Quad,
  TextMark,
} from './pdf/types.js';

export type {
  MarkupFont,
  MarkupItem,
  MarkupPoint,
  MarkupTool,
  PageRotation,
  PdfDocumentModel,
  PdfPageModel,
  PdfTextSpan,
  Quad,
  TextMark,
};

export type FilterPresetId =
  | 'original'
  | 'vivid'
  | 'vivid-warm'
  | 'vivid-cool'
  | 'warm-glow'
  | 'dramatic'
  | 'dramatic-warm'
  | 'dramatic-cool'
  | 'mono'
  | 'noir'
  | 'silver'
  | 'portrait'
  | 'slide'
  | 'cine-teal'
  | 'matte-fade'
  | 'instant'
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
  /** Life in the dark parts without a loss in the bright ones. */
  readonly brilliance: number;
  /** 0..100 how far black is pulled up into the dark parts. */
  readonly blackPoint: number;
  /** 0..100. */
  readonly sharpness: number;
  /** 0..100 how much noise is taken away. */
  readonly noise: number;
  /** 0..100. */
  readonly sepia: number;
  /** 0..100 from all colours to none. */
  readonly monochrome: number;
  /** One slider for all of the light, and one for all of the colours. They move several at once. */
  readonly light: number;
  readonly color: number;
  /** Parts strong colours from weak ones, or brings them together. */
  readonly chroma: number;
  /** Takes away what all of the picture leans to, or adds to it. */
  readonly cast: number;
  /** How light the greys of a picture without colours are, and how far its light and dark part. */
  readonly neutrals: number;
  readonly tone: number;
}

/** What becomes black and white, and a middle of 1 that bends what is between them. */
export interface ToneLevels {
  readonly black: number;
  readonly middle: number;
  readonly white: number;
}

export interface CurvePoint {
  readonly x: number;
  readonly y: number;
}

/** From the left to the right, 0..1. `all` comes before those of one colour. */
export interface ToneCurves {
  readonly all: readonly CurvePoint[];
  readonly red: readonly CurvePoint[];
  readonly green: readonly CurvePoint[];
  readonly blue: readonly CurvePoint[];
}

/** A change of one colour and of those around it. */
export interface SelectiveColor {
  /** 0..360 on the wheel of colours, and how far from it the change reaches. */
  readonly hue: number;
  readonly range: number;
  readonly turn: number;
  readonly saturation: number;
  readonly brightness: number;
}

/** A stroke over something that is not to be there. */
export interface RetouchStroke {
  /** On the picture as it was read, 0..1. */
  readonly points: readonly MarkupPoint[];
  /** Half of its width, in parts of the width of the picture. */
  readonly radius: number;
  /** The step to the place that covers it, in parts of the width and the height. */
  readonly from: MarkupPoint;
}

/** What is chosen of a picture, 0 to 255 for every pixel of it as it was read. */
export interface PixelMask {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/** The size that a picture gets against its own, and how close its pixels lie on paper. */
export interface ResultSize {
  readonly x: number;
  readonly y: number;
  readonly dpi: number;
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
  /** How far the picture leans away from the eye, -45..45: at its top, and at its left side. */
  readonly vertical: number;
  readonly horizontal: number;
  readonly crop: CropRect | null;
}

export interface PhotoEditState {
  readonly preset: FilterPresetId;
  /** 0..1 blend strength of the active filter preset. */
  readonly presetIntensity: number;
  readonly adjustments: ColorAdjustments;
  readonly grain: GrainConfig;
  readonly levels: ToneLevels;
  readonly curves: ToneCurves;
  readonly selective: readonly SelectiveColor[];
  readonly retouch: readonly RetouchStroke[];
  /** What was taken out of the picture and lets the ground through. */
  readonly erased: PixelMask | null;
  readonly size: ResultSize;
  readonly transform: ImageTransform;
  readonly markup: readonly MarkupItem[];
  /** Those that the file is to have. Left out while they are the ones it came with. */
  readonly keywords?: readonly string[];
}

export interface RgbHistogram {
  readonly r: Uint32Array;
  readonly g: Uint32Array;
  readonly b: Uint32Array;
  readonly luma: Uint32Array;
  readonly peak: number;
}

export interface SavedSignature {
  readonly id: string;
  readonly label: string;
  readonly strokes: readonly (readonly MarkupPoint[])[];
  /** Its width by its height. */
  readonly aspect?: number;
  /** The strokes are outlines of ink that was seen on paper, to be filled. */
  readonly filled?: boolean;
}

/** What the sidebar shows of a document. */
export type SidebarMode = 'thumbnails' | 'contents' | 'notes';

export type InspectorTab = 'filters' | 'adjust' | 'notes' | 'info';

export interface MarkupStyle {
  readonly tool: MarkupTool;
  readonly color: string;
  readonly strokeWidth: number;
  readonly opacity: number;
  readonly filled: boolean;
  readonly fontSize: number;
  /** The colour inside of shapes. */
  readonly fill: string | null;
  readonly font: MarkupFont;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly align: 'left' | 'center' | 'right';
}

/** The inks of a marker, and what they are called. */
export const MARK_COLORS = [
  ['#ffe14d', 'Yellow'],
  ['#8fe38a', 'Green'],
  ['#8ecbff', 'Blue'],
  ['#ff9ec4', 'Pink'],
  ['#cfa8ff', 'Purple'],
] as const;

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
  fill: null,
  font: 'sans',
  bold: true,
  italic: false,
  align: 'left',
};
