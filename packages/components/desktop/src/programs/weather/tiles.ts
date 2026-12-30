/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const TILE_SIZE = 256;

function clampLat(lat: number): number {
  return Math.max(-85.05112878, Math.min(85.05112878, lat));
}

/** Converts WGS84 `(lat, lon)` to Web Mercator pixel coordinates at integer zoom `z`. */
export function latLonToWorldPx(
  lat: number,
  lon: number,
  zoom: number,
): { readonly x: number; readonly y: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const sinLat = Math.sin((clampLat(lat) * Math.PI) / 180);
  const x = ((lon + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/** Converts Web Mercator pixel coordinates at zoom `z` back to WGS84 `(lat, lon)`. */
export function worldPxToLatLon(
  worldX: number,
  worldY: number,
  zoom: number,
): { readonly lat: number; readonly lon: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const lon = (worldX / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * worldY) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lon };
}

/** Projects a canvas pixel `(px, py)` into geographic `(lat, lon)` for the active Mercator view. */
export function canvasPxToLatLon(
  px: number,
  py: number,
  centerLat: number,
  centerLon: number,
  zoom: number,
  width: number,
  height: number,
): { readonly lat: number; readonly lon: number } {
  const center = latLonToWorldPx(centerLat, centerLon, zoom);
  return worldPxToLatLon(center.x + (px - width / 2), center.y + (py - height / 2), zoom);
}

export interface RadarTimelineChannel {
  progress: number;
  readonly subscribe: (listener: () => void) => () => void;
  readonly push: (progress: number) => void;
}

/** Pub-sub channel feeding the isolated radar scrubber without re-rendering WeatherRadarCard. */
export function createRadarTimelineChannel(): RadarTimelineChannel {
  const listeners = new Set<() => void>();
  const channel: RadarTimelineChannel = {
    progress: 0,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    push(next) {
      channel.progress = next;
      for (const listener of listeners) listener();
    },
  };
  return channel;
}

export function radarBarFillPercent(progress: number, step: number): number {
  const clamped = Math.min(6, Math.max(0, progress));
  const fill =
    step < Math.floor(clamped)
      ? 1
      : step === Math.floor(clamped)
        ? Math.max(0.18, clamped - step)
        : 0;
  return Math.round(fill * 100);
}
