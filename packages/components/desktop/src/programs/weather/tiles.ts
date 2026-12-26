/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const TILE_SIZE = 256;
const MAX_CACHED_TILES = 128;

export interface VisibleMapTile {
  readonly z: number;
  readonly x: number;
  readonly y: number;
  readonly drawX: number;
  readonly drawY: number;
  readonly size: number;
}

export interface LoadedTile {
  readonly image: HTMLImageElement;
  readonly needsDarkFilter: boolean;
}

interface CacheEntry {
  status: 'loading' | 'loaded' | 'failed';
  image: HTMLImageElement | null;
  needsDarkFilter: boolean;
  lastUsed: number;
}

const tileCache = new Map<string, CacheEntry>();
const tileListeners = new Set<() => void>();
let touchClock = 0;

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

/** Computes all Web Mercator slippy-map tiles intersecting the `(width, height)` canvas viewport. */
export function visibleMapTiles(
  centerLat: number,
  centerLon: number,
  zoom: number,
  width: number,
  height: number,
): readonly VisibleMapTile[] {
  const z = Math.max(2, Math.min(14, Math.round(zoom)));
  const count = 2 ** z;
  const center = latLonToWorldPx(centerLat, centerLon, z);
  const left = center.x - width / 2;
  const top = center.y - height / 2;
  const minTx = Math.floor(left / TILE_SIZE);
  const maxTx = Math.floor((left + width) / TILE_SIZE);
  const minTy = Math.max(0, Math.floor(top / TILE_SIZE));
  const maxTy = Math.min(count - 1, Math.floor((top + height) / TILE_SIZE));

  const tiles: VisibleMapTile[] = [];
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const wrappedX = ((tx % count) + count) % count;
      tiles.push({
        z,
        x: wrappedX,
        y: ty,
        drawX: Math.floor(tx * TILE_SIZE - left),
        drawY: Math.floor(ty * TILE_SIZE - top),
        size: TILE_SIZE,
      });
    }
  }
  return tiles;
}

/** Esri ArcGIS World Dark Gray Base raster tile URL (`{z}/{y}/{x}`, zero API key, CORS `*`). */
export function arcgisDarkBaseTileUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
}

/** Esri ArcGIS World Dark Gray Reference overlay URL (transparent city/region labels, zero API key). */
export function arcgisDarkRefTileUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`;
}

/** Fallback OpenStreetMap tile URL (dark-adapted on canvas if ArcGIS is unavailable). */
export function osmFallbackTileUrl(z: number, x: number, y: number): string {
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

function notifyTileListeners(): void {
  for (const fn of tileListeners) fn();
}

function pruneTileCache(): void {
  if (tileCache.size <= MAX_CACHED_TILES) return;
  const entries = [...tileCache.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  const dropCount = tileCache.size - MAX_CACHED_TILES;
  for (let i = 0; i < dropCount; i++) {
    tileCache.delete(entries[i]![0]);
  }
}

/** Subscribes to asynchronous map tile decode completions so the radar canvas repaints promptly. */
export function subscribeMapTiles(listener: () => void): () => void {
  tileListeners.add(listener);
  return () => {
    tileListeners.delete(listener);
  };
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

function requestCachedTile(
  key: string,
  primaryUrl: string,
  fallbackUrl?: string,
): LoadedTile | null {
  const existing = tileCache.get(key);
  if (existing) {
    existing.lastUsed = ++touchClock;
    if (existing.status === 'loaded' && existing.image && existing.image.naturalWidth > 0) {
      return { image: existing.image, needsDarkFilter: existing.needsDarkFilter };
    }
    return null;
  }

  if (typeof window === 'undefined' || typeof window.Image !== 'function') return null;

  const entry: CacheEntry = {
    status: 'loading',
    image: null,
    needsDarkFilter: false,
    lastUsed: ++touchClock,
  };
  tileCache.set(key, entry);
  pruneTileCache();

  const loadFrom = (url: string, needsDarkFilter: boolean, onFail?: () => void): void => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 0) {
        entry.status = 'loaded';
        entry.image = img;
        entry.needsDarkFilter = needsDarkFilter;
        notifyTileListeners();
      } else if (onFail) {
        onFail();
      } else {
        entry.status = 'failed';
      }
    };
    img.onerror = () => {
      if (onFail) onFail();
      else entry.status = 'failed';
    };
    img.src = url;
  };

  loadFrom(primaryUrl, false, fallbackUrl ? () => loadFrom(fallbackUrl, true) : undefined);
  return null;
}

/** Fetches the dark-theme landmass/coastline basemap tile (keyless ArcGIS -> OSM dark fallback). */
export function requestMapTile(z: number, x: number, y: number): LoadedTile | null {
  return requestCachedTile(
    `base:${z}/${x}/${y}`,
    arcgisDarkBaseTileUrl(z, x, y),
    osmFallbackTileUrl(z, x, y),
  );
}

/** Fetches the transparent dark-theme place-label overlay tile rendered above weather layers. */
export function requestMapLabelTile(z: number, x: number, y: number): LoadedTile | null {
  return requestCachedTile(`ref:${z}/${x}/${y}`, arcgisDarkRefTileUrl(z, x, y));
}
