/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  AppearanceMode,
  SolarLocation,
  SolarPhase,
  SolarSchedule,
  SolarState,
} from './types.js';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const MINUTES_PER_DAY = 1440;
/** Standard NOAA zenith angle for sunrise/sunset (accounts for refraction & solar radius). */
const SUNRISE_ZENITH_DEG = 90.833;

export const DEFAULT_SOLAR_SCHEDULE: SolarSchedule = {
  mode: 'solar',
  sunriseHour: 7,
  sunsetHour: 19,
  previewMinutes: null,
};

/** Built-in world cities for quick solar location selection in System Settings. */
export const SOLAR_LOCATION_PRESETS: readonly (SolarLocation & { readonly id: string })[] = [
  { id: 'kyiv', label: 'Kyiv', latitude: 50.45, longitude: 30.52 },
  { id: 'london', label: 'London', latitude: 51.51, longitude: -0.13 },
  { id: 'berlin', label: 'Berlin', latitude: 52.52, longitude: 13.4 },
  { id: 'new-york', label: 'New York', latitude: 40.71, longitude: -74.01 },
  { id: 'cupertino', label: 'Cupertino', latitude: 37.32, longitude: -122.03 },
  { id: 'tokyo', label: 'Tokyo', latitude: 35.68, longitude: 139.69 },
  { id: 'sydney', label: 'Sydney', latitude: -33.87, longitude: 151.21 },
  { id: 'reykjavik', label: 'Reykjavik', latitude: 64.15, longitude: -21.94 },
];

const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Estimates a sensible temperate solar location from the host timezone offset when none is set. */
export function estimateLocationFromTimezone(date: Date = new Date()): SolarLocation {
  const tzOffsetHours = -date.getTimezoneOffset() / 60;
  return {
    latitude: 48,
    longitude: clamp(tzOffsetHours * 15, -180, 180),
    label: 'Automatic (Time Zone)',
  };
}

function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 1);
  return Math.floor((date.getTime() - start.getTime()) / 86_400_000) + 1;
}

interface AstronomicalSolar {
  readonly sunriseMinutes: number;
  readonly sunsetMinutes: number;
  readonly elevationDeg: number;
}

/**
 * NOAA simplified solar equations: computes sunrise, sunset (local minutes since midnight),
 * and solar elevation angle at `minutes` for the given date and geographic coordinates.
 */
function computeAstronomicalSolar(
  date: Date,
  minutes: number,
  latitude: number,
  longitude: number,
  explicitUtcOffsetMinutes?: number,
): AstronomicalSolar {
  const lat = clamp(latitude, -89.5, 89.5);
  const lon = clamp(longitude, -180, 180);
  const doy = dayOfYear(date);
  const hostTzOffset = -date.getTimezoneOffset();
  const solarMeridianOffset = Math.round(lon / 15) * 60;
  // Use host civil timezone (preserving DST) when coordinates match the host region;
  // for remote cities/tests on another meridian, evaluate in that location's solar timezone.
  const tzOffsetMinutes =
    explicitUtcOffsetMinutes ??
    (Math.abs(hostTzOffset - lon * 4) <= 180 ? hostTzOffset : solarMeridianOffset);

  // Fractional year in radians (NOAA Eq. 1)
  const gamma = ((2 * Math.PI) / 365) * (doy - 1 + (minutes / 60 - 12) / 24);

  // Equation of time in minutes
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination angle in radians
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = lat * DEG;
  const cosHa =
    Math.cos(SUNRISE_ZENITH_DEG * DEG) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);

  // Solar noon in local minutes
  const solarNoon = 720 - 4 * lon - eqTime + tzOffsetMinutes;

  let sunriseMinutes: number;
  let sunsetMinutes: number;
  if (cosHa <= -1) {
    // Polar day (midnight sun)
    sunriseMinutes = 0;
    sunsetMinutes = MINUTES_PER_DAY;
  } else if (cosHa >= 1) {
    // Polar night
    sunriseMinutes = MINUTES_PER_DAY / 2;
    sunsetMinutes = MINUTES_PER_DAY / 2;
  } else {
    const haDeg = Math.acos(cosHa) * RAD;
    sunriseMinutes = clamp(solarNoon - 4 * haDeg, 0, MINUTES_PER_DAY);
    sunsetMinutes = clamp(solarNoon + 4 * haDeg, 0, MINUTES_PER_DAY);
  }

  // Instantaneous solar elevation at `minutes`
  const trueSolarMinutes =
    (minutes + eqTime + 4 * lon - tzOffsetMinutes + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hourAngleDeg = trueSolarMinutes / 4 - 180;
  const sinElev = clamp(
    Math.sin(latRad) * Math.sin(decl) +
      Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngleDeg * DEG),
    -1,
    1,
  );
  const elevationDeg = Math.asin(sinElev) * RAD;

  return { sunriseMinutes, sunsetMinutes, elevationDeg };
}

function phaseOf(
  minutes: number,
  sunrise: number,
  sunset: number,
  elevationDeg: number,
): SolarPhase {
  if (sunset <= sunrise) return elevationDeg > 0 ? 'day' : 'night';
  const dawnStart = sunrise - 42;
  const morningEnd = sunrise + 95;
  const goldenStart = sunset - 75;
  const duskEnd = sunset + 45;
  if (minutes < dawnStart || minutes >= duskEnd) return 'night';
  if (minutes < sunrise - 12) return 'dawn';
  if (minutes < sunrise + 28) return 'sunrise';
  if (minutes < morningEnd) return 'morning';
  if (minutes < goldenStart) return 'day';
  if (minutes < sunset - 14) return 'golden';
  if (minutes < sunset + 18) return 'sunset';
  return 'dusk';
}

