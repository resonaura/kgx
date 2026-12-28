/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dayOfYearFromIso } from './astro.js';
import { estimateSeasonalNormals } from './codes.js';
import type {
  AirQuality,
  CurrentWeather,
  DailyPoint,
  HourlyPoint,
  MinutelyPoint,
  SpatialCell,
  SpatialGrid,
  WeatherAlert,
  WeatherLocation,
  WeatherSnapshot,
} from './types.js';

const city = (
  id: string,
  name: string,
  region: string,
  country: string,
  countryCode: string,
  latitude: number,
  longitude: number,
  elevation: number,
  timezone: string,
  isHome = false,
): WeatherLocation => ({
  id,
  name,
  region,
  country,
  countryCode,
  latitude,
  longitude,
  elevation,
  timezone,
  ...(isHome ? { isHome: true } : {}),
});

export const DEFAULT_WEATHER_LOCATIONS: readonly WeatherLocation[] = [
  city(
    'vancouver-ca',
    'Vancouver',
    'British Columbia',
    'Canada',
    'CA',
    49.2827,
    -123.1207,
    28,
    'America/Vancouver',
    true,
  ),
  city('kyiv-ua', 'Kyiv', 'Kyiv City', 'Ukraine', 'UA', 50.4501, 30.5234, 179, 'Europe/Kyiv'),
  city('tokyo-jp', 'Tokyo', 'Tokyo', 'Japan', 'JP', 35.6762, 139.6503, 40, 'Asia/Tokyo'),
  city(
    'reykjavik-is',
    'Reykjavik',
    'Capital Region',
    'Iceland',
    'IS',
    64.1466,
    -21.9426,
    14,
    'Atlantic/Reykjavik',
  ),
  city(
    'san-francisco-us',
    'San Francisco',
    'California',
    'United States',
    'US',
    37.7749,
    -122.4194,
    16,
    'America/Los_Angeles',
  ),
  city('zurich-ch', 'Zürich', 'Zurich', 'Switzerland', 'CH', 47.3769, 8.5417, 408, 'Europe/Zurich'),
];

interface SeedProfile {
  readonly utcOffsetSeconds: number;
  readonly localHour: number;
  readonly baseTemp: number;
  readonly high: number;
  readonly low: number;
  readonly code: number;
  readonly precipMmH: number;
  readonly windSpeed: number;
  readonly windGusts: number;
  readonly windDir: number;
  readonly humidity: number;
  readonly pressure: number;
  readonly visibilityM: number;
  readonly uv: number;
  readonly usAqi: number;
  readonly cloudCover: number;
  readonly isDay: boolean;
  readonly sunrise: string;
  readonly sunset: string;
  readonly alert?: WeatherAlert;
}

