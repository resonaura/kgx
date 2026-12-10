/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

export type SheetSnapPoint = number | string;

export const SETTLE_SPRING = [380, 39] as const;
export const THROWN_SPRING = [380, 31] as const;
export const CLOSE_SHARE = 0.25;
export const FLICK_SPEED = 0.4;
export const DRAG_SLOP = 4;
export const SHEET_CLOSE_PATHS = [{ d: 'M3.5 3.5l9 9M12.5 3.5l-9 9' }] as const;

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const rubberBand = (past: number, room: number): number =>
  past === 0
    ? 0
    : Math.sign(past) * (1 - 1 / ((Math.abs(past) * 0.55) / Math.max(1, room) + 1)) * room;

export function resolveSnapHeightPx(point: SheetSnapPoint, viewportHeight: number): number {
  if (typeof point === 'number') {
    return point <= 1 ? point * viewportHeight : point;
  }
  const parsed = Number.parseFloat(point);
  return Number.isFinite(parsed) ? parsed : viewportHeight * 0.5;
}

/** Material-policy roles for a themed sheet surface without its own fill. */
export const ROLES = ['overlay', 'surface', 'card'] as const;
