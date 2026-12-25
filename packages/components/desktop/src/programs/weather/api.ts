/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { deriveWeatherAlerts } from './alerts.js';
import { dayOfYearFromIso, parseIsoLocalHour } from './astro.js';
import { estimateSeasonalNormals } from './codes.js';
import { synthesizeSpatialGrid } from './fallback.js';
import type {
  AirQuality,
  CurrentWeather,
  DailyPoint,
  HourlyPoint,
  MinutelyPoint,
  SpatialCell,
  SpatialGrid,
  WeatherDataPort,
  WeatherLocation,
  WeatherSnapshot,
} from './types.js';

export { deriveWeatherAlerts } from './alerts.js';

const FORECAST_BASE = 'https://api.open-meteo.com/v1/forecast';
const AQI_BASE = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const GEOCODE_BASE = 'https://geocoding-api.open-meteo.com/v1/search';

const CURRENT_FIELDS = [
  'temperature_2m',
  'relative_humidity_2m',
  'apparent_temperature',
  'is_day',
  'precipitation',
  'rain',
  'snowfall',
  'weather_code',
  'cloud_cover',
  'pressure_msl',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
  'dew_point_2m',
  'visibility',
].join(',');

const HOURLY_FIELDS = [
  'temperature_2m',
  'relative_humidity_2m',
  'apparent_temperature',
  'precipitation_probability',
  'precipitation',
  'snowfall',
  'weather_code',
  'pressure_msl',
  'cloud_cover',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
  'uv_index',
  'is_day',
].join(',');

const DAILY_FIELDS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'sunrise',
  'sunset',
  'daylight_duration',
  'uv_index_max',
  'precipitation_sum',
  'precipitation_probability_max',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
  'wind_direction_10m_dominant',
].join(',');

interface ForecastPayload {
  readonly utc_offset_seconds?: number;
  readonly timezone?: string;
  readonly elevation?: number;
  readonly current?: Readonly<Record<string, unknown>>;
  readonly minutely_15?: Readonly<Record<string, readonly unknown[]>>;
  readonly hourly?: Readonly<Record<string, readonly unknown[]>>;
  readonly daily?: Readonly<Record<string, readonly unknown[]>>;
}

interface AqiPayload {
  readonly current?: Readonly<Record<string, unknown>>;
  readonly hourly?: Readonly<Record<string, readonly unknown[]>>;
}

interface GeocodePayload {
  readonly results?: readonly Readonly<Record<string, unknown>>[];
}

const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

function numAt(arr: readonly unknown[] | undefined, index: number, fallback = 0): number {
  return num(arr?.[index], fallback);
}

function strAt(arr: readonly unknown[] | undefined, index: number, fallback = ''): string {
  return str(arr?.[index], fallback);
}

