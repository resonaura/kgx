/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type GradientStop,
} from '@kgx/ir';
import { Box, Row, Stack, Text } from '@kgx/ui';
import {
  assessAirQuality,
  assessUv,
  describeFeelsLike,
  describeVisibility,
  formatDistance,
  formatTemp,
} from './codes.js';
import { INK_MUTED, INK_PRIMARY, INK_SECONDARY, SpectrumBar, WeatherCard } from './card.js';
import type { TempUnit, WeatherSnapshot } from './types.js';

const UV_STOPS: readonly GradientStop[] = [
  { offset: 0, color: rgba(96, 224, 134) },
  { offset: 0.28, color: rgba(247, 214, 72) },
  { offset: 0.56, color: rgba(255, 148, 66) },
  { offset: 0.8, color: rgba(242, 74, 114) },
  { offset: 1, color: rgba(182, 92, 246) },
];

const AQI_STOPS: readonly GradientStop[] = [
  { offset: 0, color: rgba(74, 214, 232) },
  { offset: 0.22, color: rgba(104, 224, 138) },
  { offset: 0.48, color: rgba(248, 214, 74) },
  { offset: 0.74, color: rgba(255, 132, 68) },
  { offset: 1, color: rgba(226, 62, 92) },
];

export function UvIndexCard({
  snapshot,
}: {
  readonly snapshot: WeatherSnapshot;
}): React.ReactElement {
  const uv = Math.round(snapshot.current.uvIndex);
  const info = assessUv(uv);
  return (
    <WeatherCard
      id="uv-index"
      title="UV Index"
      glyph="uv"
      style={{ layout: { minHeight: px(136) } }}
    >
      <Stack justify="between" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <Stack gapPx={1}>
          <Text
            size={28}
            weight={500}
            style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
          >
            {String(uv)}
          </Text>
          <Text size={14} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
            {info.label}
          </Text>
        </Stack>
        <SpectrumBar ratio={info.ratio} stops={UV_STOPS} />
        <Text size={12} style={{ typography: { color: INK_SECONDARY } }}>
          {info.advice}
        </Text>
      </Stack>
    </WeatherCard>
  );
}

