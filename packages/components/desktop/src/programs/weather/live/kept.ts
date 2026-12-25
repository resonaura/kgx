/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { deriveWeatherAlerts } from '../alerts.js';
import type { CurrentWeather, HourlyPoint, WeatherSnapshot } from '../types.js';

export const localIso = (now: number, utcOffsetSeconds: number): string =>
  new Date(now + utcOffsetSeconds * 1000).toISOString().slice(0, 16);

const sum = (hours: readonly HourlyPoint[]): number =>
  Number(hours.reduce((total, { precipitationMm }) => total + precipitationMm, 0).toFixed(1));

/**
 * A forecast that was read some time ago, as it is for this moment: the hours that have passed go,
 * and what was forecast for this hour takes the place of what was measured. Null when it is all past.
 */
export function atNow(snapshot: WeatherSnapshot, now: number): WeatherSnapshot | null {
  if (snapshot.source !== 'live') return snapshot;
  const localIsoTime = localIso(now, snapshot.utcOffsetSeconds);
  if (localIsoTime.slice(0, 13) <= snapshot.localIsoTime.slice(0, 13))
    return localIsoTime === snapshot.localIsoTime ? snapshot : { ...snapshot, localIsoTime };
  const start = snapshot.ahead.findIndex(
    ({ time }) => time.slice(0, 13) === localIsoTime.slice(0, 13),
  );
  const hour = snapshot.ahead[start];
  if (!hour) return null;
  const hourly = snapshot.ahead.slice(start, start + 24);
  const daily = snapshot.daily.filter(({ date }) => date >= localIsoTime.slice(0, 10));
  const snow = hour.snowfallCm > 0;
  const current: CurrentWeather = {
    ...snapshot.current,
    temperature: hour.temperature,
    apparentTemperature: hour.apparentTemperature,
    humidity: hour.humidity,
    isDay: hour.isDay,
    precipitation: hour.precipitationMm,
    rain: snow ? 0 : hour.precipitationMm,
    snowfall: hour.snowfallCm,
    weatherCode: hour.weatherCode,
    cloudCover: hour.cloudCover,
    pressureMsl: Math.round(hour.pressureMsl),
    windSpeed: hour.windSpeed,
    windDirection: hour.windDirection,
    windGusts: hour.windGusts,
    uvIndex: hour.uvIndex,
    precipNext24h: sum(hourly),
  };
  return {
    ...snapshot,
    localIsoTime,
    current,
    hourly,
    daily,
    minutely: snapshot.minutely.map(({ offsetMin }) => ({
      offsetMin,
      precipitationMmH: hour.precipitationMm,
      snowfallCmH: hour.snowfallCm,
    })),
    alerts: deriveWeatherAlerts(current, daily, snapshot.airQuality),
  };
}

/** The forecasts that were kept by this version of the program, and still tell of the future. */
export function readKept(value: unknown, now: number): Record<string, WeatherSnapshot> {
  if (!Array.isArray(value)) return {};
  const kept: Record<string, WeatherSnapshot> = {};
  for (const one of value) {
    if (!isSnapshot(one)) continue;
    const ready = atNow(one, now);
    if (ready) kept[one.location.id] = ready;
  }
  return kept;
}

function isSnapshot(value: unknown): value is WeatherSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const lists = ['ahead', 'hourly', 'daily', 'minutely', 'alerts'];
  const parts = ['location', 'current', 'airQuality', 'spatial'];
  const at = (key: string): unknown => Reflect.get(value, key);
  return (
    at('source') === 'live' &&
    typeof at('fetchedAt') === 'number' &&
    typeof at('utcOffsetSeconds') === 'number' &&
    typeof at('localIsoTime') === 'string' &&
    lists.every((key) => Array.isArray(at(key))) &&
    parts.every((key) => typeof at(key) === 'object' && at(key) !== null)
  );
}
