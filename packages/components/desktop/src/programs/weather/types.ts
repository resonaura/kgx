/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Primary visual sky regime driven by live WMO telemetry or manual atmosphere preview. */
export type WeatherSceneKind =
  | 'clear-day'
  | 'clear-night'
  | 'sunset'
  | 'partly-cloudy-day'
  | 'partly-cloudy-night'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy-rain'
  | 'thunderstorm'
  | 'snow'
  | 'sleet';

export type AtmosphereOverride = 'live' | WeatherSceneKind;
export type WeatherMode = 'temperature' | 'precipitation' | 'wind';
export type MapLayerKind = 'radar' | 'wind' | 'temperature';
export type TempUnit = 'c' | 'f';

export type WeatherGlyphKind =
  | 'sun'
  | 'moon'
  | 'partly-day'
  | 'partly-night'
  | 'cloud'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy-rain'
  | 'storm'
  | 'snow'
  | 'sleet';

export interface WeatherLocation {
  readonly id: string;
  readonly name: string;
  readonly region: string;
  readonly country: string;
  readonly countryCode: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation?: number;
  readonly timezone?: string;
  readonly isHome?: boolean;
}

export interface CurrentWeather {
  readonly temperature: number;
  readonly apparentTemperature: number;
  readonly humidity: number;
  readonly dewPoint: number;
  readonly isDay: boolean;
  readonly precipitation: number;
  readonly rain: number;
  readonly snowfall: number;
  readonly weatherCode: number;
  readonly cloudCover: number;
  readonly pressureMsl: number;
  readonly pressureTrend: 'rising' | 'steady' | 'falling';
  readonly windSpeed: number;
  readonly windDirection: number;
  readonly windGusts: number;
  readonly visibilityMeters: number;
  readonly uvIndex: number;
  readonly precipLast24h: number;
  readonly precipNext24h: number;
}

export interface MinutelyPoint {
  /** Minutes from now (0..58 in 2-minute steps). */
  readonly offsetMin: number;
  readonly precipitationMmH: number;
  readonly snowfallCmH: number;
}

export interface HourlyPoint {
  /** ISO local date-time string from Open-Meteo (e.g. `2026-12-24T21:00`). */
  readonly time: string;
  readonly hour: number;
  readonly temperature: number;
  readonly apparentTemperature: number;
  readonly precipitationProbability: number;
  readonly precipitationMm: number;
  readonly snowfallCm: number;
  readonly weatherCode: number;
  readonly cloudCover: number;
  readonly windSpeed: number;
  readonly windDirection: number;
  readonly windGusts: number;
  readonly uvIndex: number;
  readonly pressureMsl: number;
  readonly humidity: number;
  readonly isDay: boolean;
}

export interface DailyPoint {
  readonly date: string;
  readonly weatherCode: number;
  readonly tempMax: number;
  readonly tempMin: number;
  readonly sunrise: string;
  readonly sunset: string;
  readonly daylightSeconds: number;
  readonly uvIndexMax: number;
  readonly precipitationSum: number;
  readonly precipitationProbabilityMax: number;
  readonly windSpeedMax: number;
  readonly windGustsMax: number;
  readonly windDirectionDominant: number;
  /** 12 two-hour precipitation slices (mm/h) for the precipitation 10-day mode. */
  readonly precipSlots: readonly number[];
  /** 12 two-hour wind speed slices (km/h) for the wind 10-day sparkline. */
  readonly windSlots: readonly number[];
  /** 12 two-hour wind gust slices (km/h) for the wind 10-day upper band. */
  readonly gustSlots: readonly number[];
}

export interface AirQuality {
  readonly usAqi: number;
  readonly europeanAqi: number;
  readonly yesterdayUsAqi: number | null;
  readonly pm25: number;
  readonly pm10: number;
  readonly ozone: number;
  readonly no2: number;
}

export interface SpatialCell {
  readonly row: number;
  readonly col: number;
  readonly latitude: number;
  readonly longitude: number;
  readonly temperature: number;
  readonly precipitation: number;
  readonly windSpeed: number;
  readonly windDirection: number;
  readonly cloudCover: number;
  /** Future precipitation frames (+0h, +2h, +4h, +6h, +8h, +10h, +12h). */
  readonly futurePrecip: readonly number[];
  readonly futureWindSpeed: readonly number[];
  readonly futureWindDir: readonly number[];
}

export interface SpatialGrid {
  readonly rows: number;
  readonly cols: number;
  readonly spanLatDeg: number;
  readonly spanLonDeg: number;
  readonly cells: readonly SpatialCell[];
}

export interface WeatherAlert {
  readonly id: string;
  readonly severity: 'advisory' | 'watch' | 'warning';
  readonly headline: string;
  /** May hold `{amount}`, which is written in the units of the person when it is shown. */
  readonly description: string;
  readonly amount?: {
    readonly kind: 'rain' | 'speed' | 'distance';
    /** In millimetres, kilometres per hour or kilometres. */
    readonly value: number;
  };
  /** The numbers that no region writes in units of its own. */
  readonly values?: Readonly<Record<string, string | number>>;
  readonly source: string;
}

export interface SkyStarPoint {
  readonly u: number;
  readonly v: number;
  readonly r: number;
  readonly brightness: number;
  readonly phase: number;
  readonly freq: number;
  readonly tint: 'cool' | 'white' | 'warm';
  readonly halo: boolean;
}

export interface SkyShootingStar {
  active: boolean;
  u: number;
  v: number;
  vu: number;
  vv: number;
  age: number;
  cooldown: number;
}

export interface SkyLightningBolt {
  readonly segments: readonly (readonly [number, number])[];
  age: number;
  readonly duration: number;
}

export interface WeatherSnapshot {
  readonly location: WeatherLocation;
  readonly source: 'live' | 'fallback';
  readonly fetchedAt: number;
  readonly utcOffsetSeconds: number;
  readonly timezone: string;
  readonly localIsoTime: string;
  readonly current: CurrentWeather;
  readonly minutely: readonly MinutelyPoint[];
  /** The next 24 hours. */
  readonly hourly: readonly HourlyPoint[];
  /** Every hour of all the days of the forecast. */
  readonly ahead: readonly HourlyPoint[];
  readonly daily: readonly DailyPoint[];
  readonly airQuality: AirQuality;
  readonly spatial: SpatialGrid;
  /** False where the land around was not asked for, and is guessed from the place itself. */
  readonly mapped?: boolean;
  readonly alerts: readonly WeatherAlert[];
  readonly seasonalAvgHigh: number;
  readonly seasonalAvgLow: number;
}

/** Bounds of a rendered WeatherCard in scroll-content coordinates for 60fps rain-bounce physics. */
export interface CardCollisionRect {
  readonly id: string;
  readonly x: number;
  readonly contentY: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

export interface WeatherDataPort {
  readonly fetchForecast: (
    location: WeatherLocation,
    signal?: AbortSignal,
    /** The land around the place too. It costs as much as 25 forecasts. */
    around?: boolean,
  ) => Promise<WeatherSnapshot>;
  readonly searchLocations: (
    query: string,
    signal?: AbortSignal,
  ) => Promise<readonly WeatherLocation[]>;
}
