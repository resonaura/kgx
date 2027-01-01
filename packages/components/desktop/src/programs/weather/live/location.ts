/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { WeatherLocation } from '../types.js';

export type WeatherLocator = (
  interactive: boolean,
) => Promise<{ lat: number; lon: number } | undefined>;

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

export function currentPlace(lat: number, lon: number): WeatherLocation | undefined {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return;
  // A forecast only needs the approximate location. Never create a saved city per GPS fix.
  return {
    id: 'current',
    name: 'Current Location',
    countryCode: 'LOC',
    country: '',
    isHome: true,
    region: lat.toFixed(2) + '°, ' + lon.toFixed(2) + '°',
    latitude: Number(lat.toFixed(2)),
    longitude: Number(lon.toFixed(2)),
  };
}
