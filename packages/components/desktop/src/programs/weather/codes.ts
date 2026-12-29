/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CurrentWeather, TempUnit, WeatherGlyphKind, WeatherSceneKind } from './types.js';

export interface WmoDescriptor {
  readonly label: string;
  readonly short: string;
  readonly glyphDay: WeatherGlyphKind;
  readonly glyphNight: WeatherGlyphKind;
  readonly sceneDay: WeatherSceneKind;
  readonly sceneNight: WeatherSceneKind;
  readonly precipIntensity: number;
}

const WMO_TABLE: Readonly<Record<number, WmoDescriptor>> = {
  0: {
    label: 'skyClear',
    short: 'skyClear',
    glyphDay: 'sun',
    glyphNight: 'moon',
    sceneDay: 'clear-day',
    sceneNight: 'clear-night',
    precipIntensity: 0,
  },
  1: {
    label: 'Mostly Clear',
    short: 'skyClear',
    glyphDay: 'sun',
    glyphNight: 'moon',
    sceneDay: 'clear-day',
    sceneNight: 'clear-night',
    precipIntensity: 0,
  },
  2: {
    label: 'Partly Cloudy',
    short: 'Partly Cloudy',
    glyphDay: 'partly-day',
    glyphNight: 'partly-night',
    sceneDay: 'partly-cloudy-day',
    sceneNight: 'partly-cloudy-night',
    precipIntensity: 0,
  },
  3: {
    label: 'Overcast',
    short: 'Cloudy',
    glyphDay: 'cloud',
    glyphNight: 'cloud',
    sceneDay: 'overcast',
    sceneNight: 'overcast',
    precipIntensity: 0,
  },
  45: {
    label: 'Fog',
    short: 'Fog',
    glyphDay: 'fog',
    glyphNight: 'fog',
    sceneDay: 'fog',
    sceneNight: 'fog',
    precipIntensity: 0,
  },
  48: {
    label: 'Rime Fog',
    short: 'Fog',
    glyphDay: 'fog',
    glyphNight: 'fog',
    sceneDay: 'fog',
    sceneNight: 'fog',
    precipIntensity: 0,
  },
  51: {
    label: 'Light Drizzle',
    short: 'Drizzle',
    glyphDay: 'drizzle',
    glyphNight: 'drizzle',
    sceneDay: 'drizzle',
    sceneNight: 'drizzle',
    precipIntensity: 0.35,
  },
  53: {
    label: 'Drizzle',
    short: 'Drizzle',
    glyphDay: 'drizzle',
    glyphNight: 'drizzle',
    sceneDay: 'drizzle',
    sceneNight: 'drizzle',
    precipIntensity: 0.45,
  },
  55: {
    label: 'Dense Drizzle',
    short: 'Drizzle',
    glyphDay: 'drizzle',
    glyphNight: 'drizzle',
    sceneDay: 'rain',
    sceneNight: 'rain',
    precipIntensity: 0.6,
  },
  56: {
    label: 'Freezing Drizzle',
    short: 'Sleet',
    glyphDay: 'sleet',
    glyphNight: 'sleet',
    sceneDay: 'sleet',
    sceneNight: 'sleet',
    precipIntensity: 0.5,
  },
  57: {
    label: 'Heavy Freezing Drizzle',
    short: 'Sleet',
    glyphDay: 'sleet',
    glyphNight: 'sleet',
    sceneDay: 'sleet',
    sceneNight: 'sleet',
    precipIntensity: 0.7,
  },
  61: {
    label: 'Light Rain',
    short: 'Rain',
    glyphDay: 'rain',
    glyphNight: 'rain',
    sceneDay: 'rain',
    sceneNight: 'rain',
    precipIntensity: 0.65,
  },
  63: {
    label: 'Rain',
    short: 'Rain',
    glyphDay: 'rain',
    glyphNight: 'rain',
    sceneDay: 'rain',
    sceneNight: 'rain',
    precipIntensity: 0.82,
  },
  65: {
    label: 'Heavy Rain',
    short: 'Heavy Rain',
    glyphDay: 'heavy-rain',
    glyphNight: 'heavy-rain',
    sceneDay: 'heavy-rain',
    sceneNight: 'heavy-rain',
    precipIntensity: 1,
  },
  66: {
    label: 'Freezing Rain',
    short: 'Sleet',
    glyphDay: 'sleet',
    glyphNight: 'sleet',
    sceneDay: 'sleet',
    sceneNight: 'sleet',
    precipIntensity: 0.72,
  },
  67: {
    label: 'Heavy Freezing Rain',
    short: 'Sleet',
    glyphDay: 'sleet',
    glyphNight: 'sleet',
    sceneDay: 'sleet',
    sceneNight: 'sleet',
    precipIntensity: 0.9,
  },
  71: {
    label: 'Light Snow',
    short: 'Snow',
    glyphDay: 'snow',
    glyphNight: 'snow',
    sceneDay: 'snow',
    sceneNight: 'snow',
    precipIntensity: 0.55,
  },
  73: {
    label: 'Snow',
    short: 'Snow',
    glyphDay: 'snow',
    glyphNight: 'snow',
    sceneDay: 'snow',
    sceneNight: 'snow',
    precipIntensity: 0.8,
  },
  75: {
    label: 'Heavy Snow',
    short: 'Heavy Snow',
    glyphDay: 'snow',
    glyphNight: 'snow',
    sceneDay: 'snow',
    sceneNight: 'snow',
    precipIntensity: 1,
  },
  77: {
    label: 'Snow Grains',
    short: 'Snow',
    glyphDay: 'snow',
    glyphNight: 'snow',
    sceneDay: 'snow',
    sceneNight: 'snow',
    precipIntensity: 0.5,
  },
  80: {
    label: 'Rain Showers',
    short: 'Showers',
    glyphDay: 'rain',
    glyphNight: 'rain',
    sceneDay: 'rain',
    sceneNight: 'rain',
    precipIntensity: 0.72,
  },
  81: {
    label: 'Moderate Showers',
    short: 'Showers',
    glyphDay: 'rain',
    glyphNight: 'rain',
    sceneDay: 'rain',
    sceneNight: 'rain',
    precipIntensity: 0.86,
  },
  82: {
    label: 'Violent Showers',
    short: 'Downpour',
    glyphDay: 'heavy-rain',
    glyphNight: 'heavy-rain',
    sceneDay: 'heavy-rain',
    sceneNight: 'heavy-rain',
    precipIntensity: 1,
  },
  85: {
    label: 'Snow Showers',
    short: 'Snow',
    glyphDay: 'snow',
    glyphNight: 'snow',
    sceneDay: 'snow',
    sceneNight: 'snow',
    precipIntensity: 0.7,
  },
  86: {
    label: 'Heavy Snow Showers',
    short: 'Snow',
    glyphDay: 'snow',
    glyphNight: 'snow',
    sceneDay: 'snow',
    sceneNight: 'snow',
    precipIntensity: 0.95,
  },
  95: {
    label: 'Thunderstorm',
    short: 'Storm',
    glyphDay: 'storm',
    glyphNight: 'storm',
    sceneDay: 'thunderstorm',
    sceneNight: 'thunderstorm',
    precipIntensity: 0.95,
  },
  96: {
    label: 'Thunderstorm & Hail',
    short: 'Storm',
    glyphDay: 'storm',
    glyphNight: 'storm',
    sceneDay: 'thunderstorm',
    sceneNight: 'thunderstorm',
    precipIntensity: 1,
  },
  99: {
    label: 'Severe Thunderstorm',
    short: 'Storm',
    glyphDay: 'storm',
    glyphNight: 'storm',
    sceneDay: 'thunderstorm',
    sceneNight: 'thunderstorm',
    precipIntensity: 1,
  },
};

