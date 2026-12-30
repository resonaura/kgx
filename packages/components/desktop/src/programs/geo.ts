/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What a `geo:` link leads to: a point, words to look for, or both. */
export interface GeoLink {
  /** Longitude and latitude. */
  readonly at?: readonly [number, number];
  readonly query?: string;
}

/** A link to a place that is only known by its words. The program for maps opens it. */
export const geoLink = (query: string): string => `geo:0,0?q=${encodeURIComponent(query)}`;

/** Reads `geo:48.86,2.35` and `geo:0,0?q=Louvre`; null for anything else. */
export function readGeo(link: string): GeoLink | null {
  const found = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)[^?]*(?:\?(.*))?$/is.exec(link.trim());
  if (!found) return null;
  const [lat, lon] = [Number(found[1]), Number(found[2])];
  const query = new URLSearchParams(found[3] ?? '').get('q')?.trim().slice(0, 200) ?? '';
  // Zero and zero stand for no point where there are words.
  const known = Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(query && lat === 0 && lon === 0);
  if (!known && query === '') return null;
  return { ...(known ? { at: [lon, lat] as const } : {}), ...(query ? { query } : {}) };
}
