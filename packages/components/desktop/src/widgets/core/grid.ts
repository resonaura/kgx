/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rect, Screen } from '@kgx/spaces';
import { WIDGET_FAMILY_METRICS, WIDGET_GRID_GAP, type WidgetFamily } from '../sdk/types.js';

export const WIDGET_OUTER_MARGIN = 18;
export const WIDGET_CELL_SIZE = WIDGET_FAMILY_METRICS.small.width; // 170px
export const WIDGET_GRID_STEP = WIDGET_CELL_SIZE + WIDGET_GRID_GAP; // 186px

export interface DesktopGridSpec {
  readonly screenId: string;
  readonly originX: number;
  readonly originY: number;
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly gap: number;
  readonly step: number;
}

export interface GridPlacement {
  readonly instanceId: string;
  readonly family: WidgetFamily;
  readonly col: number;
  readonly row: number;
}

export interface SnapDropResult {
  readonly col: number;
  readonly row: number;
  readonly rect: Rect;
  readonly snappedToEdge: boolean;
  readonly snappedToNeighbor: boolean;
  /** Displaced placements if collision resolution shifted an existing widget. */
  readonly relocated: readonly GridPlacement[];
}

/** Computes the magnetic widget grid for a screen, respecting menu bar & dock insets. */
export function gridSpecForScreen(screen: Screen): DesktopGridSpec {
  const { frame, insets } = screen;
  const usableW = Math.max(
    WIDGET_CELL_SIZE,
    frame.width - insets.left - insets.right - WIDGET_OUTER_MARGIN * 2,
  );
  const usableH = Math.max(
    WIDGET_CELL_SIZE,
    frame.height - insets.top - insets.bottom - WIDGET_OUTER_MARGIN * 2,
  );
  const cols = Math.max(1, Math.floor((usableW + WIDGET_GRID_GAP) / WIDGET_GRID_STEP));
  const rows = Math.max(1, Math.floor((usableH + WIDGET_GRID_GAP) / WIDGET_GRID_STEP));
  return {
    screenId: screen.id,
    originX: insets.left + WIDGET_OUTER_MARGIN,
    originY: insets.top + WIDGET_OUTER_MARGIN,
    cols,
    rows,
    cellSize: WIDGET_CELL_SIZE,
    gap: WIDGET_GRID_GAP,
    step: WIDGET_GRID_STEP,
  };
}

/** Returns grid span `{ cols, rows }` clamped to the screen's grid capacity. */
export function spanOfFamily(
  family: WidgetFamily,
  spec?: DesktopGridSpec,
): { readonly cols: number; readonly rows: number } {
  const m = WIDGET_FAMILY_METRICS[family];
  return {
    cols: spec ? Math.min(m.cols, spec.cols) : m.cols,
    rows: spec ? Math.min(m.rows, spec.rows) : m.rows,
  };
}

/** Computes screen-local pixel rect for a widget placed at `(col, row)`. */
export function widgetRectOnGrid(
  spec: DesktopGridSpec,
  col: number,
  row: number,
  family: WidgetFamily,
): Rect {
  const span = spanOfFamily(family, spec);
  return {
    x: spec.originX + col * spec.step,
    y: spec.originY + row * spec.step,
    width: span.cols * spec.cellSize + (span.cols - 1) * spec.gap,
    height: span.rows * spec.cellSize + (span.rows - 1) * spec.gap,
  };
}

/** Returns true when two grid placements occupy any shared cell. */
export function placementsOverlap(
  a: Pick<GridPlacement, 'col' | 'row' | 'family'>,
  b: Pick<GridPlacement, 'col' | 'row' | 'family'>,
  spec?: DesktopGridSpec,
): boolean {
  const sa = spanOfFamily(a.family, spec);
  const sb = spanOfFamily(b.family, spec);
  return (
    a.col < b.col + sb.cols &&
    a.col + sa.cols > b.col &&
    a.row < b.row + sb.rows &&
    a.row + sa.rows > b.row
  );
}

export function fitsInGrid(
  spec: DesktopGridSpec,
  col: number,
  row: number,
  family: WidgetFamily,
): boolean {
  const span = spanOfFamily(family, spec);
  return col >= 0 && row >= 0 && col + span.cols <= spec.cols && row + span.rows <= spec.rows;
}

export function clampGridSlot(
  spec: DesktopGridSpec,
  col: number,
  row: number,
  family: WidgetFamily,
): { readonly col: number; readonly row: number } {
  const span = spanOfFamily(family, spec);
  return {
    col: Math.max(0, Math.min(spec.cols - span.cols, Math.round(col))),
    row: Math.max(0, Math.min(spec.rows - span.rows, Math.round(row))),
  };
}

/**
 * Finds the nearest non-overlapping slot on `spec` to `(preferredCol, preferredRow)`.
 * Falls back to column-major scan if the preferred area is busy; returns `null` only if full.
 */
