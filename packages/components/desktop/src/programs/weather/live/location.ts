/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { WeatherLocation } from '../types.js';

export type WeatherLocator = (
  interactive: boolean,
) => Promise<{ lat: number; lon: number } | undefined>;

export interface ResolvedCity {
  readonly name: string;
  readonly region: string;
  readonly country: string;
  readonly countryCode: string;
}

export const browserLocation: WeatherLocator = async (interactive) => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return;
  if (!interactive) {
    const grant = await navigator.permissions?.query({ name: 'geolocation' });
    if (grant?.state !== 'granted') return;
  }
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      () => resolve(undefined),
      { timeout: 6000, maximumAge: 300000 },
    ),
  );
};

/** Resolves a human-readable city/locality name for `(lat, lon)` via Nominatim with Photon fallback. */
export async function resolveCityName(
  lat: number,
  lon: number,
  fetchFn: typeof fetch = fetch,
): Promise<ResolvedCity | undefined> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  const latStr = lat.toFixed(4);
  const lonStr = lon.toFixed(4);
  try {
    const res = await fetchFn(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latStr}&lon=${lonStr}&zoom=10&addressdetails=1`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'YuzuOS-Weather/1.0 (https://kazumigx.dev)',
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (res.ok) {
      const json = (await res.json()) as {
        readonly address?: {
          readonly city?: string;
          readonly town?: string;
          readonly village?: string;
          readonly municipality?: string;
          readonly suburb?: string;
          readonly county?: string;
          readonly state?: string;
          readonly country?: string;
          readonly country_code?: string;
        };
      };
      const a = json.address;
      const name =
        a?.city ?? a?.town ?? a?.village ?? a?.municipality ?? a?.suburb ?? a?.county ?? '';
      if (name.trim()) {
        return {
          name: name.trim(),
          region: a?.state?.trim() ?? '',
          country: a?.country?.trim() ?? '',
          countryCode: (a?.country_code ?? 'LOC').toUpperCase().slice(0, 2),
        };
      }
    }
  } catch {
    // Fall through to Photon.
  }
  try {
    const res = await fetchFn(
      `https://photon.komoot.io/reverse?lat=${latStr}&lon=${lonStr}&limit=1`,
      {
        headers: { Accept: 'application/json', 'User-Agent': 'YuzuOS-Weather/1.0' },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (res.ok) {
      const json = (await res.json()) as {
        readonly features?: readonly {
          readonly properties?: {
            readonly city?: string;
            readonly locality?: string;
            readonly district?: string;
            readonly county?: string;
            readonly state?: string;
            readonly country?: string;
            readonly countrycode?: string;
          };
        }[];
      };
      const p = json.features?.[0]?.properties;
      const name = p?.city ?? p?.locality ?? p?.district ?? p?.county ?? '';
      if (name.trim()) {
        return {
          name: name.trim(),
          region: p?.state?.trim() ?? '',
          country: p?.country?.trim() ?? '',
          countryCode: (p?.countrycode ?? 'LOC').toUpperCase().slice(0, 2),
        };
      }
    }
  } catch {
    // Offline fallback keeps coordinates.
  }
  return undefined;
}

export function currentPlace(
  lat: number,
  lon: number,
  resolved?: ResolvedCity,
): WeatherLocation | undefined {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return;
  // A forecast only needs the approximate location. Never create a saved city per GPS fix.
  return {
    id: 'current',
    name: resolved?.name || 'Current Location',
    countryCode: resolved?.countryCode || 'LOC',
    country: resolved?.country || '',
    isHome: true,
    region: resolved?.region || `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
    latitude: Number(lat.toFixed(2)),
    longitude: Number(lon.toFixed(2)),
  };
}