/** The codes of the World Meteorological Organization that have a name here. */
export const WMO_CODES: readonly number[] = Object.keys(WMO_TABLE).map(Number);

const FALLBACK_WMO: WmoDescriptor = WMO_TABLE[2]!;

export function describeWmo(code: number): WmoDescriptor {
  return WMO_TABLE[Math.round(code)] ?? FALLBACK_WMO;
}

export function glyphForWmo(code: number, isDay = true): WeatherGlyphKind {
  const info = describeWmo(code);
  return isDay ? info.glyphDay : info.glyphNight;
}

/** Resolves the live sky scene, upgrading clear/partly-cloudy skies near sunrise/sunset to `sunset`. */
export function resolveLiveScene(
  current: CurrentWeather,
  solarElevationDeg: number,
): WeatherSceneKind {
  const info = describeWmo(current.weatherCode);
  const base = current.isDay ? info.sceneDay : info.sceneNight;
  if (
    (base === 'clear-day' || base === 'partly-cloudy-day' || base === 'clear-night') &&
    solarElevationDeg > -5 &&
    solarElevationDeg < 11
  ) {
    return 'sunset';
  }
  return base;
}

export function isRainyScene(scene: WeatherSceneKind): boolean {
  return (
    scene === 'drizzle' ||
    scene === 'rain' ||
    scene === 'heavy-rain' ||
    scene === 'thunderstorm' ||
    scene === 'sleet'
  );
}