export function findNearestFreeSlot(
  spec: DesktopGridSpec,
  placed: readonly GridPlacement[],
  family: WidgetFamily,
  preferredCol = 0,
  preferredRow = 0,
  excludeId?: string,
): { readonly col: number; readonly row: number } | null {
  const others = excludeId ? placed.filter((p) => p.instanceId !== excludeId) : placed;
  const span = spanOfFamily(family, spec);
  const maxCol = Math.max(0, spec.cols - span.cols);
  const maxRow = Math.max(0, spec.rows - span.rows);
  const target = clampGridSlot(spec, preferredCol, preferredRow, family);

  let best: { readonly col: number; readonly row: number; readonly dist: number } | null = null;
  for (let col = 0; col <= maxCol; col += 1) {
    for (let row = 0; row <= maxRow; row += 1) {
      const candidate = { col, row, family };
      if (others.some((o) => placementsOverlap(candidate, o, spec))) continue;
      const dx = col - target.col;
      const dy = row - target.row;
      const dist = dx * dx + dy * dy + (col * 0.001 + row * 0.0001);
      if (!best || dist < best.dist) best = { col, row, dist };
    }
  }
  return best ? { col: best.col, row: best.row } : null;
}

/**
 * Computes the magnetic snapped drop slot & preview outline rectangle for a dragged widget.
 * If the hovered target slot collides with existing widgets, attempts to smoothly push displaced
 * widgets to their nearest free slots; if not possible, snaps the dragged widget to its nearest
 * free slot instead so widgets never overlap.
 */
export function resolveMagneticDrop(params: {
  readonly spec: DesktopGridSpec;
  readonly placed: readonly GridPlacement[];
  readonly family: WidgetFamily;
  readonly x: number;
  readonly y: number;
  readonly excludeId?: string;
}): SnapDropResult {
  const { spec, placed, family, x, y, excludeId } = params;
  const rawCol = (x - spec.originX) / spec.step;
  const rawRow = (y - spec.originY) / spec.step;
  const desired = clampGridSlot(spec, rawCol, rawRow, family);
  const others = excludeId ? placed.filter((p) => p.instanceId !== excludeId) : placed;

  const candidate: GridPlacement = {
    instanceId: excludeId ?? '__dragging__',
    family,
    col: desired.col,
    row: desired.row,
  };

  const colliding = others.filter((o) => placementsOverlap(candidate, o, spec));
  let finalCol = desired.col;
  let finalRow = desired.row;
  const relocated: GridPlacement[] = [];

  if (colliding.length > 0) {
    // Try pushing colliding widgets smoothly to adjacent free cells.
    const working: GridPlacement[] = [
      candidate,
      ...others.filter((o) => !colliding.some((c) => c.instanceId === o.instanceId)),
    ];
    let allMoved = true;
    for (const victim of colliding) {
      const movedSlot = findNearestFreeSlot(spec, working, victim.family, victim.col, victim.row);
      if (!movedSlot) {
        allMoved = false;
        break;
      }
      const nextVictim: GridPlacement = { ...victim, col: movedSlot.col, row: movedSlot.row };
      working.push(nextVictim);
      relocated.push(nextVictim);
    }
    if (!allMoved) {
      relocated.length = 0;
      const fallback = findNearestFreeSlot(spec, others, family, desired.col, desired.row);
      if (fallback) {
        finalCol = fallback.col;
        finalRow = fallback.row;
      }
    }
  }

  const span = spanOfFamily(family, spec);
  const snappedToEdge =
    finalCol === 0 ||
    finalRow === 0 ||
    finalCol + span.cols === spec.cols ||
    finalRow + span.rows === spec.rows;

  const finalCheck = { col: finalCol, row: finalRow, family };
  const snappedToNeighbor = others.some((o) => {
    const os = spanOfFamily(o.family, spec);
    const touchH =
      (finalCheck.col + span.cols === o.col || o.col + os.cols === finalCheck.col) &&
      finalCheck.row < o.row + os.rows &&
      finalCheck.row + span.rows > o.row;
    const touchV =
      (finalCheck.row + span.rows === o.row || o.row + os.rows === finalCheck.row) &&
      finalCheck.col < o.col + os.cols &&
      finalCheck.col + span.cols > o.col;
    return touchH || touchV;
  });

  return {
    col: finalCol,
    row: finalRow,
    rect: widgetRectOnGrid(spec, finalCol, finalRow, family),
    snappedToEdge,
    snappedToNeighbor,
    relocated,
  };
}

/** Packs Notification Center widgets into rows: pairs consecutive `small` widgets side-by-side. */
export type NotificationCenterRow<T extends { readonly family: WidgetFamily }> =
  | { readonly kind: 'pair'; readonly items: readonly [T] | readonly [T, T] }
  | { readonly kind: 'full'; readonly item: T };

export function packNotificationCenterRows<T extends { readonly family: WidgetFamily }>(
  items: readonly T[],
): readonly NotificationCenterRow<T>[] {
  const rows: NotificationCenterRow<T>[] = [];
  let pendingSmall: T | null = null;

  for (const item of items) {
    if (item.family === 'small') {
      if (pendingSmall) {
        rows.push({ kind: 'pair', items: [pendingSmall, item] });
        pendingSmall = null;
      } else {
        pendingSmall = item;
      }
    } else {
      if (pendingSmall) {
        rows.push({ kind: 'pair', items: [pendingSmall] });
        pendingSmall = null;
      }
      rows.push({ kind: 'full', item });
    }
  }
  if (pendingSmall) rows.push({ kind: 'pair', items: [pendingSmall] });
  return rows;
}
