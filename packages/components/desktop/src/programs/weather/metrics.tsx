/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, formatRain } from '../../locale/system.js';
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
import { INK_PRIMARY, INK_SECONDARY, SpectrumBar, WeatherCard } from './card.js';
import type { TempUnit, WeatherSnapshot } from './types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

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
  const localize = useLocalize();
  const t = useTranslation();
  const uv = Math.round(snapshot.current.uvIndex);
  const info = assessUv(uv);
  return (
    <WeatherCard
      id="uv-index"
      title={t('UV Index')}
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
            {localize(`UV ${info.label}`)}
          </Text>
        </Stack>
        <SpectrumBar ratio={info.ratio} stops={UV_STOPS} />
        <Text size={12} style={{ typography: { color: INK_SECONDARY } }}>
          {info.advice
            .split(/(?<=\.) /)
            .map(localize)
            .join(' ')}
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
  const t = useTranslation();
  const localize = useLocalize();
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
      ? t('Wind is making it feel colder.')
      : warmer && humidity >= 65
        ? t('Humidity is making it feel warmer.')
        : localize(describeFeelsLike(temperature, apparentTemperature));

  return (
    <WeatherCard
      id="feels-like"
      title={t('Feels Like')}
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
            {t('Actual: {temperature}', { temperature: formatTemp(temperature, unit) })}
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
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { precipLast24h, precipNext24h } = snapshot.current;
  return (
    <WeatherCard
      id="precipitation-24h"
      title={t('Precipitation')}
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
            {formatRain(system, precipLast24h)}
          </Text>
          <Text size={14} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
            {t('in last 24h')}
          </Text>
        </Stack>
        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {precipNext24h > 0.2
            ? t('{amount} expected in next 24h.', { amount: formatRain(system, precipNext24h) })
            : t('Dry conditions expected over the next 24h.')}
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
  const localize = useLocalize();
  const t = useTranslation();
  const { airQuality } = snapshot;
  const info = assessAirQuality(airQuality.usAqi, airQuality.yesterdayUsAqi);
  return (
    <WeatherCard
      id="air-quality"
      title={t('Air Quality')}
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
            {localize(info.label === 'Moderate' ? 'Air Moderate' : info.label)}
          </Text>
        </Row>
        <SpectrumBar ratio={info.ratio} stops={AQI_STOPS} />
        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {info.advice
            .split(/(?<=\.) /)
            .map(localize)
            .join(' ')}
        </Text>
      </Stack>
    </WeatherCard>
  );
}

export function VisibilityCard({
  snapshot,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly unit: TempUnit;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const systemUnits = useSystemTimeLocale();
  const windUnit = systemUnits.measurementSystem === 'metric' ? 'c' : 'f';

  return (
    <WeatherCard id="visibility" title={t('Visibility')} glyph="eye">
      <Stack justify="between" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <Text
          size={28}
          weight={500}
          style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
        >
          {formatDistance(snapshot.current.visibilityMeters, windUnit, localize)}
        </Text>
        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {localize(describeVisibility(snapshot.current.visibilityMeters))}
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
  const t = useTranslation();
  return (
    <WeatherCard id="humidity" title={t('Humidity')} glyph="humidity">
      <Stack justify="between" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <Text
          size={28}
          weight={500}
          style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
        >
          {`${snapshot.current.humidity}%`}
        </Text>
        <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
          {t('The dew point is {temperature} right now.', {
            temperature: formatTemp(snapshot.current.dewPoint, unit),
          })}
        </Text>
      </Stack>
    </WeatherCard>
  );
}
