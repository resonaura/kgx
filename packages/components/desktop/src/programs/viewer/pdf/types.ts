/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PdfDict, PdfValue } from './objects.js';

export interface MarkupPoint {
  readonly x: number;
  readonly y: number;
}

export type MarkupTool =
  | 'select'
  | 'choose-rect'
  | 'choose-oval'
  | 'lasso'
  | 'smart-lasso'
  | 'alpha'
  | 'sketch'
  | 'pen'
  | 'highlighter'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'callout'
  | 'loupe'
  | 'text'
  | 'redact'
  | 'note'
  | 'signature';

/** Families of letters that every page and every printer has. */
export type MarkupFont = 'sans' | 'serif' | 'mono';

/** How words are marked. */
export type TextMark = 'highlight' | 'underline' | 'strike';
/** The corners of a piece of a line, from where its first letter begins and around with the clock. */
export type Quad = readonly [MarkupPoint, MarkupPoint, MarkupPoint, MarkupPoint];

interface MarkupBase {
  readonly id: string;
  readonly color: string;
  readonly strokeWidth: number;
  readonly opacity: number;
}

/** Coordinates are normalized 0..1 relative to the unrotated page or image bounds. */
export type MarkupItem =
  | (MarkupBase & {
      readonly kind: 'pen' | 'highlighter';
      readonly points: readonly MarkupPoint[];
    })
  | (MarkupBase & {
      readonly kind: 'rect' | 'ellipse' | 'redact';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly filled?: boolean;
      /** The colour inside, where it is not that of the line. */
      readonly fill?: string;
    })
  | (MarkupBase & {
      /** A bubble with a tail that points at something. */
      readonly kind: 'callout';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly tailX: number;
      readonly tailY: number;
      readonly fill?: string;
    })
  | (MarkupBase & {
      /** Shows what is around its middle larger. */
      readonly kind: 'loupe';
      readonly x: number;
      readonly y: number;
      /** Against the shorter side of the picture. */
      readonly radius: number;
      readonly zoom: number;
    })
  | (MarkupBase & {
      readonly kind: 'line' | 'arrow';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    })
  | (MarkupBase & {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly fontSize: number;
      readonly background?: string;
      readonly font?: MarkupFont;
      readonly bold?: boolean;
      readonly italic?: boolean;
      readonly align?: 'left' | 'center' | 'right';
    })
  | (MarkupBase & {
      readonly kind: 'note';
      readonly x: number;
      readonly y: number;
      readonly text: string;
    })
  | (MarkupBase & {
      /** Lies on words and stays on them. */
      readonly kind: 'mark';
      readonly style: TextMark;
      readonly quads: readonly Quad[];
      /** The words themselves. */
      readonly text: string;
      /** What the reader wrote about them. */
      readonly note?: string;
    })
  | (MarkupBase & {
      readonly kind: 'signature';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      /** Strokes in 0..1 local signature pad space. */
      readonly strokes: readonly (readonly MarkupPoint[])[];
      /** They are outlines of ink that was seen on paper, to be filled. */
      readonly filled?: boolean;
    });

/** Where a page of an opened file comes from. Saving copies its objects as they were. */
export interface PdfPageSource {
  readonly file: PdfFile;
  /** Its place in the file that `file.paper()` returns. */
  readonly index: number;
  /** The number of its object, by which links inside the document find it. */
  readonly ref: number | undefined;
  /** Its dictionary with everything it inherits, without markup that Viewer had drawn into it. */
  readonly dict: PdfDict;
}

export interface PdfFile {
  readonly objects: ReadonlyMap<number, PdfValue>;
  readonly catalog: PdfDict;
  readonly info: PdfDict;
  /** Protected files can be read, but their objects cannot be copied. */
  readonly encrypted: boolean;
  /** The one it was before its form was filled in. */
  readonly first?: PdfFile;
  /** The bytes to draw pages from: without the markup, which is drawn over them. */
  readonly paper: () => Uint8Array;
}

export type PageRotation = 0 | 90 | 180 | 270;

export interface PdfPageModel {
  readonly id: string;
  /** Page width in PDF points (72 pt = 1 inch). */
  readonly width: number;
  /** Page height in PDF points. */
  readonly height: number;
  readonly rotation: PageRotation;
  /** Uncompressed PDF content stream operators. */
  readonly stream: string;
  /** The lower left corner of the visible part, when it is not 0, 0. */
  readonly origin?: MarkupPoint;
  readonly source?: PdfPageSource;
  readonly markup: readonly MarkupItem[];
}

export interface PdfDocumentModel {
  readonly title: string;
  readonly author: string;
  readonly subject: string;
  /** Words between commas. */
  readonly keywords?: string;
  readonly pages: readonly PdfPageModel[];
  /** The file it was read from. */
  readonly file?: PdfFile;
}

/** Bounding box of a rendered text span in page points (top-left origin, pre-scale). */
export interface PdfTextSpan {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
}

export function normalizeRotation(degrees: number): PageRotation {
  const mod = (((Math.round(degrees / 90) * 90) % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

export function effectivePageSize(page: Pick<PdfPageModel, 'width' | 'height' | 'rotation'>): {
  readonly width: number;
  readonly height: number;
} {
  return page.rotation === 90 || page.rotation === 270
    ? { width: page.height, height: page.width }
    : { width: page.width, height: page.height };
}
