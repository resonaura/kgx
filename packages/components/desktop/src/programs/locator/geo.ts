/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TimeLocale } from '../../locale/state.js';
import { formatSystemNumber } from '../../locale/system.js';
import {
  latLonToWorldPx,
  subscribeMapTiles,
  visibleMapTiles,
  worldPxToLatLon,
  requestMapLabelTile,
  requestMapTile,
  type LoadedTile,
} from '../weather/tiles.js';
import type { GeoCoord, MapStyle } from './types.js';

export { latLonToWorldPx, worldPxToLatLon, visibleMapTiles, subscribeMapTiles };

const EARTH_RADIUS_KM = 6371;
const MAX_SAT_CACHE = 96;

interface SatEntry {
  status: 'loading' | 'loaded' | 'failed';
  image: HTMLImageElement | null;
  lastUsed: number;
}

const satCache = new Map<string, SatEntry>();
const satListeners = new Set<() => void>();
let satClock = 0;

/** Subscribe to satellite tile load completions. */
export function subscribeLocatorTiles(listener: () => void): () => void {
  const unsubBase = subscribeMapTiles(listener);
  satListeners.add(listener);
  return () => {
    unsubBase();
    satListeners.delete(listener);
  };
}

function notifySat(): void {
  for (const fn of satListeners) fn();
}

function pruneSatCache(): void {
  if (satCache.size <= MAX_SAT_CACHE) return;
  const oldest = [...satCache.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  for (let i = 0; i < satCache.size - MAX_SAT_CACHE; i++) {
    satCache.delete(oldest[i]![0]);
  }
}

/** Keyless Esri World_Imagery satellite tile URL (CORS `*`). */
export function esriSatelliteTileUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

export function requestLocatorBaseTile(
  style: MapStyle,
  z: number,
  x: number,
  y: number,
): LoadedTile | null {
  if (style === 'explore') return requestMapTile(z, x, y);
  const key = `sat:${z}/${x}/${y}`;
  const existing = satCache.get(key);
  if (existing) {
    existing.lastUsed = ++satClock;
    if (existing.status === 'loaded' && existing.image && existing.image.naturalWidth > 0) {
      return { image: existing.image, needsDarkFilter: false };
    }
    return null;
  }
  if (typeof window === 'undefined' || typeof window.Image !== 'function') return null;
  const entry: SatEntry = { status: 'loading', image: null, lastUsed: ++satClock };
  satCache.set(key, entry);
  pruneSatCache();
  const img = new window.Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    if (img.naturalWidth > 0) {
      entry.status = 'loaded';
      entry.image = img;
      notifySat();
    } else {
      entry.status = 'failed';
    }
  };
  img.onerror = () => {
    entry.status = 'failed';
  };
  img.src = esriSatelliteTileUrl(z, x, y);
  return null;
}

export function requestLocatorLabelTile(
  style: MapStyle,
  z: number,
  x: number,
  y: number,
): LoadedTile | null {
  if (style === 'satellite') return null;
  return requestMapLabelTile(z, x, y);
}

/** Great-circle Haversine distance in kilometers. */
export function distanceKm(a: GeoCoord, b: GeoCoord): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Estimates realistic urban/highway driving ETA in minutes from straight-line distance. */
export function estimateDriveMins(km: number): number {
  if (km < 0.25) return 1;
  const roadKm = km * 1.24;
  const avgKmh = km < 12 ? 44 : km < 45 ? 64 : 84;
  return Math.max(1, Math.round((roadKm / avgKmh) * 60));
}

/** Formats distance respecting metric/imperial system settings, returning `nearby` under 150 m. */
export function formatDistance(locale: TimeLocale, km: number, nearbyLabel: string): string {
  if (km < 0.15) return nearbyLabel;
  const metric = locale.measurementSystem === 'metric';
  const value = metric ? km : km * 0.621371;
  const unit = metric ? 'kilometer' : 'mile';
  const maxFrac = value < 10 ? 1 : 0;
  return formatSystemNumber(locale, value, {
    style: 'unit',
    unit,
    unitDisplay: 'short',
    maximumFractionDigits: maxFrac,
  });
}

/** Formats freshness timestamp relative to `now` using caller-supplied translation lookup. */
export function formatFreshness(
  updatedAt: number,
  now: number,
  labels: {
    readonly now: string;
    readonly mins: (n: number) => string;
    readonly hrs: (n: number) => string;
    readonly days: (n: number) => string;
    readonly wks: (n: number) => string;
  },
): string {
  const diffMs = Math.max(0, now - updatedAt);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 2) return labels.now;
  if (mins < 60) return labels.mins(mins);
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return labels.hrs(hrs);
  const days = Math.floor(hrs / 24);
  if (days < 14) return labels.days(days);
  return labels.wks(Math.floor(days / 7));
}