export function isSnowyScene(scene: WeatherSceneKind): boolean {
  return scene === 'snow' || scene === 'sleet';
}

export function convertTemp(celsius: number, unit: TempUnit): number {
  return unit === 'f' ? (celsius * 9) / 5 + 32 : celsius;
}

export function formatTemp(celsius: number, unit: TempUnit): string {
  return `${Math.round(convertTemp(celsius, unit))}°`;
}

export function formatDeltaTemp(deltaCelsius: number, unit: TempUnit): string {
  const delta = unit === 'f' ? (deltaCelsius * 9) / 5 : deltaCelsius;
  const rounded = Math.round(delta);
  return `${rounded >= 0 ? '+' : ''}${rounded}°`;
}

export function formatSpeed(kmh: number, unit: TempUnit): string {
  if (unit === 'f') return `${Math.round(kmh * 0.621371)} mph`;
  return `${Math.round(kmh)} km/h`;
}

export function formatSpeedNumber(kmh: number, unit: TempUnit): number {
  return Math.round(unit === 'f' ? kmh * 0.621371 : kmh);
}

export function speedUnitLabel(unit: TempUnit): string {
  return unit === 'f' ? 'mph' : 'km/h';
}

export function formatDistance(meters: number, unit: TempUnit): string {
  const km = Math.max(0.2, meters / 1000);
  if (unit === 'f') {
    const mi = km * 0.621371;
    return `${mi >= 10 ? Math.round(mi) : mi.toFixed(1)} mi`;
  }
  return `${km >= 10 ? Math.round(km) : km.toFixed(1)} km`;
}

const COMPASS_POINTS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

export function compassDirection(degrees: number): string {
  const normalized = ((degrees % 360) + 360) % 360;
  return COMPASS_POINTS[Math.round(normalized / 22.5) % 16] ?? 'N';
}

export interface ScaleAssessment {
  readonly label: string;
  readonly advice: string;
  /** Normalized position 0..1 on the indicator spectrum. */
  readonly ratio: number;
}

export function assessUv(uv: number): ScaleAssessment {
  const clamped = Math.max(0, Math.min(12, uv));
  const ratio = clamped / 11;
  if (clamped < 3) return { label: 'Low', advice: 'Low for the rest of the day.', ratio };
  if (clamped < 6) return { label: 'Moderate', advice: 'Seek shade during midday hours.', ratio };
  if (clamped < 8) return { label: 'High', advice: 'Protection advised when outdoors.', ratio };
  if (clamped < 11) return { label: 'Very High', advice: 'Extra sun protection required.', ratio };
  return { label: 'Extreme', advice: 'Avoid direct midday sun exposure.', ratio: 1 };
}

