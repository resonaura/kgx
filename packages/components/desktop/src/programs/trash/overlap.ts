/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { boxAt, DOCK, rowWidth, type DockSide, type DockSlot } from '@kgx/shell';
import { EVERYWHERE, isShown, spaceOn, type Rect } from '@kgx/spaces';
import type { ShellState } from '../../core/shell.js';

export type TrashSplitSide = 'left' | 'right' | 'top' | 'bottom';
export type TrashSplitCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/**
 * Spatial coverage of windows behind the Dock's Trash tile in normalized `[0, 1]^2` tile space.
 * Kept compact and quantized so unrelated drags never re-render the Trash foreground.
 */
export type TrashCoverage =
  | { readonly kind: 'wallpaper' }
  | { readonly kind: 'monochrome' }
  | { readonly kind: 'edge'; readonly side: TrashSplitSide; readonly split: number }
  | {
      readonly kind: 'corner';
      readonly corner: TrashSplitCorner;
      readonly splitX: number;
      readonly splitY: number;
    }
  | { readonly kind: 'blend'; readonly exposure: number };

interface NormRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const WALLPAPER: TrashCoverage = { kind: 'wallpaper' };
const MONOCHROME: TrashCoverage = { kind: 'monochrome' };
const EDGE_EPS = 0.03;
const FULL_THRESHOLD = 0.98;
const EMPTY_THRESHOLD = 0.02;
const SOLID_FILL_RATIO = 0.92;

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const quantizeSplit = (value: number): number =>
  Math.max(0.02, Math.min(0.98, Math.round(value * 100) / 100));
const quantizeExposure = (value: number): number =>
  Math.max(0.02, Math.min(0.98, Math.round(value * 50) / 50));

export function sameTrashCoverage(a: TrashCoverage, b: TrashCoverage): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'edge' && b.kind === 'edge') {
    return a.side === b.side && a.split === b.split;
  }
  if (a.kind === 'corner' && b.kind === 'corner') {
    return a.corner === b.corner && a.splitX === b.splitX && a.splitY === b.splitY;
  }
  if (a.kind === 'blend' && b.kind === 'blend') {
    return a.exposure === b.exposure;
  }
  return true;
}

/**
 * Computes the resting screen rectangle of the last tile, the Trash, inside the Dock centered on
 * the `side` of `frame`, matching `@kgx/shell`'s `Dock` layout subpixel-for-subpixel.
 */
export function trashTileRect(
  frame: Rect,
  tile: number,
  slots: readonly DockSlot[],
  margin: number,
  side: DockSide = 'bottom',
): Rect {
  const part = tile / DOCK.tile;
  const gap = DOCK.gap * part;
  const full = rowWidth(slots, gap);
  const [long, depth] =
    side === 'bottom' ? [frame.width, frame.height] : [frame.height, frame.width];
  const across = depth - margin - DOCK.baseline * part - tile;
  const { left, top } = boxAt(side, depth, (long + full) / 2 - tile, across, tile, tile);
  return { x: frame.x + left, y: frame.y + top, width: tile, height: tile };
}

/** Exact union area of axis-aligned normalized rectangles in `[0, 1]^2`. */
function unionArea(rects: readonly NormRect[]): number {
  if (rects.length === 0) return 0;
  const first = rects[0];
  if (rects.length === 1 && first) {
    return (first.x1 - first.x0) * (first.y1 - first.y0);
  }
  const xs = [...new Set(rects.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b);
  let total = 0;
  for (let i = 0; i + 1 < xs.length; i += 1) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    if (x0 === undefined || x1 === undefined) continue;
    const dx = x1 - x0;
    if (dx <= 0) continue;
    const spans: [number, number][] = [];
    for (const r of rects) {
      if (r.x0 <= x0 && r.x1 >= x1) spans.push([r.y0, r.y1]);
    }
    if (spans.length === 0) continue;
    spans.sort((a, b) => a[0] - b[0]);
    const head = spans[0];
    if (!head) continue;
    let coveredY = 0;
    let curStart = head[0];
    let curEnd = head[1];
    for (let j = 1; j < spans.length; j += 1) {
      const span = spans[j];
      if (!span) continue;
      if (span[0] <= curEnd) {
        if (span[1] > curEnd) curEnd = span[1];
      } else {
        coveredY += curEnd - curStart;
        curStart = span[0];
        curEnd = span[1];
      }
    }
    coveredY += curEnd - curStart;
    total += dx * coveredY;
  }
  return total;
}

