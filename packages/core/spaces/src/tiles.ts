/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { bottom, contains, fitSlot, right, within } from './geometry.js';
import type { Edge, Limits, Rect, Tile } from './types.js';

type Split = Exclude<Tile, { readonly window: number }>;

export const isSplit = (tile: Tile): tile is Split => 'axis' in tile;

export const tileWindows = (tile: Tile | undefined): readonly number[] =>
  tile === undefined
    ? []
    : isSplit(tile)
      ? [...tileWindows(tile.first), ...tileWindows(tile.second)]
      : [tile.window];

export const splitTile = (axis: 'x' | 'y', first: Tile, second: Tile, ratio = 0.5): Tile => ({
  axis,
  ratio,
  first,
  second,
});

const NEEDS: Limits = { minWidth: 120, minHeight: 80 };

type LimitsOf = (id: number) => Limits | undefined;

/** The least room a tile takes along an axis. */
function needs(tile: Tile, axis: 'x' | 'y', gap: number, limits: LimitsOf): number {
  if (!isSplit(tile)) {
    const { minWidth, minHeight } = limits(tile.window) ?? NEEDS;
    return axis === 'x' ? minWidth : minHeight;
  }
  const first = needs(tile.first, axis, gap, limits);
  const second = needs(tile.second, axis, gap, limits);
  return tile.axis === axis ? first + gap + second : Math.max(first, second);
}

interface Cut {
  readonly first: Rect;
  readonly second: Rect;
}

function cut(tile: Split, area: Rect, gap: number, limits: LimitsOf): Cut {
  const { axis, ratio } = tile;
  const total = Math.max(2, (axis === 'x' ? area.width : area.height) - gap);
  const [a, b] = [needs(tile.first, axis, gap, limits), needs(tile.second, axis, gap, limits)];
  // Where both cannot have what they need, each gives up the same part of it.
  const size = Math.round(
    a + b > total ? (total * a) / (a + b) : within(total * ratio, a, total - b),
  );
  return axis === 'x'
    ? {
        first: { ...area, width: size },
        second: { ...area, x: area.x + size + gap, width: total - size },
      }
    : {
        first: { ...area, height: size },
        second: { ...area, y: area.y + size + gap, height: total - size },
      };
}

/** The slots of all windows, before the limits of each are applied. */
export function tileSlots(
  tile: Tile | undefined,
  area: Rect,
  gap: number,
  limits: LimitsOf,
): ReadonlyMap<number, Rect> {
  const slots = new Map<number, Rect>();
  const walk = (at: Tile, room: Rect): void => {
    if (!isSplit(at)) {
      slots.set(at.window, room);
      return;
    }
    const { first, second } = cut(at, room, gap, limits);
    walk(at.first, first);
    walk(at.second, second);
  };
  if (tile) walk(tile, area);
  return slots;
}

export function tileRects(
  tile: Tile | undefined,
  area: Rect,
  gap: number,
  limits: LimitsOf,
): ReadonlyMap<number, Rect> {
  const slots = tileSlots(tile, area, gap, limits);
  return new Map([...slots].map(([id, slot]) => [id, fitSlot(slot, limits(id) ?? NEEDS, area)]));
}

/** Puts a window beside another one, on the side of it that `edge` names. */
export function insertBeside(
  tile: Tile | undefined,
  id: number,
  beside: number | null,
  edge: 'n' | 's' | 'e' | 'w',
): Tile {
  const leaf: Tile = { window: id };
  if (tile === undefined) return leaf;
  const axis = edge === 'e' || edge === 'w' ? 'x' : 'y';
  const join = (other: Tile): Tile =>
    edge === 'w' || edge === 'n' ? splitTile(axis, leaf, other) : splitTile(axis, other, leaf);
  const known = beside !== null && tileWindows(tile).includes(beside);
  if (!known) return join(tile);
  const walk = (at: Tile): Tile => {
    if (!isSplit(at)) return at.window === beside ? join(at) : at;
    return { ...at, first: walk(at.first), second: walk(at.second) };
  };
  return walk(tile);
}

/** Adds a window by halving the slot of another one along its longer side. */
export function addTile(
  tile: Tile | undefined,
  id: number,
  beside: number | null,
  slots: ReadonlyMap<number, Rect>,
): Tile {
  const last = tileWindows(tile).at(-1) ?? null;
  const target = beside !== null && slots.has(beside) ? beside : last;
  const slot = target === null ? undefined : slots.get(target);
  return insertBeside(tile, id, target, slot && slot.height > slot.width ? 's' : 'e');
}