export function assessAirQuality(usAqi: number, yesterday: number | null): ScaleAssessment {
  const clamped = Math.max(0, Math.min(300, usAqi));
  const ratio = Math.min(1, clamped / 220);
  const deltaText =
    yesterday === null
      ? ''
      : clamped > yesterday + 5
        ? ' Higher than yesterday at this time.'
        : clamped < yesterday - 5
          ? ' Cleaner than yesterday at this time.'
          : ' Similar to yesterday at this time.';
  if (clamped <= 50) {
    return {
      label: 'Good',
      advice: `Air quality is clean with low health risk.${deltaText}`,
      ratio,
    };
  }
  if (clamped <= 100) {
    return {
      label: 'Moderate',
      advice: `Acceptable air quality for most people.${deltaText}`,
      ratio,
    };
  }
  if (clamped <= 150) {
    return {
      label: 'Sensitive',
      advice: `Sensitive groups should reduce prolonged outdoor exertion.${deltaText}`,
      ratio,
    };
  }
  if (clamped <= 200) {
    return {
      label: 'Unhealthy',
      advice: `Everyone may begin to experience air-quality effects.${deltaText}`,
      ratio,
    };
  }
  return {
    label: 'Very Unhealthy',
    advice: `Limit outdoor activity and keep windows closed.${deltaText}`,
    ratio: 1,
  };
}

export function describeFeelsLike(actualC: number, feelsC: number): string {
  const diff = feelsC - actualC;
  if (diff >= 1.2) return 'It feels warmer than the actual temperature.';
  if (diff <= -1.2) return 'Wind and moisture make it feel colder.';
  return 'Similar to the actual temperature.';
}

export function describeVisibility(meters: number): string {
  if (meters >= 16_000) return 'Perfectly clear view across the horizon.';
  if (meters >= 9_000) return 'Good visibility with minimal haze.';
  if (meters >= 4_000) return 'Light haze is affecting visibility.';
  if (meters >= 1_500) return 'Mist and precipitation reduce visibility.';
  return 'Dense fog or heavy precipitation ahead.';
}

/**
 * Estimates realistic seasonal high/low normals (°C) by blending a latitude baseline with the
 * local 10-day synoptic mean so coastal/maritime cities (e.g. Vancouver, Reykjavik, London)
 * never report unrealistic continental extremes.
 */
export function estimateSeasonalNormals(
  latitude: number,
  dayOfYear: number,
  observedHighs?: readonly number[],
  observedLows?: readonly number[],
): { readonly high: number; readonly low: number } {
  const absLat = Math.min(72, Math.abs(latitude));
  const phase = latitude >= 0 ? dayOfYear - 202 : dayOfYear - 20;
  const seasonCos = Math.cos((2 * Math.PI * phase) / 365.25);
  const annualMean = 27 - absLat * 0.4;
  const seasonalAmp = 2.4 + absLat * 0.16;
  const modelMean = annualMean + seasonalAmp * seasonCos;
  const modelHigh = modelMean + 3.6;
  const modelLow = modelMean - 3.4;

  if (observedHighs && observedHighs.length > 0 && observedLows && observedLows.length > 0) {
    const avgObsHigh = observedHighs.reduce((a, b) => a + b, 0) / observedHighs.length;
    const avgObsLow = observedLows.reduce((a, b) => a + b, 0) / observedLows.length;
    // Weight 75% toward multi-day synoptic baseline + 25% toward latitude climatology.
    return {
      high: Math.round(avgObsHigh * 0.75 + modelHigh * 0.25),
      low: Math.round(avgObsLow * 0.75 + modelLow * 0.25),
    };
  }
  return { high: Math.round(modelHigh), low: Math.round(modelLow) };
}
