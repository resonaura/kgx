/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Edge, FillZone, Limits, Rect, Screen } from './types.js';

export const within = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(Math.max(low, high), value));

export const right = (rect: Rect): number => rect.x + rect.width;
export const bottom = (rect: Rect): number => rect.y + rect.height;

export const sameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

export const contains = (rect: Rect, x: number, y: number): boolean =>
  x >= rect.x && x < right(rect) && y >= rect.y && y < bottom(rect);

export function overlap(a: Rect, b: Rect): number {
  const width = Math.min(right(a), right(b)) - Math.max(a.x, b.x);
  const height = Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

export const inset = (rect: Rect, by: number): Rect => ({
  x: rect.x + by,
  y: rect.y + by,
  width: Math.max(1, rect.width - by * 2),
  height: Math.max(1, rect.height - by * 2),
});

/** The screen without the menu bar and the dock. */
export const areaOf = ({ frame, insets }: Screen): Rect => ({
  x: frame.x + insets.left,
  y: frame.y + insets.top,
  width: Math.max(1, frame.width - insets.left - insets.right),
  height: Math.max(1, frame.height - insets.top - insets.bottom),
});

/** Puts the sides on pixels, each by itself, so that neighbours still meet. */
export function onPixels(rect: Rect, scale: number): Rect {
  const snap = (value: number): number => Math.round(value * scale) / scale;
  const [x, y] = [snap(rect.x), snap(rect.y)];
  return { x, y, width: snap(right(rect)) - x, height: snap(bottom(rect)) - y };
}

export function limitSize(
  width: number,
  height: number,
  { minWidth, minHeight, maxWidth = Infinity, maxHeight = Infinity }: Limits,
): { readonly width: number; readonly height: number } {
  return {
    width: within(width, minWidth, maxWidth),
    height: within(height, minHeight, maxHeight),
  };
}

/**
 * Puts a window into a slot. One that stays smaller goes to the middle of it; one that stays
 * larger keeps to the sides that the slot shares with the area.
 */
export function fitSlot(slot: Rect, limits: Limits, area: Rect): Rect {
  const { width, height } = limitSize(slot.width, slot.height, limits);
  if (width === slot.width && height === slot.height) return slot;
  const place = (from: number, room: number, size: number, low: number, high: number): number =>
    size <= room ? from + (room - size) / 2 : within(from, low, high - size);
  return {
    x: place(slot.x, slot.width, width, area.x, right(area)),
    y: place(slot.y, slot.height, height, area.y, bottom(area)),
    width,
    height,
  };
}

/** Moves one or two sides; the opposite ones stay, also when the window is as small as it goes. */
export function resizeRect(
  rect: Rect,
  edge: Edge,
  dx: number,
  dy: number,
  limits: Limits,
  area?: Rect,
): Rect {
  let { x, y, width, height } = rect;
  const wide = (value: number): number => limitSize(value, height, limits).width;
  const high = (value: number): number => limitSize(width, value, limits).height;
  if (edge.includes('e')) width = wide(width + dx);
  if (edge.includes('s')) height = high(height + dy);
  if (edge.includes('w')) {
    width = wide(rect.width - dx);
    x = right(rect) - width;
  }
  if (edge.includes('n')) {
    // The title stays below the menu bar.
    const top = area ? Math.max(area.y, rect.y + dy) : rect.y + dy;
    height = high(bottom(rect) - top);
    y = bottom(rect) - height;
  }
  const ratio = limits.aspectRatio;
  if (ratio !== undefined && Number.isFinite(ratio) && ratio > 0) {
    const horizontalOnly = edge === 'e' || edge === 'w';
    const verticalOnly = edge === 'n' || edge === 's';
    if (
      horizontalOnly ||
      (!verticalOnly && Math.abs(width - rect.width) >= Math.abs(height - rect.height))
    ) {
      height = Math.round(width / ratio);
    } else {
      width = Math.round(height * ratio);
    }
    const clamped = limitSize(width, height, limits);
    width = clamped.width;
    height = clamped.height;
    if (Math.abs(width / Math.max(1, height) - ratio) > 0.02) {
      const fromH = limitSize(Math.round(height * ratio), height, limits);
      const fromW = limitSize(width, Math.round(width / ratio), limits);
      const chosen =
        Math.abs(fromH.width / Math.max(1, fromH.height) - ratio) <=
        Math.abs(fromW.width / Math.max(1, fromW.height) - ratio)
          ? fromH
          : fromW;
      width = chosen.width;
      height = chosen.height;
    }
    if (edge.includes('w')) x = right(rect) - width;
    if (edge.includes('n')) {
      y = bottom(rect) - height;
      if (area && y < area.y) y = area.y;
    }
  }
  return { x, y, width, height };
}

/** Moves a window so that enough of its title stays on the screen to take it by. */
export function moveRect(rect: Rect, dx: number, dy: number, area: Rect): Rect {
  const keep = 80;
  return {
    ...rect,
    x: within(rect.x + dx, area.x + keep - rect.width, right(area) - keep),
    y: within(rect.y + dy, area.y, bottom(area) - 30),
  };
}

const parts = (from: number, size: number, gap: number, part: 0 | 1): readonly [number, number] => {
  const half = Math.max(1, Math.floor((size - gap) / 2));
  return part === 0 ? [from, half] : [from + half + gap, size - half - gap];
};

/** What a zone is of the area, with `gap` points around and between the windows. */
export function zoneRect(zone: FillZone, area: Rect, gap = 0): Rect {
  const all = gap > 0 ? inset(area, gap) : area;
  if (zone === 'fill') return all;
  const [x, width] =
    zone.endsWith('left') || zone.endsWith('right')
      ? parts(all.x, all.width, gap, zone.endsWith('right') ? 1 : 0)
      : [all.x, all.width];
  const [y, height] =
    zone.startsWith('top') || zone.startsWith('bottom')
      ? parts(all.y, all.height, gap, zone.startsWith('bottom') ? 1 : 0)
      : [all.y, all.height];
  return { x, y, width, height };
}

/**
 * The zone for a window let go of at a point. With `anywhere`, for which the person holds a key,
 * the screen is divided between the zones; without it only its sides count.
 */
export function zoneAt(
  x: number,
  y: number,
  { frame, insets }: Screen,
  anywhere = false,
): FillZone | null {
  if (!contains(inset(frame, -8), x, y)) return null;
  const reach = anywhere ? frame.width / 3 : 6;
  const corner = frame.height / (anywhere ? 3 : 5);
  const atLeft = x <= frame.x + reach;
  const atRight = x >= right(frame) - 1 - reach;
  const top = frame.y + insets.top;
  if (atLeft || atRight) {
    const side = atLeft ? 'left' : 'right';
    if (y < top + corner) return `top-${side}`;
    if (y > bottom(frame) - corner) return `bottom-${side}`;
    return side;
  }
  if (anywhere) {
    if (y < top + corner) return 'top';
    if (y > bottom(frame) - corner) return 'bottom';
  }
  // The bar itself is the target for the full size, as far as the pointer can go.
  return y <= (anywhere ? bottom(frame) : frame.y + 6) ? 'fill' : null;
}

/** A window taken by its title out of its arrangement: its own size, under the pointer. */
export function detach(
  from: Rect,
  to: { readonly width: number; readonly height: number },
  pointerX: number,
): Rect {
  const part = within((pointerX - from.x) / Math.max(1, from.width), 0, 1);
  return {
    x: Math.round(pointerX - to.width * part),
    y: from.y,
    width: to.width,
    height: to.height,
  };
}

const REACH = 8;

/** The shift that brings one of the sides to one of the lines, if that is near. */
function pull(sides: readonly number[], lines: readonly number[]): number {
  let best = REACH + 1;
  for (const side of sides) {
    for (const line of lines) if (Math.abs(line - side) < Math.abs(best)) best = line - side;
  }
  return Math.abs(best) <= REACH ? best : 0;
}

const near = (a: number, aEnd: number, b: number, bEnd: number): boolean =>
  a <= bEnd + REACH && b <= aEnd + REACH;

/** The sides of the area, and those of windows that are beside this one. */
function lines(rect: Rect, others: readonly Rect[], area: Rect) {
  const beside = others.filter((other) => near(rect.y, bottom(rect), other.y, bottom(other)));
  const above = others.filter((other) => near(rect.x, right(rect), other.x, right(other)));
  return {
    x: [area.x, right(area), ...beside.flatMap((other) => [other.x, right(other)])],
    y: [area.y, bottom(area), ...above.flatMap((other) => [other.y, bottom(other)])],
  };
}

/** Lets a moved window stop at the sides of the screen and of others. */
export function stick(rect: Rect, others: readonly Rect[], area: Rect): Rect {
  const at = lines(rect, others, area);
  return {
    ...rect,
    x: rect.x + pull([rect.x, right(rect)], at.x),
    y: rect.y + pull([rect.y, bottom(rect)], at.y),
  };
}

/** The same for the sides in the hand of a window that is resized. */
export function stickEdge(rect: Rect, edge: Edge, others: readonly Rect[], area: Rect) {
  const at = lines(rect, others, area);
  return {
    dx: edge.includes('w')
      ? pull([rect.x], at.x)
      : edge.includes('e')
        ? pull([right(rect)], at.x)
        : 0,
    dy: edge.includes('n')
      ? pull([rect.y], at.y)
      : edge.includes('s')
        ? pull([bottom(rect)], at.y)
        : 0,
  };
}

/** Brings a window to another area, at the same part of it, and no larger than it. */
export function carryRect(rect: Rect, from: Rect, to: Rect, limits: Limits): Rect {
  const { width, height } = limitSize(
    Math.min(rect.width, to.width),
    Math.min(rect.height, to.height),
    limits,
  );
  const part = (at: number, start: number, room: number): number =>
    room > 0 ? within((at - start) / room, 0, 1) : 0;
  return {
    x: Math.round(
      to.x + part(rect.x, from.x, from.width - rect.width) * Math.max(0, to.width - width),
    ),
    y: Math.round(
      to.y + part(rect.y, from.y, from.height - rect.height) * Math.max(0, to.height - height),
    ),
    width,
    height,
  };
}
