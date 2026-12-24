/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Sizes in points. The tray, its corners and the gap were measured on macOS 27 for tiles of 48. */
export const DOCK = {
  tile: 48,
  gap: 4,
  paddingX: 10,
  height: 72,
  /** From the edge of the tray to the tiles; the dots of running programs are in it. */
  baseline: 14,
  radius: 24,
  separator: 13,
  /** How far, in tiles, the pointer reaches to each side. */
  reach: 3,
} as const;

export interface DockSlot {
  readonly id: string;
  readonly width: number;
  /** A separator keeps its size under the pointer. */
  readonly fixed?: boolean;
}

export interface DockPlace {
  /** The middle of the slot. */
  readonly x: number;
  readonly scale: number;
}

export interface DockPlaces {
  readonly places: readonly DockPlace[];
  readonly left: number;
  readonly right: number;
}

/** 1 under the pointer, 0 at the end of its reach, level at both ends. */
const nearness = (distance: number): number =>
  distance >= 1 ? 0 : (1 + Math.cos(Math.PI * distance)) / 2;

export const rowWidth = (slots: readonly DockSlot[], gap: number): number =>
  slots.reduce((sum, { width }) => sum + width, 0) + Math.max(0, slots.length - 1) * gap;

/**
 * Places the slots around a pointer. Growing tiles push the others away, and what is under the
 * pointer stays under it, so that a tile does not run from the hand that reaches for it.
 *
 * `pointer` and the places count from the left end of the row at rest. `strength` goes from 0 (at
 * rest) to 1.
 */
export function placeSlots(
  slots: readonly DockSlot[],
  pointer: number,
  strength: number,
  { gap, max, reach }: { readonly gap: number; readonly max: number; readonly reach: number },
): DockPlaces {
  const full = rowWidth(slots, gap);
  const at = Math.max(0, Math.min(full, pointer));
  const places: DockPlace[] = [];
  let rest = 0; // where the slot begins at rest
  let grown = 0; // where it begins now
  let held = 0; // where the point under the pointer is now
  for (const { width, fixed } of slots) {
    const near = fixed ? 0 : nearness(Math.abs(pointer - (rest + width / 2)) / reach);
    const scale = 1 + (max - 1) * near * strength;
    if (at >= rest)
      held = grown + Math.min(at - rest, width) * scale + Math.max(0, at - rest - width);
    places.push({ x: grown + (width * scale) / 2, scale });
    rest += width + gap;
    grown += width * scale + gap;
  }
  const shift = at - held;
  return {
    places: places.map(({ x, scale }) => ({ x: x + shift, scale })),
    left: shift,
    right: shift + Math.max(0, grown - gap),
  };
}

/** Where a tile dropped at `x` goes: the index it has in a row without it. */
export function dropIndex(slots: readonly DockSlot[], id: string, x: number, gap: number): number {
  let index = 0;
  let start = 0;
  for (const slot of slots) {
    if (slot.id === id) continue;
    if (x < start + slot.width / 2) return index;
    start += slot.width + gap;
    index += 1;
  }
  return index;
}

/** The order with `id` at `index` among the others. */
export function movedTo(ids: readonly string[], id: string, index: number): readonly string[] {
  const others = ids.filter((other) => other !== id);
  return [...others.slice(0, index), id, ...others.slice(index)];
}
