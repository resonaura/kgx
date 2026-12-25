/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Where the cells of a Launchpad are, from the size of the screen. */
export interface LaunchpadGrid {
  readonly columns: number;
  readonly rows: number;
  readonly icon: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  /** The corner of the first cell. */
  readonly left: number;
  readonly top: number;
}

/** Room above the cells for the search, and below them for the dots of the pages. */
const HEAD = 96;
const FOOT = 56;

export function launchpadGrid(
  width: number,
  height: number,
  { columns = 7, rows = 5, bottom = 0 }: { columns?: number; rows?: number; bottom?: number } = {},
): LaunchpadGrid {
  const across = Math.max(1, Math.min(columns, Math.floor(width / 88)));
  const free = Math.max(1, height - HEAD - FOOT - bottom);
  const down = Math.max(1, Math.min(rows, Math.floor(free / 92)));
  const side = Math.max(16, width * 0.07);
  const cellWidth = (width - side * 2) / across;
  const cellHeight = free / down;
  const icon = Math.round(Math.max(40, Math.min(112, cellWidth * 0.66, cellHeight - 44)));
  return { columns: across, rows: down, icon, cellWidth, cellHeight, left: side, top: HEAD };
}

export const cellCorner = (
  grid: LaunchpadGrid,
  index: number,
): { readonly x: number; readonly y: number } => ({
  x: grid.left + (index % grid.columns) * grid.cellWidth,
  y: grid.top + Math.floor(index / grid.columns) * grid.cellHeight,
});

export interface CellHit {
  readonly index: number;
  /** On the icon itself, so that a drop joins the two; otherwise it goes between them. */
  readonly onto: boolean;
}

export function cellAt(grid: LaunchpadGrid, x: number, y: number): CellHit | null {
  const column = Math.floor((x - grid.left) / grid.cellWidth);
  const row = Math.floor((y - grid.top) / grid.cellHeight);
  if (column < 0 || column >= grid.columns || row < 0 || row >= grid.rows) return null;
  const index = row * grid.columns + column;
  const corner = cellCorner(grid, index);
  const dx = Math.abs(x - corner.x - grid.cellWidth / 2);
  const dy = Math.abs(y - corner.y - (grid.cellHeight - 24) / 2);
  return { index, onto: Math.max(dx, dy) < grid.icon * 0.36 };
}

/** The page a swipe ends on: past a third of the way, or thrown. `speed` is in points a second. */
export function pageAfter(
  page: number,
  pages: number,
  moved: number,
  width: number,
  speed: number,
): number {
  const way = -moved / Math.max(1, width);
  const thrown = Math.abs(speed) > 500 && Math.sign(-speed) === Math.sign(way);
  const by = Math.abs(way) > 1 / 3 || thrown ? Math.sign(way) : 0;
  return Math.max(0, Math.min(pages - 1, page + by));
}