const PROFILES: Readonly<Record<string, SeedProfile>> = {
  'vancouver-ca': {
    utcOffsetSeconds: -8 * 3600,
    localHour: 20,
    baseTemp: 4,
    high: 9,
    low: 4,
    code: 63,
    precipMmH: 2.8,
    windSpeed: 12,
    windGusts: 24,
    windDir: 185,
    humidity: 95,
    pressure: 1006,
    visibilityM: 5200,
    uv: 0,
    usAqi: 24,
    cloudCover: 94,
    isDay: false,
    sunrise: '08:04',
    sunset: '16:24',
    alert: {
      id: 'coastal-rain',
      severity: 'advisory',
      headline: 'Coastal Rain Advisory',
      description:
        'Steady Pacific rainfall expected through the evening with localized ponding and gusty southerly winds.',
      source: 'Yuzu Atmospheric Telemetry',
    },
  },
  'kyiv-ua': {
    utcOffsetSeconds: 2 * 3600,
    localHour: 11,
    baseTemp: -1,
    high: 2,
    low: -4,
    code: 73,
    precipMmH: 1.4,
    windSpeed: 16,
    windGusts: 28,
    windDir: 315,
    humidity: 84,
    pressure: 1018,
    visibilityM: 6800,
    uv: 1.2,
    usAqi: 38,
    cloudCover: 86,
    isDay: true,
    sunrise: '07:56',
    sunset: '15:58',
  },
  'tokyo-jp': {
    utcOffsetSeconds: 9 * 3600,
    localHour: 13,
    baseTemp: 12,
    high: 15,
    low: 6,
    code: 1,
    precipMmH: 0,
    windSpeed: 11,
    windGusts: 19,
    windDir: 65,
    humidity: 48,
    pressure: 1024,
    visibilityM: 20_000,
    uv: 4.5,
    usAqi: 31,
    cloudCover: 18,
    isDay: true,
    sunrise: '06:48',
    sunset: '16:33',
  },
  'reykjavik-is': {
    utcOffsetSeconds: 0,
    localHour: 22,
    baseTemp: 1,
    high: 3,
    low: -2,
    code: 95,
    precipMmH: 3.4,
    windSpeed: 31,
    windGusts: 52,
    windDir: 225,
    humidity: 88,
    pressure: 988,
    visibilityM: 4200,
    uv: 0,
    usAqi: 12,
    cloudCover: 96,
    isDay: false,
    sunrise: '11:20',
    sunset: '15:30',
    alert: {
      id: 'atlantic-gale',
      severity: 'watch',
      headline: 'North Atlantic Gust Watch',
      description:
        'Strong southwest gusts up to {amount} accompanied by squally showers and rapid pressure drop.',
      amount: { kind: 'speed', value: 52 },
      source: 'Yuzu Atmospheric Telemetry',
    },
  },
  'san-francisco-us': {
    utcOffsetSeconds: -8 * 3600,
    localHour: 16,
    baseTemp: 14,
    high: 16,
    low: 10,
    code: 2,
    precipMmH: 0,
    windSpeed: 19,
    windGusts: 29,
    windDir: 280,
    humidity: 66,
    pressure: 1019,
    visibilityM: 16_000,
    uv: 2.4,
    usAqi: 28,
    cloudCover: 38,
    isDay: true,
    sunrise: '07:24',
    sunset: '16:56',
  },
  'zurich-ch': {
    utcOffsetSeconds: 1 * 3600,
    localHour: 9,
    baseTemp: 3,
    high: 6,
    low: 0,
    code: 45,
    precipMmH: 0,
    windSpeed: 6,
    windGusts: 11,
    windDir: 45,
    humidity: 93,
    pressure: 1022,
    visibilityM: 1800,
    uv: 0.8,
    usAqi: 22,
    cloudCover: 78,
    isDay: true,
    sunrise: '08:13',
    sunset: '16:40',
  },
};

const pad2 = (n: number): string => String(Math.floor(n)).padStart(2, '0');

function addDaysIso(base: Date, days: number): string {
  const dt = new Date(base.getTime() + days * 86_400_000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** Synthesizes a rich, coherent spatial 5×5 radar & wind grid when offline or before API completes. */
export function synthesizeSpatialGrid(
  location: WeatherLocation,
  current: CurrentWeather,
): SpatialGrid {
  const rows = 5;
  const cols = 5;
  const spanLatDeg = 1.6;
  const spanLonDeg = 2.4;
  const cells: SpatialCell[] = [];
  const seed = Math.abs(Math.sin(location.latitude * 12.9898 + location.longitude * 78.233));

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const u = col / (cols - 1) - 0.5;
      const v = row / (rows - 1) - 0.5;
      const latitude = location.latitude - v * spanLatDeg;
      const longitude = location.longitude + u * spanLonDeg;
      const wave =
        Math.sin((u * 2.6 + seed * 4) * Math.PI * 0.5) *
        Math.cos((v * 2.4 - seed * 3) * Math.PI * 0.5);
      const precipBase = Math.max(0, current.precipitation * (0.85 + 0.75 * wave + 0.45 * -u));
      const futurePrecip = Array.from({ length: 7 }, (_, step) => {
        const shiftedU = u - step * 0.14;
        const shiftedWave = Math.sin((shiftedU * 2.8 + seed * 4) * Math.PI * 0.5 + v * 1.1);
        return Math.max(0, Number((current.precipitation * (0.75 + 0.9 * shiftedWave)).toFixed(2)));
      });
      const futureWindSpeed = Array.from({ length: 7 }, (_, step) =>
        Math.max(
          2,
          Math.round(current.windSpeed * (0.85 + 0.32 * Math.sin(u * 2 + v + step * 0.5))),
        ),
      );
      const futureWindDir = Array.from({ length: 7 }, (_, step) =>
        Math.round((current.windDirection + (u * 18 - v * 12) + step * 6 + 360) % 360),
      );
      cells.push({
        row,
        col,
        latitude,
        longitude,
        temperature: Number((current.temperature - v * 1.6 + u * 0.8).toFixed(1)),
        precipitation: Number(precipBase.toFixed(2)),
        windSpeed: futureWindSpeed[0] ?? current.windSpeed,
        windDirection: futureWindDir[0] ?? current.windDirection,
        cloudCover: Math.max(0, Math.min(100, Math.round(current.cloudCover + wave * 18))),
        futurePrecip,
        futureWindSpeed,
        futureWindDir,
      });
    }
  }
  return { rows, cols, spanLatDeg, spanLonDeg, cells };
}

