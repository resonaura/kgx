/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CropRect, MarkupItem, MarkupPoint } from '../types.js';

/** Where a point of the page goes when the page is turned, mirrored or cut. */
export type PointMap = (point: MarkupPoint) => MarkupPoint;

export const turned =
  (degrees: -90 | 90): PointMap =>
  ({ x, y }) =>
    degrees === 90 ? { x: 1 - y, y: x } : { x: y, y: 1 - x };

export const flipped =
  (axis: 'h' | 'v'): PointMap =>
  ({ x, y }) =>
    axis === 'h' ? { x: 1 - x, y } : { x, y: 1 - y };

const WHOLE: CropRect = { x: 0, y: 0, width: 1, height: 1 };

/** From one cut of the picture to another. Null is the whole of it. */
export function croppedFrom(from: CropRect | null, to: CropRect | null): PointMap {
  const a = from ?? WHOLE;
  const b = to ?? WHOLE;
  return ({ x, y }) => ({
    x: (a.x + x * a.width - b.x) / b.width,
    y: (a.y + y * a.height - b.y) / b.height,
  });
}

function boxOf(map: PointMap, x: number, y: number, width: number, height: number): CropRect {
  const a = map({ x, y });
  const b = map({ x: x + width, y: y + height });
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

export const turnedRect = ({ x, y, width, height }: CropRect, degrees: -90 | 90): CropRect =>
  boxOf(turned(degrees), x, y, width, height);

function mapItem(item: MarkupItem, map: PointMap): MarkupItem {
  switch (item.kind) {
    case 'pen':
    case 'highlighter':
      return { ...item, points: item.points.map(map) };
    case 'line':
    case 'arrow': {
      const from = map({ x: item.x1, y: item.y1 });
      const to = map({ x: item.x2, y: item.y2 });
      return { ...item, x1: from.x, y1: from.y, x2: to.x, y2: to.y };
    }
    case 'mark':
      return {
        ...item,
        quads: item.quads.map(([a, b, c, d]) => [map(a), map(b), map(c), map(d)] as const),
      };
    case 'text':
    case 'note':
      return { ...item, ...map(item) };
    case 'loupe':
      return { ...item, ...map(item) };
    case 'callout': {
      const tail = map({ x: item.tailX, y: item.tailY });
      const box = boxOf(map, item.x, item.y, item.width, item.height);
      return { ...item, ...box, tailX: tail.x, tailY: tail.y };
    }
    case 'rect':
    case 'ellipse':
    case 'redact':
      return { ...item, ...boxOf(map, item.x, item.y, item.width, item.height) };
    case 'signature': {
      const box = boxOf(map, item.x, item.y, item.width, item.height);
      const strokes = item.strokes.map((stroke) =>
        stroke.map((point) => {
          const { x, y } = map({
            x: item.x + point.x * item.width,
            y: item.y + point.y * item.height,
          });
          return { x: (x - box.x) / (box.width || 1), y: (y - box.y) / (box.height || 1) };
        }),
      );
      return { ...item, ...box, strokes };
    }
  }
}

/** Markup stays on what it marks. Words stay upright. */
export const mapMarkup = (items: readonly MarkupItem[], map: PointMap): readonly MarkupItem[] =>
  items.map((item) => mapItem(item, map));
