/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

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
      description: `Up to ${Math.round(current.precipNext24h)} mm of rainfall expected over the next 24 hours. Expect slick roads and pooling.`,
      source: 'Open-Meteo Live Telemetry',
    });
  }
  if (current.windGusts >= 55 || (today?.windGustsMax ?? 0) >= 65) {
    const peak = Math.max(current.windGusts, today?.windGustsMax ?? 0);
    alerts.push({
      id: 'wind-advisory',
      severity: peak >= 75 ? 'warning' : 'advisory',
      headline: 'Strong Wind Advisory',
      description: `Gusts reaching ${Math.round(peak)} km/h expected. Secure loose outdoor objects.`,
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
      description: `US AQI is ${Math.round(aqi.usAqi)} (PM2.5 ${aqi.pm25.toFixed(1)} µg/m³). Limit prolonged outdoor exertion.`,
      source: 'Open-Meteo Air Quality',
    });
  }
  if (current.visibilityMeters < 1000) {
    alerts.push({
      id: 'dense-fog',
      severity: 'advisory',
      headline: 'Dense Fog Advisory',
      description: `Visibility has dropped below ${Math.max(100, Math.round(current.visibilityMeters))} m. Use caution when travelling.`,
      source: 'Open-Meteo Live Telemetry',
    });
  }
  return alerts;
}
