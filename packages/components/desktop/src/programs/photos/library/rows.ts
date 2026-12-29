/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PhotoGroup } from './times.js';
import type { LibraryPhoto } from './types.js';

export interface Placed {
  readonly photo: LibraryPhoto;
  readonly width: number;
}
export type GridRow =
  | { readonly kind: 'head'; readonly group: PhotoGroup; readonly height: number }
  | { readonly kind: 'photos'; readonly of: readonly Placed[]; readonly height: number };

export const GAP = 3;
const HEAD = 46;

const ratioOf = ({ width, height }: LibraryPhoto): number =>
  width && height ? Math.max(0.45, Math.min(2.6, width / height)) : 1;

function squares(photos: readonly LibraryPhoto[], room: number, tile: number): readonly GridRow[] {
  const across = Math.max(1, Math.round((room + GAP) / (tile + GAP)));
  const side = (room + GAP) / across - GAP;
  const rows: GridRow[] = [];
  for (let at = 0; at < photos.length; at += across) {
    const of = photos.slice(at, at + across).map((photo) => ({ photo, width: side }));
    rows.push({ kind: 'photos', of, height: side + GAP });
  }
  return rows;
}

/** Rows as wide as the room, each as high as its photos need to fill it. */
function shapes(photos: readonly LibraryPhoto[], room: number, tile: number): readonly GridRow[] {
  const rows: GridRow[] = [];
  let row: LibraryPhoto[] = [];
  let sum = 0;
  const end = (height: number): void => {
    rows.push({
      kind: 'photos',
      of: row.map((photo) => ({ photo, width: ratioOf(photo) * height })),
      height: height + GAP,
    });
    row = [];
    sum = 0;
  };
  for (const photo of photos) {
    row.push(photo);
    sum += ratioOf(photo);
    const free = room - GAP * (row.length - 1);
    if (sum * tile >= free) end(free / sum);
  }
  // The last ones do not grow to fill what is left.
  if (row.length > 0) end(tile);
  return rows;
}

export function rowsOf(
  groups: readonly PhotoGroup[],
  room: number,
  tile: number,
  { square, heads }: { readonly square: boolean; readonly heads: boolean },
): readonly GridRow[] {
  return groups.flatMap((group) => [
    ...(heads ? [{ kind: 'head' as const, group, height: HEAD }] : []),
    ...(square ? squares : shapes)(group.photos, room, tile),
  ]);
}

/** Of the photos in rows, the one above or below another. */
export function beside(rows: readonly GridRow[], id: string, way: 'up' | 'down'): string | null {
  const lines = rows.flatMap((row) => (row.kind === 'photos' ? [row.of] : []));
  const at = lines.findIndex((of) => of.some(({ photo }) => photo.id === id));
  const line = lines[at + (way === 'up' ? -1 : 1)];
  if (at < 0 || !line) return null;
  const middle = (of: readonly Placed[], place: number): number =>
    of.slice(0, place).reduce((sum, { width }) => sum + width + GAP, 0) +
    (of[place]?.width ?? 0) / 2;
  const own = lines[at] ?? [];
  const from = middle(
    own,
    own.findIndex(({ photo }) => photo.id === id),
  );
  const [near] = line
    .map((placed, place) => ({ placed, off: Math.abs(middle(line, place) - from) }))
    .toSorted((a, b) => a.off - b.off);
  return near?.placed.photo.id ?? null;
}