function nextTransition(date: Date, minutes: number, sunrise: number, sunset: number): Date {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  if (sunset <= sunrise) {
    return new Date(midnight.getTime() + MINUTES_PER_DAY * 60_000);
  }
  if (minutes < sunrise) {
    return new Date(midnight.getTime() + Math.ceil(sunrise) * 60_000);
  }
  if (minutes < sunset) {
    return new Date(midnight.getTime() + Math.ceil(sunset) * 60_000);
  }
  return new Date(midnight.getTime() + (MINUTES_PER_DAY + Math.ceil(sunrise)) * 60_000);
}

/** Computes the complete solar state (sunrise, sunset, elevation, daylight, warmth, phase). */
export function computeSolarState(
  date: Date = new Date(),
  schedule: SolarSchedule = DEFAULT_SOLAR_SCHEDULE,
): SolarState {
  const clockMinutes = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  const minutes =
    typeof schedule.previewMinutes === 'number' && Number.isFinite(schedule.previewMinutes)
      ? ((schedule.previewMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
      : clockMinutes;

  let sunriseMinutes: number;
  let sunsetMinutes: number;
  let elevationDeg: number;

  if (schedule.mode === 'custom') {
    sunriseMinutes = clamp(schedule.sunriseHour * 60, 0, MINUTES_PER_DAY);
    sunsetMinutes = clamp(schedule.sunsetHour * 60, sunriseMinutes, MINUTES_PER_DAY);
    const span = Math.max(1, sunsetMinutes - sunriseMinutes);
    const noon = (sunriseMinutes + sunsetMinutes) / 2;
    if (minutes >= sunriseMinutes && minutes <= sunsetMinutes) {
      const progress = (minutes - sunriseMinutes) / span;
      elevationDeg = Math.sin(progress * Math.PI) * 55;
    } else {
      const dist = Math.min(Math.abs(minutes - noon), MINUTES_PER_DAY - Math.abs(minutes - noon));
      const nightProgress = clamp(
        (dist - span / 2) / Math.max(1, (MINUTES_PER_DAY - span) / 2),
        0,
        1,
      );
      elevationDeg = -nightProgress * 45;
    }
  } else {
    const loc = schedule.location ?? estimateLocationFromTimezone(date);
    const astro = computeAstronomicalSolar(
      date,
      minutes,
      loc.latitude,
      loc.longitude,
      loc.utcOffsetMinutes,
    );
    sunriseMinutes = astro.sunriseMinutes;
    sunsetMinutes = astro.sunsetMinutes;
    elevationDeg = astro.elevationDeg;
  }

  const isDark = minutes < sunriseMinutes || minutes >= sunsetMinutes;
  // Smooth twilight ramp across ~70 minutes centered near sunrise/sunset
  const daylight =
    sunsetMinutes <= sunriseMinutes
      ? elevationDeg > 0
        ? 1
        : 0
      : Math.min(
          smoothstep(sunriseMinutes - 38, sunriseMinutes + 36, minutes),
          1 - smoothstep(sunsetMinutes - 36, sunsetMinutes + 38, minutes),
        );

  // Golden hour & twilight warmth peaks near sunrise and sunset
  const sunriseWarmth = Math.exp(-(((minutes - sunriseMinutes) / 48) ** 2));
  const sunsetWarmth = Math.exp(-(((minutes - sunsetMinutes) / 52) ** 2));
  const warmth = clamp(Math.max(sunriseWarmth, sunsetWarmth), 0, 1);

  return {
    date,
    minutes,
    sunriseMinutes,
    sunsetMinutes,
    elevationDeg,
    daylight,
    warmth,
    phase: phaseOf(minutes, sunriseMinutes, sunsetMinutes, elevationDeg),
    isDark,
    nextTransitionAt: nextTransition(date, minutes, sunriseMinutes, sunsetMinutes),
  };
}

/**
 * Maps local solar time onto a normalized 24h solar-keyframe phase:
 * `0.0` = solar midnight, `0.25` = sunrise, `0.5` = solar noon, `0.75` = sunset, `1.0` = midnight.
 */
export function solarKeyframePhase(solar: SolarState): number {
  const { minutes, sunriseMinutes, sunsetMinutes } = solar;
  if (sunsetMinutes <= sunriseMinutes) return solar.isDark ? 0 : 0.5;
  if (minutes >= sunriseMinutes && minutes <= sunsetMinutes) {
    return 0.25 + 0.5 * ((minutes - sunriseMinutes) / Math.max(1, sunsetMinutes - sunriseMinutes));
  }
  const nightTotal = MINUTES_PER_DAY - (sunsetMinutes - sunriseMinutes);
  const sinceSunset =
    minutes >= sunsetMinutes ? minutes - sunsetMinutes : MINUTES_PER_DAY - sunsetMinutes + minutes;
  return (0.75 + 0.5 * (sinceSunset / Math.max(1, nightTotal))) % 1;
}

/** Resolves system Light/Dark appearance given the user's AppearanceMode and current SolarState. */
export function resolveAppearanceMode(mode: AppearanceMode, solar: SolarState): 'light' | 'dark' {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return solar.isDark ? 'dark' : 'light';
}

/** Formats minutes since midnight (`0..1440`) as `HH:MM`. */
export function formatSolarMinutes(minutes: number): string {
  const normalized = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const SOLAR_PHASE_LABELS: Readonly<Record<SolarPhase, string>> = {
  night: 'Night',
  dawn: 'Dawn',
  sunrise: 'Sunrise',
  morning: 'Morning',
  day: 'Daylight',
  golden: 'Golden Hour',
  sunset: 'Sunset',
  dusk: 'Dusk',
};
