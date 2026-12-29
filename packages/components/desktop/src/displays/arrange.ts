/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rect } from '@kgx/spaces';

export interface DisplayMode {
  /** In pixels, before the picture is turned. */
  readonly width: number;
  readonly height: number;
  /** In thousandths of a hertz. */
  readonly refresh: number;
}

/** How far the picture is turned, in degrees. */
export type DisplayTurn = 0 | 90 | 180 | 270;

export interface DisplayChange {
  readonly scale?: number;
  readonly turn?: DisplayTurn;
  readonly mode?: DisplayMode;
}

export interface Display {
  readonly id: string;
  readonly name?: string;
  /** Where it is beside the others, in points. The main one is at zero. */
  readonly frame: Rect;
  /** Pixels in a point. */
  readonly scale: number;
  readonly turn?: DisplayTurn;
  readonly mode?: DisplayMode;
  /** What it can be changed to, where the host can do that. */
  readonly modes?: readonly DisplayMode[];
  readonly scales?: readonly number[];
}

export interface DisplaysState {
  /** The main one is the first. */
  readonly displays: readonly Display[];
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** How much of an edge two displays share at least, so that the pointer finds the way. */
export const SHARED = 80;
/** An edge that is this near to that of a neighbour goes in line with it. */
export const SNAP = 36;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), Math.max(low, high));
const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** How long the edge is that two displays have in common. */
export function shared(a: Rect, b: Rect): number {
  const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (a.x + a.width === b.x || b.x + b.width === a.x) return Math.max(0, down);
  return a.y + a.height === b.y || b.y + b.height === a.y ? Math.max(0, across) : 0;
}

/** A place along an edge: with enough of it in common, and in line with an end that is near. */
function along(wanted: number, size: number, start: number, length: number): number {
  const least = Math.min(SHARED, size, length);
  const free = clamp(wanted, start - size + least, start + length - least);
  const lines = [start, start + length - size, start + (length - size) / 2];
  const near = lines
    .filter((line) => Math.abs(line - free) <= SNAP)
    .toSorted((a, b) => Math.abs(a - free) - Math.abs(b - free));
  return Math.round(near[0] ?? free);
}

/** The nearest place to the wanted one that touches another display and lies on none. */
function settle(frame: Rect, others: readonly Rect[]): Rect {
  const { width, height } = frame;
  const places = others.flatMap((other): readonly Point[] => {
    const y = along(frame.y, height, other.y, other.height);
    const x = along(frame.x, width, other.x, other.width);
    return [
      { x: other.x - width, y },
      { x: other.x + other.width, y },
      { x, y: other.y - height },
      { x, y: other.y + other.height },
    ];
  });
  const distance = ({ x, y }: Point): number => Math.hypot(x - frame.x, y - frame.y);
  const [best] = places
    .map((place): Rect => ({ ...place, width, height }))
    .filter((place) => !others.some((other) => overlap(place, other)))
    .toSorted((a, b) => distance(a) - distance(b));
  return best ?? frame;
}

const fromMain = (displays: readonly Display[]): readonly Display[] => {
  const [main] = displays;
  if (!main || (main.frame.x === 0 && main.frame.y === 0)) return displays;
  const { x, y } = main.frame;
  return displays.map((display) => ({
    ...display,
    frame: { ...display.frame, x: display.frame.x - x, y: display.frame.y - y },
  }));
};

/** Moves one display. All of them stay together, without gaps and without lying on each other. */
export function moveDisplay(
  displays: readonly Display[],
  id: string,
  to: Point,
): readonly Display[] {
  const moved = displays.find((display) => display.id === id);
  if (!moved || displays.length < 2) return displays;
  const rest = displays.filter((display) => display !== moved);
  // Those that the moved one held together come together again, each at the nearest place.
  const placed = new Map<string, Rect>();
  for (const { id: other, frame } of rest) {
    const others = [...placed.values()];
    const joined =
      others.length === 0 ||
      (others.some((one) => shared(one, frame) > 0) && !others.some((one) => overlap(one, frame)));
    placed.set(other, joined ? frame : settle(frame, others));
  }
  placed.set(id, settle({ ...moved.frame, ...to }, [...placed.values()]));
  return fromMain(
    displays.map((display) => ({ ...display, frame: placed.get(display.id) ?? display.frame })),
  );
}

/** Makes a display the main one, which is the first and at zero. */
export function makeMain(displays: readonly Display[], id: string): readonly Display[] {
  const main = displays.find((display) => display.id === id);
  if (!main || displays[0] === main) return displays;
  return fromMain([main, ...displays.filter((display) => display !== main)]);
}

/** The frame around all of them. */
export function around(displays: readonly { readonly frame: Rect }[]): Rect {
  const left = Math.min(...displays.map(({ frame }) => frame.x));
  const top = Math.min(...displays.map(({ frame }) => frame.y));
  return {
    x: left,
    y: top,
    width: Math.max(...displays.map(({ frame }) => frame.x + frame.width)) - left,
    height: Math.max(...displays.map(({ frame }) => frame.y + frame.height)) - top,
  };
}
