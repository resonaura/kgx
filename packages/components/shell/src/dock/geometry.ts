/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Sizes in points. The tray, its corners and the gap were measured for tiles of 48. */
export const DOCK = {
  tile: 48,
  gap: 4,
  paddingX: 10,
  height: 72,
  /** From the edge of the tray to the tiles, as much as above them; the dots are in it. */
  baseline: 12,
  radius: 24,
  separator: 13,
  /** How far, in tiles, the pointer reaches to each side. */
  reach: 3,
} as const;

/** The edge of the screen that a dock is at. */
export type DockSide = 'bottom' | 'left' | 'right';

export interface DockBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A dock is counted as a row: `along` it, and `across` from its inner edge to the edge of the
 * screen. These two turn that to where the dock is.
 */
export const turned = (
  side: DockSide,
  along: number,
  across: number,
): { readonly x: number; readonly y: number } =>
  side === 'bottom'
    ? { x: along, y: across }
    : { x: side === 'right' || across === 0 ? across : -across, y: along };

/** The box of something in a tray that is `depth` across. */
export function boxAt(
  side: DockSide,
  depth: number,
  along: number,
  across: number,
  long: number,
  deep: number,
): DockBox {
  if (side === 'bottom') return { left: along, top: across, width: long, height: deep };
  const left = side === 'right' ? across : depth - across - deep;
  return { left, top: along, width: deep, height: long };
}

/** The keys that go along the row, and the one that opens the menu into the screen. */
export const DOCK_KEYS: Readonly<
  Record<DockSide, { readonly before: string; readonly after: string; readonly menu: string }>
> = {
  bottom: { before: 'ArrowLeft', after: 'ArrowRight', menu: 'ArrowUp' },
  left: { before: 'ArrowUp', after: 'ArrowDown', menu: 'ArrowRight' },
  right: { before: 'ArrowUp', after: 'ArrowDown', menu: 'ArrowLeft' },
};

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
 * Places the slots around a pointer. Growing tiles push the others away smoothly across each slot's
 * full `width + gap` span so crossing a gap never introduces a sawtooth jump on unmagnified tiles.
 * Fixed separators stay `scale = 1` visually and occupy zero distance in the magnification curve
 * so sweeping across a separator never creates a dip in the wave.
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
  // Collapse fixed separators out of the distance field so neighboring tiles stay evenly magnified.
  let logicalPointer = pointer;
  let logicalTotal = 0;
  let scan = 0;
  let mapped = pointer < 0;
  for (const { width, fixed } of slots) {
    const span = width + gap;
    if (!mapped && pointer <= scan + span) {
      logicalPointer = fixed ? logicalTotal : logicalTotal + (pointer - scan);
      mapped = true;
    }
    scan += span;
    if (!fixed) logicalTotal += span;
  }
  if (!mapped) logicalPointer = logicalTotal + (pointer - Math.max(0, scan - gap));

  const places: DockPlace[] = [];
  let rest = 0; // where the slot begins at rest
  let logical = 0; // where the slot begins with separators collapsed
  let grown = 0; // where it begins now
  let extraLeft = 0; // smooth share of magnification growth to the left of the pointer
  for (const { width, fixed } of slots) {
    const span = width + gap;
    const near = fixed ? 0 : nearness(Math.abs(logicalPointer - (logical + width / 2)) / reach);
    const scale = 1 + (max - 1) * near * strength;
    const frac = Math.max(0, Math.min(1, (pointer - (rest - gap / 2)) / span));
    extraLeft += width * (scale - 1) * frac;
    places.push({ x: grown + (width * scale) / 2, scale });
    rest += span;
    if (!fixed) logical += span;
    grown += width * scale + gap;
  }
  const shift = extraLeft === 0 ? 0 : -extraLeft;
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
