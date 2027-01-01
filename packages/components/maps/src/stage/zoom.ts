/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Map as LibraryMap } from 'maplibre-gl';

export interface FocalPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Zooms & rotates keeping the geographic coordinate under `around` fixed on screen.
 * Works identically in Globe and Mercator projections (MapLibre's built-in globe `easeTo({ around })`
 * applies `setZoom` after `setLocationAtPoint`, shifting the focal point away from the cursor).
 */
export function applyMapZoomAround(
  map: LibraryMap,
  zoom: number,
  bearing: number,
  around?: FocalPoint,
  fixedAnchor?: { readonly lng: number; readonly lat: number },
): void {
  if (!around) {
    map.jumpTo({ zoom, bearing });
    return;
  }
  const anchor = fixedAnchor ?? map.unproject([around.x, around.y]);
  map.jumpTo({ zoom, bearing });
  for (let pass = 0; pass < 2; pass += 1) {
    const after = map.project(anchor);
    const dx = after.x - around.x;
    const dy = after.y - around.y;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 0.25) break;
    map.panBy([dx, dy], { duration: 0, animate: false });
  }
}

/** Smoothly eases map zoom around a fixed screen point, returning a cancel callback. */
export function animateMapZoomAround(
  map: LibraryMap,
  targetZoom: number,
  around: FocalPoint | undefined,
  durationMs: number,
): () => void {
  const startZoom = map.getZoom();
  const bearing = map.getBearing();
  if (durationMs <= 0) {
    applyMapZoomAround(map, targetZoom, bearing, around);
    return () => undefined;
  }
  const anchor = around ? map.unproject([around.x, around.y]) : undefined;
  const startedAt = performance.now();
  let handle: ReturnType<typeof setTimeout> | number | undefined;
  let cancelled = false;
  const schedule = (fn: () => void): ReturnType<typeof setTimeout> | number =>
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16);
  const step = (): void => {
    handle = undefined;
    if (cancelled) return;
    const part = Math.min(1, (performance.now() - startedAt) / durationMs);
    const eased = 1 - (1 - part) ** 3;
    applyMapZoomAround(map, startZoom + (targetZoom - startZoom) * eased, bearing, around, anchor);
    if (part < 1) handle = schedule(step);
  };
  handle = schedule(step);
  return () => {
    cancelled = true;
    if (handle === undefined) return;
    if (typeof cancelAnimationFrame === 'function' && typeof handle === 'number') {
      cancelAnimationFrame(handle);
    } else {
      clearTimeout(handle);
    }
    handle = undefined;
  };
}
