/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rect } from './types.js';

export interface Spread {
  readonly id: number;
  /** Where the picture of the window goes, and how much smaller it is. */
  readonly rect: Rect;
  readonly scale: number;
}

interface Item {
  readonly id: number;
  readonly rect: Rect;
}

interface Row {
  readonly items: readonly Item[];
  readonly width: number;
  readonly height: number;
}

const middleX = ({ rect }: Item): number => rect.x + rect.width / 2;
const middleY = ({ rect }: Item): number => rect.y + rect.height / 2;

function intoRows(items: readonly Item[], count: number): readonly Row[] {
  // The windows keep about the place they have: the high ones above, the left ones at the left.
  const sorted = items.toSorted((a, b) => middleY(a) - middleY(b) || a.id - b.id);
  const total = sorted.reduce((sum, { rect }) => sum + rect.width, 0);
  const rows: Item[][] = [[]];
  let filled = 0;
  for (const item of sorted) {
    const left = total * (rows.length / count);
    const row = rows.at(-1);
    if (!row) break;
    if (row.length > 0 && rows.length < count && filled + item.rect.width / 2 > left) {
      rows.push([item]);
    } else row.push(item);
    filled += item.rect.width;
  }
  return rows.map((row) => ({
    items: row.toSorted((a, b) => middleX(a) - middleX(b) || a.id - b.id),
    width: row.reduce((sum, { rect }) => sum + rect.width, 0),
    height: Math.max(...row.map(({ rect }) => rect.height)),
  }));
}

/**
 * Lays windows out beside each other, all by the same scale and never larger than they are. It
 * tries every number of rows and takes the one that leaves the windows largest.
 */
export function spreadWindows(items: readonly Item[], area: Rect, gap = 32): readonly Spread[] {
  if (items.length === 0) return [];
  let best: { readonly rows: readonly Row[]; readonly scale: number } | null = null;
  for (let count = 1; count <= items.length; count += 1) {
    const rows = intoRows(items, count);
    const high = area.height - gap * (rows.length - 1);
    const scale = Math.min(
      1,
      high / rows.reduce((sum, { height }) => sum + height, 0),
      ...rows.map((row) => (area.width - gap * (row.items.length - 1)) / row.width),
    );
    if (scale > 0 && scale > (best?.scale ?? 0)) best = { rows, scale };
  }
  if (!best) return [];
  const { rows, scale } = best;
  const height = rows.reduce((sum, row) => sum + row.height * scale, 0) + gap * (rows.length - 1);
  let y = area.y + (area.height - height) / 2;
  return rows.flatMap((row) => {
    let x = area.x + (area.width - row.width * scale - gap * (row.items.length - 1)) / 2;
    const top = y;
    y += row.height * scale + gap;
    return row.items.map(({ id, rect }): Spread => {
      const size = { width: rect.width * scale, height: rect.height * scale };
      const place = { x, y: top + (row.height * scale - size.height) / 2, ...size };
      x += size.width + gap;
      return { id, rect: place, scale };
    });
  });
}