async function fetchJson<T>(url: string, signal?: AbortSignal, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = (): void => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Interpolates 15-minute precipitation frames into 30 crisp 2-minute steps across the next hour. */
function buildMinutely(
  minutely15: Readonly<Record<string, readonly unknown[]>> | undefined,
  currentPrecip: number,
  currentSnow: number,
): readonly MinutelyPoint[] {
  const rawPrecip = minutely15?.precipitation;
  const rawSnow = minutely15?.snowfall;
  const samples =
    rawPrecip && rawPrecip.length >= 4
      ? Array.from({ length: Math.min(6, rawPrecip.length) }, (_, i) => ({
          p: numAt(rawPrecip, i, 0) * 4,
          s: numAt(rawSnow, i, 0) * 4,
        }))
      : Array.from({ length: 5 }, () => ({ p: currentPrecip, s: currentSnow }));

  return Array.from({ length: 30 }, (_, idx) => {
    const offsetMin = idx * 2;
    const pos = offsetMin / 15;
    const i0 = Math.min(samples.length - 1, Math.floor(pos));
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = pos - i0;
    const a = samples[i0]!;
    const b = samples[i1]!;
    return {
      offsetMin,
      precipitationMmH: Number((a.p + (b.p - a.p) * frac).toFixed(2)),
      snowfallCmH: Number((a.s + (b.s - a.s) * frac).toFixed(2)),
    };
  });
}

/** Parses Open-Meteo Forecast + optional Air Quality payloads into a normalized WeatherSnapshot. */
export function parseOpenMeteoResponse(
  location: WeatherLocation,
  forecast: ForecastPayload,
  aqiPayload: AqiPayload | null,
  spatial: SpatialGrid | null,
  nowMs = Date.now(),
): WeatherSnapshot {
  const c = forecast.current ?? {};
  const h = forecast.hourly ?? {};
  const d = forecast.daily ?? {};
  const hTimes = (h.time ?? []).map((t) => str(t));
  const localIsoTime = str(c.time, hTimes[24] ?? hTimes[0] ?? '2026-12-24T12:00');
  const currentHourPrefix = localIsoTime.slice(0, 13);
  const nowIdx = Math.max(
    0,
    hTimes.findIndex((t) => t.slice(0, 13) === currentHourPrefix),
  );

  let precipLast24h = 0;
  for (let i = Math.max(0, nowIdx - 24); i < nowIdx; i++) {
    precipLast24h += numAt(h.precipitation, i, 0);
  }
  let precipNext24h = 0;
  for (let i = nowIdx; i < Math.min(hTimes.length, nowIdx + 24); i++) {
    precipNext24h += numAt(h.precipitation, i, 0);
  }

  const prevPressure = numAt(h.pressure_msl, Math.max(0, nowIdx - 3), num(c.pressure_msl, 1013));
  const curPressure = num(c.pressure_msl, 1013);
  const pressureDelta = curPressure - prevPressure;
  const pressureTrend: CurrentWeather['pressureTrend'] =
    pressureDelta > 1.2 ? 'rising' : pressureDelta < -1.2 ? 'falling' : 'steady';

  const current: CurrentWeather = {
    temperature: num(c.temperature_2m, numAt(h.temperature_2m, nowIdx, 10)),
    apparentTemperature: num(c.apparent_temperature, numAt(h.apparent_temperature, nowIdx, 10)),
    humidity: Math.round(num(c.relative_humidity_2m, numAt(h.relative_humidity_2m, nowIdx, 60))),
    dewPoint: num(c.dew_point_2m, 4),
    isDay: num(c.is_day, 1) === 1,
    precipitation: num(c.precipitation, 0),
    rain: num(c.rain, 0),
    snowfall: num(c.snowfall, 0),
    weatherCode: Math.round(num(c.weather_code, 0)),
    cloudCover: Math.round(num(c.cloud_cover, 0)),
    pressureMsl: Math.round(curPressure),
    pressureTrend,
    windSpeed: num(c.wind_speed_10m, 0),
    windDirection: num(c.wind_direction_10m, 0),
    windGusts: num(c.wind_gusts_10m, num(c.wind_speed_10m, 0)),
    visibilityMeters: num(c.visibility, 16_000),
    uvIndex: numAt(h.uv_index, nowIdx, 0),
    precipLast24h: Number(precipLast24h.toFixed(1)),
    precipNext24h: Number(precipNext24h.toFixed(1)),
  };

  const hourAt = (i: number): HourlyPoint => {
    const iso = hTimes[i] ?? localIsoTime;
    return {
      time: iso,
      hour: Math.floor(parseIsoLocalHour(iso)),
      temperature: numAt(h.temperature_2m, i, current.temperature),
      apparentTemperature: numAt(h.apparent_temperature, i, current.apparentTemperature),
      precipitationProbability: Math.round(numAt(h.precipitation_probability, i, 0)),
      precipitationMm: numAt(h.precipitation, i, 0),
      snowfallCm: numAt(h.snowfall, i, 0),
      weatherCode: Math.round(numAt(h.weather_code, i, current.weatherCode)),
      cloudCover: Math.round(numAt(h.cloud_cover, i, current.cloudCover)),
      windSpeed: numAt(h.wind_speed_10m, i, current.windSpeed),
      windDirection: numAt(h.wind_direction_10m, i, current.windDirection),
      windGusts: numAt(h.wind_gusts_10m, i, current.windGusts),
      uvIndex: numAt(h.uv_index, i, 0),
      pressureMsl: numAt(h.pressure_msl, i, current.pressureMsl),
      humidity: Math.round(numAt(h.relative_humidity_2m, i, current.humidity)),
      isDay: numAt(h.is_day, i, 1) === 1,
    };
  };
  const hourly = hTimes.slice(nowIdx, nowIdx + 24).map((_, i) => hourAt(nowIdx + i));

  // Group hourly arrays by date to populate per-day precip micro-bars and wind sparklines.
  const dayIndices = new Map<string, number[]>();
  for (let i = 0; i < hTimes.length; i++) {
    const dayKey = (hTimes[i] ?? '').slice(0, 10);
    if (!dayKey) continue;
    const list = dayIndices.get(dayKey);
    if (list) list.push(i);
    else dayIndices.set(dayKey, [i]);
  }

  const dTimes = (d.time ?? []).map((t) => str(t));
  const daily: DailyPoint[] = dTimes.slice(0, 10).map((date, idx) => {
    const indices = dayIndices.get(date) ?? [];
    const precipSlots: number[] = [];
    const windSlots: number[] = [];
    const gustSlots: number[] = [];
    for (let slot = 0; slot < 12; slot++) {
      const a = indices[slot * 2];
      const b = indices[slot * 2 + 1] ?? a;
      if (a === undefined) {
        precipSlots.push(0);
        windSlots.push(numAt(d.wind_speed_10m_max, idx, current.windSpeed) * 0.6);
        gustSlots.push(numAt(d.wind_gusts_10m_max, idx, current.windGusts) * 0.7);
      } else {
        precipSlots.push(
          Number(
            ((numAt(h.precipitation, a, 0) + numAt(h.precipitation, b ?? a, 0)) / 2).toFixed(2),
          ),
        );
        windSlots.push(
          Number(
            ((numAt(h.wind_speed_10m, a, 0) + numAt(h.wind_speed_10m, b ?? a, 0)) / 2).toFixed(1),
          ),
        );
        gustSlots.push(
          Number(
            ((numAt(h.wind_gusts_10m, a, 0) + numAt(h.wind_gusts_10m, b ?? a, 0)) / 2).toFixed(1),
          ),
        );
      }
    }
    return {
      date,
      weatherCode: Math.round(numAt(d.weather_code, idx, current.weatherCode)),
      tempMax: numAt(d.temperature_2m_max, idx, current.temperature + 3),
      tempMin: numAt(d.temperature_2m_min, idx, current.temperature - 3),
      sunrise: strAt(d.sunrise, idx, `${date}T07:00`),
      sunset: strAt(d.sunset, idx, `${date}T17:30`),
      daylightSeconds: numAt(d.daylight_duration, idx, 36_000),
      uvIndexMax: numAt(d.uv_index_max, idx, current.uvIndex),
      precipitationSum: Number(numAt(d.precipitation_sum, idx, 0).toFixed(1)),
      precipitationProbabilityMax: Math.round(numAt(d.precipitation_probability_max, idx, 0)),
      windSpeedMax: numAt(d.wind_speed_10m_max, idx, current.windSpeed),
      windGustsMax: numAt(d.wind_gusts_10m_max, idx, current.windGusts),
      windDirectionDominant: numAt(d.wind_direction_10m_dominant, idx, current.windDirection),
      precipSlots,
      windSlots,
      gustSlots,
    };
  });

  const ac = aqiPayload?.current ?? {};
  const ah = aqiPayload?.hourly ?? {};
  const yesterdayAqiRaw = ah.us_aqi?.[0];
  const airQuality: AirQuality = {
    usAqi: Math.round(num(ac.us_aqi, 24)),
    europeanAqi: Math.round(num(ac.european_aqi, 18)),
    yesterdayUsAqi: typeof yesterdayAqiRaw === 'number' ? Math.round(yesterdayAqiRaw) : null,
    pm25: Number(num(ac.pm2_5, 5.2).toFixed(1)),
    pm10: Number(num(ac.pm10, 9.4).toFixed(1)),
    ozone: Math.round(num(ac.ozone, 46)),
    no2: Number(num(ac.nitrogen_dioxide, 8.1).toFixed(1)),
  };

  const midnight = hTimes.findIndex((time) => time.startsWith(dTimes[0] ?? '?'));
  const firstHour = midnight < 0 ? nowIdx : midnight;
  const ahead = hTimes.slice(firstHour).map((_, i) => hourAt(firstHour + i));

  const todayDate = daily[0]?.date ?? localIsoTime.slice(0, 10);
  const normals = estimateSeasonalNormals(
    location.latitude,
    dayOfYearFromIso(todayDate),
    daily.map((day) => day.tempMax),
    daily.map((day) => day.tempMin),
  );

  return {
    location: {
      ...location,
      elevation: forecast.elevation ?? location.elevation,
      timezone: forecast.timezone ?? location.timezone,
    },
    source: 'live',
    fetchedAt: nowMs,
    utcOffsetSeconds: num(forecast.utc_offset_seconds, 0),
    timezone: forecast.timezone ?? location.timezone ?? 'UTC',
    localIsoTime,
    current,
    minutely: buildMinutely(forecast.minutely_15, current.precipitation, current.snowfall),
    hourly,
    ahead,
    daily,
    airQuality,
    spatial: spatial ?? synthesizeSpatialGrid(location, current),
    alerts: deriveWeatherAlerts(current, daily, airQuality),
    seasonalAvgHigh: normals.high,
    seasonalAvgLow: normals.low,
  };
}

/** Fetches a 5×5 multi-coordinate regional weather grid in one single zero-key Open-Meteo call. */
async function fetchSpatialGrid(
  location: WeatherLocation,
  signal?: AbortSignal,
): Promise<SpatialGrid | null> {
  const rows = 5;
  const cols = 5;
  const spanLatDeg = 1.6;
  const spanLonDeg = 2.4;
  const lats: string[] = [];
  const lons: string[] = [];
  const coords: { row: number; col: number; latitude: number; longitude: number }[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const latitude = Number(
        (location.latitude - (row / (rows - 1) - 0.5) * spanLatDeg).toFixed(3),
      );
      const longitude = Number(
        (location.longitude + (col / (cols - 1) - 0.5) * spanLonDeg).toFixed(3),
      );
      lats.push(String(latitude));
      lons.push(String(longitude));
      coords.push({ row, col, latitude, longitude });
    }
  }

  const url =
    `${FORECAST_BASE}?latitude=${lats.join(',')}&longitude=${lons.join(',')}` +
    '&current=temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,cloud_cover' +
    '&hourly=precipitation,wind_speed_10m,wind_direction_10m&forecast_hours=14&timezone=auto';

  const raw = await fetchJson<ForecastPayload | readonly ForecastPayload[]>(url, signal, 7500);
  const items = Array.isArray(raw) ? raw : [raw];
  if (items.length < coords.length) return null;

  const cells: SpatialCell[] = coords.map((pt, i) => {
    const entry = items[i]!;
    const cur = entry.current ?? {};
    const hr = entry.hourly ?? {};
    const futurePrecip = Array.from({ length: 7 }, (_, step) =>
      Number(numAt(hr.precipitation, step * 2, num(cur.precipitation, 0)).toFixed(2)),
    );
    const futureWindSpeed = Array.from({ length: 7 }, (_, step) =>
      Math.round(numAt(hr.wind_speed_10m, step * 2, num(cur.wind_speed_10m, 8))),
    );
    const futureWindDir = Array.from({ length: 7 }, (_, step) =>
      Math.round(numAt(hr.wind_direction_10m, step * 2, num(cur.wind_direction_10m, 180))),
    );
    return {
      ...pt,
      temperature: num(cur.temperature_2m, 10),
      precipitation: num(cur.precipitation, 0),
      windSpeed: num(cur.wind_speed_10m, 8),
      windDirection: num(cur.wind_direction_10m, 180),
      cloudCover: Math.round(num(cur.cloud_cover, 30)),
      futurePrecip,
      futureWindSpeed,
      futureWindDir,
    };
  });

  return { rows, cols, spanLatDeg, spanLonDeg, cells };
}

