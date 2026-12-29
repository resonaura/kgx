/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupItem, MarkupPoint } from '../pdf/types.js';

/** A place that a mark is pulled by, 0..1 on the picture. */
export interface MarkupHandle extends MarkupPoint {
  readonly id: string;
}

const CORNERS = [
  ['nw', 0, 0],
  ['ne', 1, 0],
  ['se', 1, 1],
  ['sw', 0, 1],
] as const;
const LEAST = 0.008;

/** `aspect` is the width of the picture by its height: the ring of a loupe is round on it. */
export function handlesOf(item: MarkupItem, aspect: number): readonly MarkupHandle[] {
  switch (item.kind) {
    case 'rect':
    case 'ellipse':
    case 'redact':
    case 'signature':
    case 'callout': {
      const corners = CORNERS.map(([id, x, y]) => ({
        id,
        x: item.x + item.width * x,
        y: item.y + item.height * y,
      }));
      return item.kind === 'callout'
        ? [...corners, { id: 'tail', x: item.tailX, y: item.tailY }]
        : corners;
    }
    case 'line':
    case 'arrow':
      return [
        { id: 'from', x: item.x1, y: item.y1 },
        { id: 'to', x: item.x2, y: item.y2 },
      ];
    case 'loupe':
      return [
        { id: 'size', x: item.x + item.radius * Math.min(1, 1 / aspect), y: item.y },
        { id: 'zoom', x: item.x, y: item.y + item.radius * Math.min(1, aspect) },
      ];
    default:
      return [];
  }
}

export function handleAt(
  item: MarkupItem,
  at: MarkupPoint,
  reach: MarkupPoint,
  aspect: number,
): string | null {
  const near = handlesOf(item, aspect).find(
    ({ x, y }) => Math.abs(x - at.x) <= reach.x && Math.abs(y - at.y) <= reach.y,
  );
  return near?.id ?? null;
}

export function pullHandle(
  item: MarkupItem,
  id: string,
  { x, y }: MarkupPoint,
  aspect: number,
): MarkupItem {
  switch (item.kind) {
    case 'callout':
      if (id === 'tail') return { ...item, tailX: x, tailY: y };
      return pullCorner(item, id, x, y);
    case 'rect':
    case 'ellipse':
    case 'redact':
    case 'signature':
      return pullCorner(item, id, x, y);
    case 'line':
    case 'arrow':
      return id === 'from' ? { ...item, x1: x, y1: y } : { ...item, x2: x, y2: y };
    case 'loupe': {
      if (id === 'size') {
        const radius = Math.abs(x - item.x) / Math.min(1, 1 / aspect);
        return { ...item, radius: Math.max(0.03, Math.min(0.5, radius)) };
      }
      // Pulled out for more, and in for less.
      const pull = (y - item.y) / Math.max(0.01, item.radius * Math.min(1, aspect));
      return { ...item, zoom: Math.max(1.1, Math.min(6, 2 * pull)) };
    }
    default:
      return item;
  }
}

type Boxed = Extract<MarkupItem, { kind: 'rect' | 'ellipse' | 'redact' | 'signature' | 'callout' }>;

function pullCorner(item: Boxed, id: string, x: number, y: number): MarkupItem {
  const [right, bottom] = [item.x + item.width, item.y + item.height];
  const left = id.includes('w') ? Math.min(x, right - LEAST) : item.x;
  const top = id.includes('n') ? Math.min(y, bottom - LEAST) : item.y;
  const width = (id.includes('e') ? Math.max(x, left + LEAST) : right) - left;
  const height = (id.includes('s') ? Math.max(y, top + LEAST) : bottom) - top;
  return { ...item, x: left, y: top, width, height };
}

/** One that was drawn from the right to the left has its corners where they belong. */
export function settled(item: MarkupItem): MarkupItem {
  if (!('width' in item) || item.kind === 'signature') return item;
  return {
    ...item,
    x: Math.min(item.x, item.x + item.width),
    y: Math.min(item.y, item.y + item.height),
    width: Math.abs(item.width),
    height: Math.abs(item.height),
  };
}