/** Creates an instant, realistic fallback snapshot so the app paints richly before/without network. */
export function buildFallbackSnapshot(
  location: WeatherLocation,
  now = new Date(),
): WeatherSnapshot {
  const profile: SeedProfile = PROFILES[location.id] ?? {
    utcOffsetSeconds: Math.round(location.longitude / 15) * 3600,
    localHour: (now.getUTCHours() + Math.round(location.longitude / 15) + 24) % 24,
    baseTemp: Math.round(16 - Math.abs(location.latitude) * 0.22),
    high: Math.round(20 - Math.abs(location.latitude) * 0.22),
    low: Math.round(11 - Math.abs(location.latitude) * 0.22),
    code: 2,
    precipMmH: 0,
    windSpeed: 14,
    windGusts: 23,
    windDir: 210,
    humidity: 64,
    pressure: 1015,
    visibilityM: 14_000,
    uv: 3,
    usAqi: 26,
    cloudCover: 42,
    isDay: true,
    sunrise: '07:10',
    sunset: '17:45',
  };

  const todayIso = addDaysIso(now, 0);
  const localIsoTime = `${todayIso}T${pad2(profile.localHour)}:00`;
  const dewPoint = Number((profile.baseTemp - (100 - profile.humidity) / 5).toFixed(1));
  const current: CurrentWeather = {
    temperature: profile.baseTemp,
    apparentTemperature: Number(
      (profile.baseTemp + (profile.humidity > 85 ? 0.8 : -1.1)).toFixed(1),
    ),
    humidity: profile.humidity,
    dewPoint,
    isDay: profile.isDay,
    precipitation: profile.precipMmH,
    rain: profile.code >= 71 && profile.code <= 86 ? 0 : profile.precipMmH,
    snowfall: profile.code >= 71 && profile.code <= 86 ? profile.precipMmH * 0.7 : 0,
    weatherCode: profile.code,
    cloudCover: profile.cloudCover,
    pressureMsl: profile.pressure,
    pressureTrend:
      profile.pressure < 1008 ? 'falling' : profile.pressure > 1020 ? 'rising' : 'steady',
    windSpeed: profile.windSpeed,
    windDirection: profile.windDir,
    windGusts: profile.windGusts,
    visibilityMeters: profile.visibilityM,
    uvIndex: profile.uv,
    precipLast24h: Number((profile.precipMmH * 4.2).toFixed(1)),
    precipNext24h: Number((profile.precipMmH * 4.5).toFixed(1)),
  };

  const minutely: MinutelyPoint[] = Array.from({ length: 30 }, (_, idx) => {
    const wave = 0.76 + 0.28 * Math.sin(idx * 0.24 + 0.5) - idx * 0.008;
    const mmh = profile.precipMmH > 0 ? Math.max(0.15, profile.precipMmH * wave) : 0;
    return {
      offsetMin: idx * 2,
      precipitationMmH: Number(mmh.toFixed(2)),
      snowfallCmH: profile.code >= 71 && profile.code <= 86 ? Number((mmh * 0.7).toFixed(2)) : 0,
    };
  });

  const hourly: HourlyPoint[] = Array.from({ length: 24 }, (_, idx) => {
    const h = (profile.localHour + idx) % 24;
    const diurnal = Math.sin(((h - 5) / 24) * Math.PI * 2);
    const temp = Number(
      ((profile.high + profile.low) / 2 + ((profile.high - profile.low) / 2) * diurnal).toFixed(1),
    );
    const precipProb =
      profile.precipMmH > 0
        ? Math.max(25, Math.min(100, Math.round(78 + 22 * Math.cos(idx * 0.4))))
        : Math.max(0, Math.round(10 + 10 * Math.sin(idx * 0.5)));
    const mm =
      profile.precipMmH > 0
        ? Number(Math.max(0, profile.precipMmH * (0.45 + 0.65 * Math.cos(idx * 0.35))).toFixed(2))
        : 0;
    const dayOffset = profile.localHour + idx >= 24 ? 1 : 0;
    const isDay = h >= 7 && h <= 17;
    const wCode = precipProb < 35 && profile.precipMmH > 0 ? 3 : profile.code;
    const windSpeed = Math.max(
      3,
      Math.round(profile.windSpeed * (0.65 + 0.55 * Math.sin(idx * 0.45 + 0.7))),
    );
    return {
      time: `${addDaysIso(now, dayOffset)}T${pad2(h)}:00`,
      hour: h,
      temperature: idx === 0 ? profile.baseTemp : temp,
      apparentTemperature: idx === 0 ? current.apparentTemperature : temp - 0.5,
      precipitationProbability: precipProb,
      precipitationMm: mm,
      snowfallCm: wCode >= 71 && wCode <= 86 ? mm * 0.7 : 0,
      weatherCode: idx === 0 ? profile.code : wCode,
      cloudCover: profile.cloudCover,
      windSpeed: idx === 0 ? profile.windSpeed : windSpeed,
      windDirection: (profile.windDir + idx * 5) % 360,
      windGusts: idx === 0 ? profile.windGusts : Math.round(windSpeed * 1.65),
      uvIndex: isDay
        ? Math.max(0, Number((profile.uv * Math.sin(((h - 6) / 12) * Math.PI)).toFixed(1)))
        : 0,
      pressureMsl: profile.pressure,
      humidity: profile.humidity,
      isDay,
    };
  });

  const daily: DailyPoint[] = Array.from({ length: 10 }, (_, d) => {
    const date = addDaysIso(now, d);
    const drift = Math.sin(d * 0.75) * 2.2;
    const tempMax = Math.round(profile.high + drift);
    const tempMin = Math.round(profile.low + drift * 0.7);
    const prob =
      profile.precipMmH > 0
        ? Math.max(45, Math.min(100, Math.round(85 - d * 2 + 12 * Math.cos(d * 1.1))))
        : Math.max(5, Math.min(60, Math.round(15 + 22 * Math.sin(d * 0.9))));
    const precipSlots = Array.from({ length: 12 }, (_, s) => {
      if (prob < 30) return 0;
      const v = Math.max(0, Math.sin(s * 0.55 + d * 1.3) * (profile.precipMmH || 1.2));
      return Number(v.toFixed(2));
    });
    const windSlots = Array.from({ length: 12 }, (_, s) =>
      Math.max(
        2,
        Math.round(profile.windSpeed * (0.55 + 0.65 * Math.sin(s * 0.45 + d * 0.8 + 0.5))),
      ),
    );
    const gustSlots = windSlots.map((w, s) => Math.round(w * (1.45 + 0.25 * Math.cos(s + d))));
    const sum = Number(precipSlots.reduce((acc, v) => acc + v * 0.7, 0).toFixed(1));
    return {
      date,
      weatherCode: d === 0 ? profile.code : prob >= 55 ? profile.code : 2,
      tempMax,
      tempMin,
      sunrise: `${date}T${profile.sunrise}`,
      sunset: `${date}T${profile.sunset}`,
      daylightSeconds: 30_000,
      uvIndexMax: Math.max(1, Math.round(profile.uv + 1)),
      precipitationSum: sum,
      precipitationProbabilityMax: prob,
      windSpeedMax: Math.max(...windSlots),
      windGustsMax: Math.max(...gustSlots),
      windDirectionDominant: (profile.windDir + d * 11) % 360,
      precipSlots,
      windSlots,
      gustSlots,
    };
  });

  const airQuality: AirQuality = {
    usAqi: profile.usAqi,
    europeanAqi: Math.round(profile.usAqi * 0.75),
    yesterdayUsAqi: Math.max(5, profile.usAqi - 4),
    pm25: Number((profile.usAqi * 0.24).toFixed(1)),
    pm10: Number((profile.usAqi * 0.42).toFixed(1)),
    ozone: Math.round(42 + profile.uv * 6),
    no2: Number((6 + profile.usAqi * 0.18).toFixed(1)),
  };

  const normals = estimateSeasonalNormals(
    location.latitude,
    dayOfYearFromIso(todayIso),
    daily.map((day) => day.tempMax),
    daily.map((day) => day.tempMin),
  );

  return {
    location,
    source: 'fallback',
    fetchedAt: now.getTime(),
    utcOffsetSeconds: profile.utcOffsetSeconds,
    timezone: location.timezone ?? 'UTC',
    localIsoTime,
    current,
    minutely,
    hourly,
    ahead: hourly,
    daily,
    airQuality,
    spatial: synthesizeSpatialGrid(location, current),
    alerts: profile.alert ? [profile.alert] : [],
    seasonalAvgHigh: normals.high,
    seasonalAvgLow: normals.low,
  };
}