/** Zero-API-key weather provider powered by Open-Meteo (ECMWF / GFS / ICON / GEM). */
export function createOpenMeteoClient(): WeatherDataPort {
  return {
    async fetchForecast(location, signal, around = true) {
      const lat = location.latitude.toFixed(4);
      const lon = location.longitude.toFixed(4);
      const forecastUrl =
        `${FORECAST_BASE}?latitude=${lat}&longitude=${lon}` +
        `&current=${CURRENT_FIELDS}&minutely_15=precipitation,snowfall&forecast_minutely_15=8` +
        `&hourly=${HOURLY_FIELDS}&daily=${DAILY_FIELDS}&past_hours=24&forecast_days=10&timezone=auto`;
      const aqiUrl =
        `${AQI_BASE}?latitude=${lat}&longitude=${lon}` +
        '&current=us_aqi,european_aqi,pm10,pm2_5,ozone,nitrogen_dioxide' +
        '&hourly=us_aqi&past_hours=24&forecast_hours=1&timezone=auto';

      const [forecastResult, aqiResult, spatialResult] = await Promise.allSettled([
        fetchJson<ForecastPayload>(forecastUrl, signal),
        fetchJson<AqiPayload>(aqiUrl, signal),
        around ? fetchSpatialGrid(location, signal) : null,
      ]);

      if (forecastResult.status !== 'fulfilled') {
        throw forecastResult.reason instanceof Error
          ? forecastResult.reason
          : new Error('Forecast request failed');
      }

      const snapshot = parseOpenMeteoResponse(
        location,
        forecastResult.value,
        aqiResult.status === 'fulfilled' ? aqiResult.value : null,
        spatialResult.status === 'fulfilled' ? spatialResult.value : null,
      );
      // One that could not be read is not asked for again until the forecast is old.
      return { ...snapshot, mapped: around };
    },

    async searchLocations(query, signal) {
      const trimmed = query.trim();
      if (trimmed.length < 2) return [];
      const url = `${GEOCODE_BASE}?name=${encodeURIComponent(trimmed)}&count=8&language=en&format=json`;
      const payload = await fetchJson<GeocodePayload>(url, signal, 6000);
      return (payload.results ?? [])
        .filter((row) => typeof row.name === 'string' && typeof row.latitude === 'number')
        .map((row) => {
          const name = str(row.name);
          const countryCode = str(row.country_code, 'XX').toUpperCase();
          const lat = num(row.latitude);
          const lon = num(row.longitude);
          return {
            id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${lat.toFixed(2)}-${lon.toFixed(2)}`,
            name,
            region: str(row.admin1, str(row.country)),
            country: str(row.country),
            countryCode,
            latitude: lat,
            longitude: lon,
            elevation: typeof row.elevation === 'number' ? row.elevation : undefined,
            timezone: typeof row.timezone === 'string' ? row.timezone : undefined,
          };
        });
    },
  };
}