export function FeelsLikeCard({
  snapshot,
  unit,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly unit: TempUnit;
}): React.ReactElement {
  const { temperature, apparentTemperature, windSpeed, humidity } = snapshot.current;
  const dispTemp = unit === 'f' ? Math.round((temperature * 9) / 5 + 32) : Math.round(temperature);
  const dispFeels =
    unit === 'f' ? Math.round((apparentTemperature * 9) / 5 + 32) : Math.round(apparentTemperature);
  const delta = dispFeels - dispTemp;
  const absDelta = Math.abs(delta);
  const barRatio = Math.max(0.24, Math.min(1, absDelta / (unit === 'f' ? 28 : 16)));
  const colder = delta < 0;
  const warmer = delta > 0;
  const note =
    colder && windSpeed >= 10
      ? 'Wind is making it feel colder.'
      : warmer && humidity >= 65
        ? 'Humidity is making it feel warmer.'
        : describeFeelsLike(temperature, apparentTemperature);

  return (
    <WeatherCard
      id="feels-like"
      title="Feels Like"
      glyph="thermometer"
      style={{ layout: { minHeight: px(136) } }}
    >
      <Stack justify="between" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <Stack gapPx={2}>
          <Text
            size={30}
            weight={500}
            style={{ typography: { color: INK_PRIMARY, lineHeight: 1.02, tabularNums: true } }}
          >
            {formatTemp(apparentTemperature, unit)}
          </Text>
          <Text
            size={13.5}
            weight={600}
            style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}
          >
            {`Actual: ${formatTemp(temperature, unit)}`}
          </Text>
        </Stack>

        {delta !== 0 ? (
          <Row align="center" gapPx={0} style={{ layout: { width: pct(100), height: px(20) } }}>
            {colder && (
              <Box
                style={{
                  layout: {
                    padding: insets(2, 7),
                    height: px(19),
                    display: 'flex',
                    alignItems: 'center',
                    flexShrink: 0,
                  },
                  corners: corners(999, 'round'),
                  material: new SolidMaterial(rgba(42, 118, 255, 0.96)),
                }}
              >
                <Text
                  size={11}
                  weight={700}
                  style={{
                    typography: {
                      color: INK_PRIMARY,
                      tabularNums: true,
                      whiteSpace: 'nowrap',
                    },
                  }}
                >
                  {`↓${absDelta}°`}
                </Text>
              </Box>
            )}
            {warmer && (
              <Box
                style={{
                  layout: { width: px(2.5), height: px(13), flexShrink: 0 },
                  corners: corners(2, 'round'),
                  material: new SolidMaterial(rgba(255, 255, 255, 0.92)),
                }}
              />
            )}
            <Box
              style={{
                layout: {
                  flexGrow: 1,
                  height: px(5),
                  margin: insets(0, colder ? 4 : 0, 0, warmer ? 4 : 0),
                  display: 'flex',
                  direction: 'row',
                  justifyContent: colder ? 'start' : 'end',
                },
                corners: corners(999, 'round'),
                material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
              }}
            >
              <Box
                style={{
                  layout: { width: pct(Math.round(barRatio * 100)), height: pct(100) },
                  corners: corners(999, 'round'),
                  material: new GradientMaterial(
                    colder
                      ? [
                          { offset: 0, color: rgba(46, 128, 255) },
                          { offset: 1, color: rgba(24, 158, 255) },
                        ]
                      : [
                          { offset: 0, color: rgba(255, 168, 64) },
                          { offset: 1, color: rgba(255, 98, 62) },
                        ],
                    90,
                    'linear',
                  ),
                }}
              />
            </Box>
            {colder && (
              <Box
                style={{
                  layout: { width: px(2.5), height: px(13), flexShrink: 0 },
                  corners: corners(2, 'round'),
                  material: new SolidMaterial(rgba(255, 255, 255, 0.92)),
                }}
              />
            )}
            {warmer && (
              <Box
                style={{
                  layout: {
                    padding: insets(2, 7),
                    height: px(19),
                    display: 'flex',
                    alignItems: 'center',
                    flexShrink: 0,
                  },
                  corners: corners(999, 'round'),
                  material: new SolidMaterial(rgba(246, 112, 58, 0.96)),
                }}
              >
                <Text
                  size={11}
                  weight={700}
                  style={{
                    typography: {
                      color: INK_PRIMARY,
                      tabularNums: true,
                      whiteSpace: 'nowrap',
                    },
                  }}
                >
                  {`↑${absDelta}°`}
                </Text>
              </Box>
            )}
          </Row>
        ) : (
          <Box
            style={{
              layout: { width: pct(100), height: px(5) },
              corners: corners(999, 'round'),
              material: new SolidMaterial(rgba(255, 255, 255, 0.18)),
            }}
          />
        )}

        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {note}
        </Text>
      </Stack>
    </WeatherCard>
  );
}

export function PrecipTotalCard({
  snapshot,
}: {
  readonly snapshot: WeatherSnapshot;
}): React.ReactElement {
  const { precipLast24h, precipNext24h } = snapshot.current;
  return (
    <WeatherCard
      id="precipitation-24h"
      title="Precipitation"
      glyph="droplet"
      style={{ layout: { minHeight: px(136) } }}
    >
      <Stack justify="between" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <Stack gapPx={1}>
          <Text
            size={28}
            weight={500}
            style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
          >
            {`${Math.round(precipLast24h)} mm`}
          </Text>
          <Text size={14} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
            in last 24h
          </Text>
        </Stack>
        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {precipNext24h > 0.2
            ? `${Math.round(precipNext24h)} mm expected in next 24h.`
            : 'Dry conditions expected over the next 24h.'}
        </Text>
      </Stack>
    </WeatherCard>
  );
}

export function AirQualityCard({
  snapshot,
}: {
  readonly snapshot: WeatherSnapshot;
}): React.ReactElement {
  const { airQuality } = snapshot;
  const info = assessAirQuality(airQuality.usAqi, airQuality.yesterdayUsAqi);
  return (
    <WeatherCard
      id="air-quality"
      title="Air Quality"
      glyph="aqi"
      trailing={
        <Row gapPx={4}>
          {[`PM2.5 ${airQuality.pm25}`, `PM10 ${airQuality.pm10}`, `O₃ ${airQuality.ozone}`].map(
            (pill) => (
              <Box
                key={pill}
                style={{
                  layout: { padding: insets(2, 6) },
                  corners: corners(999, 'round'),
                  material: new SolidMaterial(rgba(255, 255, 255, 0.09)),
                }}
              >
                <Text
                  size={10}
                  weight={500}
                  style={{
                    typography: { color: INK_SECONDARY, tabularNums: true, whiteSpace: 'nowrap' },
                  }}
                >
                  {pill}
                </Text>
              </Box>
            ),
          )}
        </Row>
      }
    >
      <Stack justify="between" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <Row align="end" gapPx={8}>
          <Text
            size={26}
            weight={500}
            style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
          >
            {String(airQuality.usAqi)}
          </Text>
          <Text size={14} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
            {info.label}
          </Text>
        </Row>
        <SpectrumBar ratio={info.ratio} stops={AQI_STOPS} />
        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {info.advice}
        </Text>
      </Stack>
    </WeatherCard>
  );
}

