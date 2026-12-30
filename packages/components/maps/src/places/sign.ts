/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { KIND_INK, type PlaceKind } from './kinds.js';

/** The side of the picture of a sign, with room for its shadow. */
export const PLACE_SIGN = 24;
const RADIUS = 9;

export interface PlaceGlyph {
  /** Drawn in a square of 24. */
  readonly fill?: string;
  readonly line?: string;
}

/** Signs of places, all drawn for this map. */
export const PLACE_GLYPHS: Readonly<Record<PlaceKind, PlaceGlyph>> = {
  food: {
    line: 'M7 3v5.2a2.3 2.3 0 0 0 4.6 0V3M9.3 3v18M17 21v-7',
    fill: 'M17.9 3c-2.6 1.4-3.7 4.4-3.7 7.4 0 2.2.9 3.7 3.7 3.7z',
  },
  cafe: {
    line: 'M16.5 10h1.4a2.6 2.6 0 0 1 0 5.2h-1.6M8 3.4c-.9 1 .9 1.8 0 3M12.4 3.4c-.9 1 .9 1.8 0 3M4.6 20.4h12',
    fill: 'M4 9h12.8v4.4a4.6 4.6 0 0 1-4.6 4.6H8.6A4.6 4.6 0 0 1 4 13.4z',
  },
  bar: { fill: 'M3.6 4h16.8l-7 8.2V18h3.8v2.2H6.8V18h3.8v-5.8z' },
  shop: {
    line: 'M8.4 9V7a3.6 3.6 0 0 1 7.2 0v2',
    fill: 'M5 8.4h14l1 10.2a2 2 0 0 1-2 2.2H6a2 2 0 0 1-2-2.2z',
  },
  grocery: {
    line: 'M2.8 4.4h2.7l2.6 11h9.6l2.4-7.6H6.6',
    fill: 'M8.6 17.6a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zM17 17.6a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z',
  },
  park: {
    line: 'M12 13v8.4',
    fill: 'M12 2.6a5 5 0 0 1 4.8 3.8 4.7 4.7 0 0 1 .6 8.9 5 5 0 0 1-1.8.3H8.4a4.7 4.7 0 0 1-1.2-9.2A5 5 0 0 1 12 2.6z',
  },
  transit: {
    fill: 'M7.2 3h9.6A2.8 2.8 0 0 1 19.6 5.8v10.4a2 2 0 0 1-1.5 1.9v1.9a1.3 1.3 0 0 1-2.6 0v-1.8h-7v1.8a1.3 1.3 0 0 1-2.6 0v-1.9a2 2 0 0 1-1.5-1.9V5.8A2.8 2.8 0 0 1 7.2 3zM6.8 6.2v5.2h10.4V6.2zM8.3 13.4a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM15.7 13.4a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  },
  train: {
    line: 'M8.2 17.8l-2.6 3.4M15.8 17.8l2.6 3.4',
    fill: 'M9 2.6h6a4 4 0 0 1 4 4v7.6a3.6 3.6 0 0 1-3.6 3.6H8.6A3.6 3.6 0 0 1 5 14.2V6.6a4 4 0 0 1 4-4zM7.4 6.4v4.4h9.2V6.4zM12 12.7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  },
  airport: {
    fill: 'M12 2.2c1 0 1.7 1.3 1.7 3v4l7.7 4.6v2.2l-7.7-2.3v4.4l2.3 1.8v1.7L12 20.5l-4 1.1v-1.7l2.3-1.8v-4.4L2.6 16v-2.2l7.7-4.6v-4c0-1.7.7-3 1.7-3z',
  },
  ferry: {
    line: 'M3 20.4c1.5 1.2 3 1.2 4.5 0s3-1.2 4.5 0 3 1.2 4.5 0 3-1.2 4.5 0',
    fill: 'M10.2 2.8h3.6V6h3.4v4.4l3 1.2-2.2 6.2c-2-.9-3.5-.6-6 .8-2.5-1.4-4-1.7-6-.8l-2.2-6.2 3-1.2V6h3.4z',
  },
  culture: {
    fill: 'M12 2.8l9 4.8v1.8H3V7.6zM5 11h2.6v6.2H5zM10.7 11h2.6v6.2h-2.6zM16.4 11H19v6.2h-2.6zM3.2 18.8h17.6V21H3.2z',
  },
  stage: {
    line: 'M9 17.6V6.2l9.6-2.4v11.6',
    fill: 'M6.6 14.8a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6zM16.2 12.6a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z',
  },
  sight: {
    fill: 'M12 2.8l2.8 5.9 6.4.9-4.7 4.5 1.2 6.5L12 17.5l-5.7 3.1 1.2-6.5L2.8 9.6l6.4-.9z',
  },
  health: { fill: 'M9.3 3.6h5.4v5.7h5.7v5.4h-5.7v5.7H9.3v-5.7H3.6V9.3h5.7z' },
  school: {
    line: 'M20.6 9.6v6',
    fill: 'M12 4l10.2 5L12 14 1.8 9zM6 12.8l6 3 6-3v4.4c-1.6 1.6-3.6 2.4-6 2.4s-4.4-.8-6-2.4z',
  },
  library: {
    fill: 'M3 5c3.2-1.2 6-1 8.2.8v14C9 18.2 6.2 18 3 19zM21 5c-3.2-1.2-6-1-8.2.8v14C15 18.2 17.8 18 21 19z',
  },
  hotel: {
    line: 'M3.2 5v14.6M20.8 19.6v-3',
    fill: 'M7.4 8a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6zM11 8.6h6.2a3.6 3.6 0 0 1 3.6 3.6v5H3.2v-3.6H11z',
  },
  money: {
    fill: 'M3.6 5.6h16.8a1.6 1.6 0 0 1 1.6 1.6v9.6a1.6 1.6 0 0 1-1.6 1.6H3.6A1.6 1.6 0 0 1 2 16.8V7.2a1.6 1.6 0 0 1 1.6-1.6zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z',
  },
  faith: {
    fill: 'M12 2.6l3 4V10l5.4 3.4V21H14v-3.6a2 2 0 0 0-4 0V21H3.6v-7.6L9 10V6.6z',
  },
  office: {
    fill: 'M5.6 3h12.8v18h-4.6v-3.8h-3.6V21H5.6zM8.4 6v2.4h2.4V6zM13.2 6v2.4h2.4V6zM8.4 11v2.4h2.4V11zM13.2 11v2.4h2.4V11z',
  },
  sport: {
    line: 'M5.4 8.6v6.8M8.4 6.4v11.2M15.6 6.4v11.2M18.6 8.6v6.8M8.4 12h7.2M3 11v2M21 11v2',
  },
  parking: { line: 'M8.6 20V4.4h4.6a4.5 4.5 0 0 1 0 9H8.6' },
  fuel: {
    line: 'M15 9.8h1.2a1.7 1.7 0 0 1 1.7 1.7v4.8a1.4 1.4 0 0 0 2.8 0V9l-2.9-3',
    fill: 'M6 3h7.4A1.6 1.6 0 0 1 15 4.6V21H4.4V4.6A1.6 1.6 0 0 1 6 3zM6.8 5.6v4.2h5.8V5.6z',
  },
  post: {
    line: 'M3 7l9 6.6L21 7',
    fill: 'M3.6 5h16.8a1 1 0 0 1 .8.4L12 11.9 2.8 5.4a1 1 0 0 1 .8-.4zM2.6 8.7L12 15.5l9.4-6.8v9a1.3 1.3 0 0 1-1.3 1.3H3.9a1.3 1.3 0 0 1-1.3-1.3z',
  },
  place: { fill: 'M12 7.6a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8z' },
};

/** Draws the sign of a kind around a point; a larger one is made by the scale. */
export function drawPlaceSign(
  context: CanvasRenderingContext2D,
  kind: PlaceKind,
  x: number,
  y: number,
  scale = 1,
): void {
  const { from, to } = KIND_INK[kind];
  const radius = RADIUS * scale;
  context.save();
  context.shadowColor = 'rgba(8, 12, 22, 0.42)';
  context.shadowBlur = 2.5 * scale;
  context.shadowOffsetY = 0.7 * scale;
  const ink = context.createLinearGradient(x, y - radius, x, y + radius);
  ink.addColorStop(0, from);
  ink.addColorStop(1, to);
  context.fillStyle = ink;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
  context.restore();
  context.save();
  context.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  context.lineWidth = 0.7 * scale;
  context.beginPath();
  context.arc(x, y, radius - 0.35 * scale, 0, Math.PI * 2);
  context.stroke();
  const { fill, line } = PLACE_GLYPHS[kind];
  const size = (radius * 1.18) / 24;
  context.translate(x - 12 * size, y - 12 * size);
  context.scale(size, size);
  context.fillStyle = '#ffffff';
  context.strokeStyle = '#ffffff';
  context.lineWidth = 2.3;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  if (fill) context.fill(new Path2D(fill), 'evenodd');
  if (line) context.stroke(new Path2D(line));
  context.restore();
}
