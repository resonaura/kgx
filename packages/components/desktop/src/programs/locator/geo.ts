/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TimeLocale } from '../../locale/state.js';
import { formatSystemNumber } from '../../locale/system.js';
import type { GeoCoord } from './types.js';

const EARTH_RADIUS_KM = 6371;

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

/** How close to look at a place: closer than it is known would only pretend. */
export function zoomFor({ accuracyM }: GeoCoord): number {
  if (accuracyM === undefined || accuracyM < 1500) return 15;
  return Math.max(6, 15 - Math.log2(accuracyM / 750));
}