export function VisibilityCard({
  snapshot,
  unit,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly unit: TempUnit;
}): React.ReactElement {
  return (
    <WeatherCard id="visibility" title="Visibility" glyph="eye">
      <Stack justify="between" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <Text
          size={28}
          weight={500}
          style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
        >
          {formatDistance(snapshot.current.visibilityMeters, unit)}
        </Text>
        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {describeVisibility(snapshot.current.visibilityMeters)}
        </Text>
      </Stack>
    </WeatherCard>
  );
}

export function HumidityCard({
  snapshot,
  unit,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly unit: TempUnit;
}): React.ReactElement {
  return (
    <WeatherCard id="humidity" title="Humidity" glyph="humidity">
      <Stack justify="between" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <Text
          size={28}
          weight={500}
          style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
        >
          {`${snapshot.current.humidity}%`}
        </Text>
        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {`The dew point is ${formatTemp(snapshot.current.dewPoint, unit)} right now.`}
        </Text>
      </Stack>
    </WeatherCard>
  );
}

/** Weather Advisory / Alert banner card or calm atmospheric summary when clear. */
export function AlertCard({
  snapshot,
}: {
  readonly snapshot: WeatherSnapshot;
}): React.ReactElement {
  const alert = snapshot.alerts[0];
  if (!alert) {
    const today = snapshot.daily[0];
    return (
      <WeatherCard
        id="weather-alert"
        title="Atmospheric Outlook"
        glyph="alert"
        style={{ layout: { minHeight: px(136) } }}
      >
        <Stack justify="between" gapPx={6} style={{ layout: { flexGrow: 1 } }}>
          <Stack gapPx={4}>
            <Text size={16} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
              No Severe Advisories
            </Text>
            <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
              {`Cloud cover ${snapshot.current.cloudCover}%, pressure ${snapshot.current.pressureMsl} hPa (${snapshot.current.pressureTrend}), peak UV ${Math.round(today?.uvIndexMax ?? snapshot.current.uvIndex)}.`}
            </Text>
          </Stack>
          <Text size={11} style={{ typography: { color: INK_MUTED } }}>
            Open-Meteo Continuous Forecast
          </Text>
        </Stack>
      </WeatherCard>
    );
  }

  const badgeColor =
    alert.severity === 'warning'
      ? rgba(255, 102, 92, 0.28)
      : alert.severity === 'watch'
        ? rgba(255, 186, 74, 0.26)
        : rgba(114, 210, 255, 0.24);
  const badgeText =
    alert.severity === 'warning'
      ? rgba(255, 180, 174)
      : alert.severity === 'watch'
        ? rgba(255, 222, 146)
        : rgba(176, 232, 255);

  return (
    <WeatherCard
      id="weather-alert"
      title="Weather Alert"
      glyph="alert"
      style={{ layout: { minHeight: px(136) } }}
      trailing={
        <Box
          style={{
            layout: { padding: insets(2, 8) },
            corners: corners(999, 'round'),
            material: new SolidMaterial(badgeColor),
          }}
        >
          <Text
            size={10}
            weight={700}
            style={{ typography: { color: badgeText, uppercase: true } }}
          >
            {alert.severity}
          </Text>
        </Box>
      }
    >
      <Stack justify="between" gapPx={6} style={{ layout: { flexGrow: 1 } }}>
        <Stack gapPx={5}>
          <Text size={17} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
            {alert.headline}
          </Text>
          <Text size={12.5} style={{ typography: { color: INK_SECONDARY, lineHeight: 1.4 } }}>
            {alert.description}
          </Text>
        </Stack>
        <Text size={11} style={{ typography: { color: INK_MUTED } }}>
          {alert.source}
        </Text>
      </Stack>
    </WeatherCard>
  );
}
