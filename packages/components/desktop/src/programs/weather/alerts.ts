/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TimeLocale } from '../../locale/state.js';
import { formatMeasurement, formatRain } from '../../locale/system.js';
import type { AirQuality, CurrentWeather, DailyPoint, WeatherAlert } from './types.js';

/** Derives actionable meteorological advisories from live Open-Meteo telemetry. */
export function deriveWeatherAlerts(
  current: CurrentWeather,
  daily: readonly DailyPoint[],
  aqi: AirQuality,
): readonly WeatherAlert[] {
  const alerts: WeatherAlert[] = [];
  const today = daily[0];
  if (current.weatherCode >= 95) {
    alerts.push({
      id: 'thunderstorm-active',
      severity: 'warning',
      headline: 'Thunderstorm Activity',
      description:
        'Active electrical storm cells detected nearby with heavy downpours and gusty outflow winds.',
      source: 'Open-Meteo Live Telemetry',
    });
  } else if (current.precipNext24h >= 22 || current.precipitation >= 5.5) {
    alerts.push({
      id: 'heavy-rain',
      severity: 'watch',
      headline: 'Heavy Rainfall Watch',
      description:
        'Up to {amount} of rainfall expected over the next 24 hours. Expect slick roads and pooling.',
      amount: { kind: 'rain', value: current.precipNext24h },
      source: 'Open-Meteo Live Telemetry',
    });
  }
  if (current.windGusts >= 55 || (today?.windGustsMax ?? 0) >= 65) {
    const peak = Math.max(current.windGusts, today?.windGustsMax ?? 0);
    alerts.push({
      id: 'wind-advisory',
      severity: peak >= 75 ? 'warning' : 'advisory',
      headline: 'Strong Wind Advisory',
      description: 'Gusts reaching {amount} expected. Secure loose outdoor objects.',
      amount: { kind: 'speed', value: peak },
      source: 'Open-Meteo Live Telemetry',
    });
  }
  if (current.snowfall >= 1.5 || (current.weatherCode >= 73 && current.weatherCode <= 86)) {
    alerts.push({
      id: 'winter-snow',
      severity: 'advisory',
      headline: 'Winter Snow Advisory',
      description:
        'Accumulating snowfall and reduced traction possible through the next several hours.',
      source: 'Open-Meteo Live Telemetry',
    });
  }
  if (aqi.usAqi >= 101) {
    alerts.push({
      id: 'air-quality',
      severity: aqi.usAqi >= 151 ? 'warning' : 'advisory',
      headline: 'Air Quality Advisory',
      description: 'US AQI is {aqi} (PM2.5 {dust} µg/m³). Limit prolonged outdoor exertion.',
      values: { aqi: Math.round(aqi.usAqi), dust: aqi.pm25.toFixed(1) },
      source: 'Open-Meteo Air Quality',
    });
  }
  if (current.visibilityMeters < 1000) {
    alerts.push({
      id: 'dense-fog',
      severity: 'advisory',
      headline: 'Dense Fog Advisory',
      description: 'Visibility has dropped below {amount}. Use caution when travelling.',
      amount: { kind: 'distance', value: Math.max(100, current.visibilityMeters) / 1000 },
      source: 'Open-Meteo Live Telemetry',
    });
  }
  return alerts;
}

/** What an alert says, with its amount in the units of the region. */
export function describeAlert(
  alert: WeatherAlert,
  system: TimeLocale,
  localize: (value: string) => string = (value) => value,
): string {
  const { amount } = alert;
  const description = localize(alert.description).replace(/\{(\w+)\}/g, (all, name: string) =>
    String(alert.values?.[name] ?? all),
  );
  if (!amount) return description;
  const text =
    amount.kind === 'rain'
      ? formatRain(system, amount.value)
      : formatMeasurement(system, amount.value, amount.kind, amount.kind === 'speed' ? 0 : 1);
  return description.replace('{amount}', text);
}