/**
 * Measures how visible windows on `screenId`'s active space overlap `trashRect`, returning a
 * clean spatial split (`wallpaper`, `monochrome`, directional `edge`, `corner`, or `blend`).
 */
export function measureTrashCoverage(
  state: Pick<ShellState, 'desktop' | 'view'>,
  screenId: string,
  trashRect: Rect,
): TrashCoverage {
  if (trashRect.width <= 0 || trashRect.height <= 0) return WALLPAPER;
  if (state.view !== 'desk' || state.desktop.bare) return WALLPAPER;

  const { desktop } = state;
  const activeSpace = spaceOn(desktop, screenId);
  if (!activeSpace) return WALLPAPER;
  if (activeSpace.kind === 'full') return MONOCHROME;

  const overlaps: NormRect[] = [];
  const tx0 = trashRect.x;
  const ty0 = trashRect.y;
  const tx1 = tx0 + trashRect.width;
  const ty1 = ty0 + trashRect.height;

  for (const id of desktop.order) {
    const win = desktop.windows[id];
    if (!win || !isShown(desktop, win)) continue;
    if (win.space !== activeSpace.id && win.space !== EVERYWHERE) continue;

    const ix0 = Math.max(tx0, win.rect.x);
    const iy0 = Math.max(ty0, win.rect.y);
    const ix1 = Math.min(tx1, win.rect.x + win.rect.width);
    const iy1 = Math.min(ty1, win.rect.y + win.rect.height);
    if (ix1 <= ix0 || iy1 <= iy0) continue;

    overlaps.push({
      x0: clamp01((ix0 - tx0) / trashRect.width),
      y0: clamp01((iy0 - ty0) / trashRect.height),
      x1: clamp01((ix1 - tx0) / trashRect.width),
      y1: clamp01((iy1 - ty0) / trashRect.height),
    });
  }

  if (overlaps.length === 0) return WALLPAPER;
  const covered = unionArea(overlaps);
  if (covered <= EMPTY_THRESHOLD) return WALLPAPER;
  if (covered >= FULL_THRESHOLD) return MONOCHROME;

  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const r of overlaps) {
    if (r.x0 < minX) minX = r.x0;
    if (r.y0 < minY) minY = r.y0;
    if (r.x1 > maxX) maxX = r.x1;
    if (r.y1 > maxY) maxY = r.y1;
  }

  const bboxArea = (maxX - minX) * (maxY - minY);
  if (bboxArea > 0 && covered / bboxArea >= SOLID_FILL_RATIO) {
    const touchLeft = minX <= EDGE_EPS;
    const touchRight = maxX >= 1 - EDGE_EPS;
    const touchTop = minY <= EDGE_EPS;
    const touchBottom = maxY >= 1 - EDGE_EPS;

    // Single-axis edge cut (window edge bisects Trash horizontally or vertically).
    if (touchTop && touchBottom && touchLeft && !touchRight) {
      return { kind: 'edge', side: 'left', split: quantizeSplit(maxX) };
    }
    if (touchTop && touchBottom && touchRight && !touchLeft) {
      return { kind: 'edge', side: 'right', split: quantizeSplit(minX) };
    }
    if (touchLeft && touchRight && touchTop && !touchBottom) {
      return { kind: 'edge', side: 'top', split: quantizeSplit(maxY) };
    }
    if (touchLeft && touchRight && touchBottom && !touchTop) {
      return { kind: 'edge', side: 'bottom', split: quantizeSplit(minY) };
    }

    // Two adjacent edges: a window corner sits inside the Trash tile.
    if (touchLeft && touchTop && !touchRight && !touchBottom) {
      return {
        kind: 'corner',
        corner: 'top-left',
        splitX: quantizeSplit(maxX),
        splitY: quantizeSplit(maxY),
      };
    }
    if (touchRight && touchTop && !touchLeft && !touchBottom) {
      return {
        kind: 'corner',
        corner: 'top-right',
        splitX: quantizeSplit(minX),
        splitY: quantizeSplit(maxY),
      };
    }
    if (touchLeft && touchBottom && !touchRight && !touchTop) {
      return {
        kind: 'corner',
        corner: 'bottom-left',
        splitX: quantizeSplit(maxX),
        splitY: quantizeSplit(minY),
      };
    }
    if (touchRight && touchBottom && !touchLeft && !touchTop) {
      return {
        kind: 'corner',
        corner: 'bottom-right',
        splitX: quantizeSplit(minX),
        splitY: quantizeSplit(minY),
      };
    }
  }

  return { kind: 'blend', exposure: quantizeExposure(1 - covered) };
}