export function removeTile(tile: Tile | undefined, id: number): Tile | undefined {
  if (tile === undefined) return undefined;
  if (!isSplit(tile)) return tile.window === id ? undefined : tile;
  const first = removeTile(tile.first, id);
  const second = removeTile(tile.second, id);
  if (first === tile.first && second === tile.second) return tile;
  if (first && second) return { ...tile, first, second };
  return first ?? second;
}

export function swapTiles(tile: Tile, a: number, b: number): Tile {
  if (isSplit(tile)) {
    return { ...tile, first: swapTiles(tile.first, a, b), second: swapTiles(tile.second, a, b) };
  }
  if (tile.window === a) return { window: b };
  return tile.window === b ? { window: a } : tile;
}

/**
 * Moves a side of a window: the nearest split that has that side on it gets another ratio, and
 * all windows along it move together. A side at the edge of the area stays.
 */
export function resizeTile(
  tile: Tile,
  id: number,
  edge: Edge,
  dx: number,
  dy: number,
  area: Rect,
  gap: number,
  limits: LimitsOf,
): Tile {
  const pull = (from: Tile, axis: 'x' | 'y', low: boolean, by: number): Tile => {
    const walk = (at: Tile, room: Rect): { readonly tile: Tile; readonly done: boolean } => {
      if (!isSplit(at)) return { tile: at, done: false };
      const inFirst = tileWindows(at.first).includes(id);
      if (!inFirst && !tileWindows(at.second).includes(id)) return { tile: at, done: false };
      const { first, second } = cut(at, room, gap, limits);
      const inner = inFirst ? walk(at.first, first) : walk(at.second, second);
      if (inner.done) {
        return { tile: { ...at, [inFirst ? 'first' : 'second']: inner.tile }, done: true };
      }
      if (at.axis !== axis || inFirst === low) return { tile: at, done: false };
      const total = Math.max(2, (axis === 'x' ? room.width : room.height) - gap);
      const size = (axis === 'x' ? first.width : first.height) + by;
      const least = needs(at.first, axis, gap, limits);
      const most = total - needs(at.second, axis, gap, limits);
      return { tile: { ...at, ratio: within(size, least, most) / total }, done: true };
    };
    return walk(from, area).tile;
  };
  let next = tile;
  if (edge.includes('w') || edge.includes('e')) next = pull(next, 'x', edge.includes('w'), dx);
  if (edge.startsWith('n') || edge.startsWith('s'))
    next = pull(next, 'y', edge.startsWith('n'), dy);
  return next;
}

/** The nearest window on one side of another. */
export function besideOf(
  rects: ReadonlyMap<number, Rect>,
  id: number,
  edge: 'n' | 's' | 'e' | 'w',
): number | null {
  const from = rects.get(id);
  if (!from) return null;
  let best: number | null = null;
  let least = Infinity;
  const lying = edge === 'e' || edge === 'w';
  for (const [other, rect] of rects) {
    if (other === id) continue;
    const ahead =
      edge === 'e'
        ? rect.x - right(from)
        : edge === 'w'
          ? from.x - right(rect)
          : edge === 's'
            ? rect.y - bottom(from)
            : from.y - bottom(rect);
    if (ahead < -1) continue;
    const aside = lying
      ? Math.abs(rect.y + rect.height / 2 - from.y - from.height / 2)
      : Math.abs(rect.x + rect.width / 2 - from.x - from.width / 2);
    const far = ahead * 2 + aside;
    if (far < least) [best, least] = [other, far];
  }
  return best;
}

export type TileTarget =
  | { readonly window: number; readonly edge: 'n' | 's' | 'e' | 'w' }
  | { readonly window: number; readonly edge: null };

/** Where a dragged window goes: the middle of another swaps the two, a side goes beside it. */
export function tileTarget(
  slots: ReadonlyMap<number, Rect>,
  id: number,
  x: number,
  y: number,
): TileTarget | null {
  for (const [window, slot] of slots) {
    if (window === id || !contains(slot, x, y)) continue;
    const [px, py] = [(x - slot.x) / slot.width, (y - slot.y) / slot.height];
    const sides = [
      ['w', px],
      ['e', 1 - px],
      ['n', py],
      ['s', 1 - py],
    ] as const;
    const [edge, far] = sides.reduce((a, b) => (b[1] < a[1] ? b : a));
    return { window, edge: far < 0.28 ? edge : null };
  }
  return null;
}
