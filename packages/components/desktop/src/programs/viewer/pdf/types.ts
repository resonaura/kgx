/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface MarkupPoint {
  readonly x: number;
  readonly y: number;
}

export type MarkupTool =
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'text'
  | 'redact'
  | 'note'
  | 'signature';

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
    })
  | (MarkupBase & {
      readonly kind: 'note';
      readonly x: number;
      readonly y: number;
      readonly text: string;
    })
  | (MarkupBase & {
      readonly kind: 'signature';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      /** Strokes in 0..1 local signature pad space. */
      readonly strokes: readonly (readonly MarkupPoint[])[];
    });

export interface PdfEmbeddedImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
  readonly format: 'jpeg' | 'rgb' | 'gray';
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
  readonly images?: Readonly<Record<string, PdfEmbeddedImage>>;
  readonly markup: readonly MarkupItem[];
}

export interface PdfDocumentModel {
  readonly title: string;
  readonly author: string;
  readonly subject: string;
  readonly pages: readonly PdfPageModel[];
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
