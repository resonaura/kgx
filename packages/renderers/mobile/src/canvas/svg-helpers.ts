/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { IDENTITY, type Matrix } from './paint.js';

export interface CanvasGradientLike {
  readonly kind: 'linear' | 'radial' | 'conic';
  readonly id: string;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  /** Radii of the two circles of a radial gradient. */
  readonly r0?: number;
  readonly r1?: number;
  /** Where a conic gradient starts, in radians from the x axis. */
  readonly startAngle?: number;
  readonly stops: Array<{ readonly offset: number; readonly color: string }>;
  addColorStop(offset: number, color: string): void;
}

export interface Canvas2dDrawState {
  fillStyle: string | CanvasGradientLike;
  strokeStyle: string | CanvasGradientLike;
  lineWidth: number;
  lineCap: 'butt' | 'round' | 'square';
  lineJoin: 'miter' | 'round' | 'bevel';
  globalAlpha: number;
  font: string;
  textAlign: 'left' | 'right' | 'center' | 'start' | 'end';
  textBaseline: 'top' | 'hanging' | 'middle' | 'alphabetic' | 'ideographic' | 'bottom';
  lineDash: readonly number[];
  matrix: Matrix;
  /** Name of the clip that applies, if any. */
  clip?: string;
}

export function createDefaultCanvas2dState(): Canvas2dDrawState {
  return {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '12px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    lineDash: [],
    matrix: IDENTITY,
  };
}

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function fmt(n: number): string {
  return Number.isFinite(n) ? Number(n.toFixed(2)).toString() : '0';
}

export function parseFontPx(font: string): number {
  const match = font.match(/(\d+(?:\.\d+)?)px/);
  return match ? Number(match[1]) : 12;
}

export function parseFontWeight(font: string): string | undefined {
  const match = font.match(/\b(bold|[1-9]00)\b/i);
  return match?.[1];
}
