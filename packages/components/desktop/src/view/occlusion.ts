/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { isShapedWindowApp } from '../core/bridge.js';
import { FRAME } from '@kgx/shell';
import type { ClientWindowState, ModelWindow, Rect } from '@kgx/spaces';

function sharedContext<T>(key: string, initial: T): React.Context<T> {
  const sym = Symbol.for(key);
  const existing: unknown = Reflect.get(globalThis, sym);
  if (typeof existing === 'object' && existing !== null && 'Provider' in existing) {
    return existing as React.Context<T>;
  }
  const created = React.createContext(initial);
  Reflect.set(globalThis, sym, created);
  return created;
}

/** False when a window or widget is completely covered, minimized, or off-screen backstage. */
export const WindowVisibleContext = sharedContext<boolean>('kgx.desktop.windowVisible', true);

/** Returns whether the enclosing window or desktop widget surface is currently visible on screen. */
export function useWindowVisible(): boolean {
  return React.useContext(WindowVisibleContext);
}

/** True when a widget is still painted behind translucent window regions (e.g. frosted sidebars). */
export const WidgetCoveredContext = sharedContext<boolean>('kgx.desktop.widgetCovered', false);

/** Returns whether a desktop widget is completely covered by resting windows (including frosted panes). */
export function useWidgetCovered(): boolean {
  return React.useContext(WidgetCoveredContext);
}

const MAX_REMAINING_FRAGMENTS = 32;

/** Returns the up-to-4 disjoint sub-rectangles of `a` lying outside `b`. */
export function subtractRect(a: Rect, b: Rect): Rect[] {
  const ax2 = a.x + a.width;
  const ay2 = a.y + a.height;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.height;
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);
  if (ix1 >= ix2 || iy1 >= iy2) return [a];

  const out: Rect[] = [];
  if (iy1 > a.y) out.push({ x: a.x, y: a.y, width: a.width, height: iy1 - a.y });
  if (iy2 < ay2) out.push({ x: a.x, y: iy2, width: a.width, height: ay2 - iy2 });
  if (ix1 > a.x) out.push({ x: a.x, y: iy1, width: ix1 - a.x, height: iy2 - iy1 });
  if (ix2 < ax2) out.push({ x: ix2, y: iy1, width: ax2 - ix2, height: iy2 - iy1 });
  return out;
}

function subtractMany(rects: Rect[], cutter: Rect): Rect[] | null {
  const next: Rect[] = [];
  for (const r of rects) {
    const parts = subtractRect(r, cutter);
    for (const p of parts) {
      if (p.width > 0 && p.height > 0) next.push(p);
    }
    if (next.length > MAX_REMAINING_FRAGMENTS) return null;
  }
  return next;
}

/** True iff `target` is completely covered by the union of `occluders`. */
export function isCoveredBy(target: Rect, occluders: readonly Rect[]): boolean {
  if (target.width <= 0 || target.height <= 0 || occluders.length === 0) return false;
  let remaining: Rect[] = [target];
  for (const occ of occluders) {
    if (
      occ.x + occ.width <= target.x ||
      occ.x >= target.x + target.width ||
      occ.y + occ.height <= target.y ||
      occ.y >= target.y + target.height
    ) {
      continue;
    }
    const next = subtractMany(remaining, occ);
    if (next === null) return false;
    remaining = next;
    if (remaining.length === 0) return true;
  }
  return false;
}

/**
 * Conservative opaque interior rectangles for a resting window. Rounded corners are excluded so
 * corners peeking behind a window are never treated as covered, and any translucent `backdrop`
 * regions (and titlebar when a window uses translucent backdrop) are subtracted.
 */
export function occluderRectsOf(
  window: ModelWindow,
  client: Pick<ClientWindowState, 'backdrop' | 'wantsFrame'> | undefined,
  cornerRadius: number = FRAME.radius,
): Rect[] {
  const { rect } = window;
  if (rect.width <= 0 || rect.height <= 0) return [];
  const r = Math.min(cornerRadius, rect.width / 2, rect.height / 2);
  let opaque: Rect[] = [];
  if (r <= 0.5) {
    opaque.push(rect);
  } else {
    if (rect.height > r * 2) {
      opaque.push({ x: rect.x, y: rect.y + r, width: rect.width, height: rect.height - r * 2 });
    }
    if (rect.width > r * 2) {
      opaque.push({ x: rect.x + r, y: rect.y, width: rect.width - r * 2, height: rect.height });
    }
  }
  const backdrop = client?.backdrop;
  if (backdrop && backdrop.length > 0) {
    const titleH = client?.wantsFrame === false ? 0 : FRAME.title;
    if (titleH > 0) {
      const next = subtractMany(opaque, {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: titleH,
      });
      if (next === null) return [];
      opaque = next;
    }
    for (const part of backdrop) {
      const screenPart: Rect = {
        x: rect.x + part.x,
        y: rect.y + titleH + part.y,
        width: part.width,
        height: part.height,
      };
      const next = subtractMany(opaque, screenPart);
      if (next === null) return [];
      opaque = next;
    }
  }
  return opaque;
}

export interface DesktopOcclusion {
  readonly occludedIds: ReadonlySet<number>;
  readonly occluders: readonly Rect[];
  /** Resting window interiors including translucent `backdrop` regions (excludes rounded corners). */
  readonly fullOccluders: readonly Rect[];
}

export const NO_OCCLUSION: DesktopOcclusion = {
  occludedIds: new Set<number>(),
  occluders: [],
  fullOccluders: [],
};

/**
 * Walks resting visible windows from front to back, returning the set of windows whose entire
 * frame is covered by opaque higher-Z regions, plus opaque and full window regions for widgets.
 */
export function computeDesktopOcclusion(
  stackedFrontToBack: readonly ModelWindow[],
  clients: ReadonlyMap<number, Pick<ClientWindowState, 'backdrop' | 'wantsFrame' | 'fullscreen'>>,
  cornerRadius: number = FRAME.radius,
  skipId: number | null = null,
): DesktopOcclusion {
  if (stackedFrontToBack.length === 0) return NO_OCCLUSION;
  const occluders: Rect[] = [];
  const fullOccluders: Rect[] = [];
  let occludedIds: Set<number> | null = null;
  for (const window of stackedFrontToBack) {
    if (window.id === skipId) continue;
    if (occluders.length > 0 && isCoveredBy(window.rect, occluders)) {
      if (occludedIds === null) occludedIds = new Set();
      occludedIds.add(window.id);
      continue;
    }
    // The transparent sleeve of a shaped window cannot hide the client under it.
    if (isShapedWindowApp(window.app)) continue;
    const client = clients.get(window.id);
    const radius = client?.fullscreen ? 0 : cornerRadius;
    const parts = occluderRectsOf(window, client, radius);
    for (const p of parts) occluders.push(p);
    const fullParts =
      client?.backdrop && client.backdrop.length > 0
        ? occluderRectsOf(window, undefined, radius)
        : parts;
    for (const p of fullParts) fullOccluders.push(p);
  }
  if (occluders.length === 0 && fullOccluders.length === 0) return NO_OCCLUSION;
  return {
    occludedIds: occludedIds ?? NO_OCCLUSION.occludedIds,
    occluders,
    fullOccluders,
  };
}
