/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../locale/system.js';
import * as React from 'react';
import { insets, pct, px, rgba } from '@kgx/ir';
import { Box, Grid, KgxIcon, Row, Stack, Text } from '@kgx/ui';
import { compassPoint } from '../../locale/time/compass.js';
import { describeWmo, formatSpeed, formatTemp } from './codes.js';
import { INK_MUTED, INK_PRIMARY, INK_SECONDARY } from './card.js';
import { TenDayCard } from './daily.js';
import { MoonPhaseCard, PressureCard, SunriseCard, WindCompassCard } from './dials.js';
import { HourlyConditionsCard, NextHourCard } from './hourly.js';
import {
  AirQualityCard,
  FeelsLikeCard,
  HumidityCard,
  PrecipTotalCard,
  UvIndexCard,
  VisibilityCard,
} from './metrics.js';
import { AlertCard, AveragesCard } from './cards/summary.js';
import { WeatherRadarCard } from './radar.js';
import type { MapLayerKind, TempUnit, WeatherMode, WeatherSnapshot } from './types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

export const HERO_TEXT_SHADOW = [
  { offsetX: 0, offsetY: 2, blurRadius: 12, color: rgba(4, 10, 22, 0.42) },
] as const;

/** Responsive atmospheric hero, bento module grid, and Open-Meteo attribution footer. */
export const WeatherBento = React.memo(function WeatherBento({
  snapshot,
  localClock,
  unit,
  mode,
  mapLayer,
  day,
  onDayChange,
  contentWidth,
  onModeChange,
  onMapLayerChange,
  onOpenFullscreenMap,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly localClock: string;
  readonly unit: TempUnit;
  readonly mode: WeatherMode;
  readonly mapLayer: MapLayerKind;
  readonly day: string | null;
  readonly onDayChange: (day: string | null) => void;
  readonly contentWidth: number;
  readonly onModeChange: (mode: WeatherMode) => void;
  readonly onMapLayerChange: (layer: MapLayerKind) => void;
  readonly onOpenFullscreenMap?: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const systemUnits = useSystemTimeLocale();
  const windUnit = systemUnits.measurementSystem === 'metric' ? 'c' : 'f';

  const [measuredGridW, setMeasuredGridW] = React.useState(0);
  const wide = contentWidth >= 820;
  const medium = contentWidth >= 560;
  const padX = wide ? 26 : 16;
  const gridW =
    measuredGridW > 120 ? measuredGridW : Math.max(300, Math.min(1060, contentWidth) - padX * 2);
  const gap = 12;
  // Shared integer 5-track geometry so every vertical seam aligns to 0px across Rows 1–4.
  const col1 = Math.floor((gridW - gap * 4) / 5);
  const col2 = col1 * 2 + gap;
  const col4 = col1 * 4 + gap * 3;
  const today = snapshot.daily[0];
  const wmo = describeWmo(snapshot.current.weatherCode);

  return (
    <Stack
      align="center"
      gapPx={16}
      style={{
        layout: {
          width: pct(100),
          maxWidth: px(1060),
          margin: { left: { unit: 'auto' }, right: { unit: 'auto' } },
          padding: insets(4, padX, 36, padX),
        },
      }}
    >
      {/* Atmospheric Hero Readout */}
      <Stack
        align="center"
        gapPx={3}
        style={{ layout: { width: pct(100), padding: insets(6, 0, 12, 0) } }}
      >
        <Row align="center" gapPx={6}>
          <KgxIcon
            name={snapshot.location.isHome ? 'home' : 'compass'}
            size={11}
            color={INK_SECONDARY}
          />
          <Text
            size={11}
            weight={700}
            style={{
              typography: {
                color: INK_SECONDARY,
                uppercase: true,
                letterSpacing: 0.08,
                shadows: HERO_TEXT_SHADOW,
              },
            }}
          >
            {snapshot.location.id === 'current' && snapshot.location.name !== 'Current Location'
              ? `${t('Current Location')} · ${localClock}`
              : snapshot.location.isHome
                ? t('HOME · {time}', { time: localClock })
                : localClock}
          </Text>
        </Row>

        <Text
          size={32}
          weight={500}
          style={{
            typography: {
              fontFamily: 'display',
              color: INK_PRIMARY,
              lineHeight: 1.15,
              shadows: HERO_TEXT_SHADOW,
            },
          }}
        >
          {localize(snapshot.location.name)}
        </Text>

        <Text
          size={78}
          weight={400}
          style={{
            layout: { padding: insets(0, 0, 0, 14) },
            typography: {
              fontFamily: 'display',
              color: INK_PRIMARY,
              lineHeight: 1.02,
              letterSpacing: -0.03,
              tabularNums: true,
              shadows: HERO_TEXT_SHADOW,
            },
          }}
        >
          {formatTemp(snapshot.current.temperature, unit)}
        </Text>

        <Text
          size={17}
          weight={600}
          style={{ typography: { color: INK_PRIMARY, shadows: HERO_TEXT_SHADOW } }}
        >
          {localize(wmo.label)}
        </Text>

        {today && (
          <Text
            size={15}
            weight={600}
            style={{
              typography: { color: INK_PRIMARY, tabularNums: true, shadows: HERO_TEXT_SHADOW },
            }}
          >
            {t('H:{high}  L:{low}', {
              high: formatTemp(today.tempMax, unit),
              low: formatTemp(today.tempMin, unit),
            })}
          </Text>
        )}

        <Text
          size={12}
          style={{
            layout: { padding: insets(2, 0, 0, 0) },
            typography: { color: INK_SECONDARY, shadows: HERO_TEXT_SHADOW, align: 'center' },
          }}
        >
          {`${t('Feels like {temperature}', { temperature: formatTemp(snapshot.current.apparentTemperature, unit) })} · ${t('Wind {speed} {direction}', { speed: formatSpeed(snapshot.current.windSpeed, windUnit, localize), direction: compassPoint(systemUnits, snapshot.current.windDirection) })} · ${snapshot.source === 'live' ? 'Open-Meteo' : t('Example, not a forecast')}`}
        </Text>
      </Stack>

      {/* Unified 5-column Bento Grid (measured inner width keeps every seam aligned to 0px) */}
      <Stack
        gapPx={12}
        onLayout={(m) => {
          const w = Math.round(m.width);
          if (w > 120) setMeasuredGridW((prev) => (Math.abs(prev - w) < 1 ? prev : w));
        }}
        style={{ layout: { width: pct(100) } }}
      >
        {/* Row 1: Next-Hour Rain (2) + Averages (1) + Wind Compass (1) + Moon Phase (1) */}
        {wide ? (
          <Row align="stretch" gapPx={gap} style={{ layout: { width: pct(100) } }}>
            <Box style={{ layout: { width: px(col2), flexShrink: 0, display: 'flex' } }}>
              <NextHourCard snapshot={snapshot} />
            </Box>
            <Box style={{ layout: { width: px(col1), flexShrink: 0, display: 'flex' } }}>
              <AveragesCard snapshot={snapshot} unit={unit} />
            </Box>
            <Box style={{ layout: { width: px(col1), flexShrink: 0, display: 'flex' } }}>
              <WindCompassCard snapshot={snapshot} unit={unit} />
            </Box>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(0), display: 'flex' } }}>
              <MoonPhaseCard snapshot={snapshot} />
            </Box>
          </Row>
        ) : (
          <Stack gapPx={gap} style={{ layout: { width: pct(100) } }}>
            <NextHourCard snapshot={snapshot} />
            <Grid columns={medium ? 3 : 1} gapPx={gap}>
              <AveragesCard snapshot={snapshot} unit={unit} />
              <WindCompassCard snapshot={snapshot} unit={unit} />
              <MoonPhaseCard snapshot={snapshot} />
            </Grid>
          </Stack>
        )}

        {/* Row 2: Hourly Conditions Strip (4) + Sunrise/Sunset Solar Arc (1) */}
        {wide ? (
          <Row align="stretch" gapPx={gap} style={{ layout: { width: pct(100) } }}>
            <Box style={{ layout: { width: px(col4), flexShrink: 0, display: 'flex' } }}>
              <HourlyConditionsCard
                snapshot={snapshot}
                day={day === today?.date ? null : day}
                mode={mode}
                unit={unit}
                onModeChange={onModeChange}
              />
            </Box>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(0), display: 'flex' } }}>
              <SunriseCard snapshot={snapshot} />
            </Box>
          </Row>
        ) : (
          <Stack gapPx={gap} style={{ layout: { width: pct(100) } }}>
            <HourlyConditionsCard
              snapshot={snapshot}
              day={day === today?.date ? null : day}
              mode={mode}
              unit={unit}
              onModeChange={onModeChange}
            />
            <SunriseCard snapshot={snapshot} />
          </Stack>
        )}

        {/* Row 3: 10-Day (2) | [Map (2) + UV/Feels (1)] over [Alert (2) + Precip (1)] */}
        {wide ? (
          <Row align="stretch" gapPx={gap} style={{ layout: { width: pct(100) } }}>
            <Box style={{ layout: { width: px(col2), flexShrink: 0, display: 'flex' } }}>
              <TenDayCard
                snapshot={snapshot}
                day={day}
                onDayChange={onDayChange}
                mode={mode}
                unit={unit}
              />
            </Box>
            <Stack
              gapPx={gap}
              style={{ layout: { flexGrow: 1, minWidth: px(0), display: 'flex' } }}
            >
              <Row align="stretch" gapPx={gap} style={{ layout: { flexGrow: 2, width: pct(100) } }}>
                <Box style={{ layout: { width: px(col2), flexShrink: 0, display: 'flex' } }}>
                  <WeatherRadarCard
                    snapshot={snapshot}
                    layer={mapLayer}
                    unit={unit}
                    onLayerChange={onMapLayerChange}
                    {...(onOpenFullscreenMap ? { onOpenFullscreen: onOpenFullscreenMap } : {})}
                  />
                </Box>
                <Stack
                  gapPx={gap}
                  style={{ layout: { flexGrow: 1, minWidth: px(0), display: 'flex' } }}
                >
                  <Box style={{ layout: { flexGrow: 1, width: pct(100), display: 'flex' } }}>
                    <UvIndexCard snapshot={snapshot} />
                  </Box>
                  <Box style={{ layout: { flexGrow: 1, width: pct(100), display: 'flex' } }}>
                    <FeelsLikeCard snapshot={snapshot} unit={unit} />
                  </Box>
                </Stack>
              </Row>
              <Row align="stretch" gapPx={gap} style={{ layout: { flexGrow: 1, width: pct(100) } }}>
                <Box style={{ layout: { width: px(col2), flexShrink: 0, display: 'flex' } }}>
                  <AlertCard snapshot={snapshot} />
                </Box>
                <Box style={{ layout: { flexGrow: 1, minWidth: px(0), display: 'flex' } }}>
                  <PrecipTotalCard snapshot={snapshot} />
                </Box>
              </Row>
            </Stack>
          </Row>
        ) : (
          <Stack gapPx={gap} style={{ layout: { width: pct(100) } }}>
            <TenDayCard
              snapshot={snapshot}
              day={day}
              onDayChange={onDayChange}
              mode={mode}
              unit={unit}
            />
            <WeatherRadarCard
              snapshot={snapshot}
              layer={mapLayer}
              unit={unit}
              onLayerChange={onMapLayerChange}
              {...(onOpenFullscreenMap ? { onOpenFullscreen: onOpenFullscreenMap } : {})}
            />
            <AlertCard snapshot={snapshot} />
            <Grid columns={medium ? 3 : 1} gapPx={gap}>
              <UvIndexCard snapshot={snapshot} />
              <FeelsLikeCard snapshot={snapshot} unit={unit} />
              <PrecipTotalCard snapshot={snapshot} />
            </Grid>
          </Stack>
        )}

        {/* Row 4: Air Quality (2) + Visibility (1) + Humidity (1) + Pressure Dial (1) */}
        {wide ? (
          <Row align="stretch" gapPx={gap} style={{ layout: { width: pct(100) } }}>
            <Box style={{ layout: { width: px(col2), flexShrink: 0, display: 'flex' } }}>
              <AirQualityCard snapshot={snapshot} />
            </Box>
            <Box style={{ layout: { width: px(col1), flexShrink: 0, display: 'flex' } }}>
              <VisibilityCard snapshot={snapshot} unit={unit} />
            </Box>
            <Box style={{ layout: { width: px(col1), flexShrink: 0, display: 'flex' } }}>
              <HumidityCard snapshot={snapshot} unit={unit} />
            </Box>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(0), display: 'flex' } }}>
              <PressureCard snapshot={snapshot} />
            </Box>
          </Row>
        ) : (
          <Stack gapPx={gap} style={{ layout: { width: pct(100) } }}>
            <AirQualityCard snapshot={snapshot} />
            <Grid columns={medium ? 3 : 1} gapPx={gap}>
              <VisibilityCard snapshot={snapshot} unit={unit} />
              <HumidityCard snapshot={snapshot} unit={unit} />
              <PressureCard snapshot={snapshot} />
            </Grid>
          </Stack>
        )}
      </Stack>

      {/* Footer attribution */}
      <Stack align="center" gapPx={2} style={{ layout: { padding: insets(8, 0, 12, 0) } }}>
        <Text size={12} weight={600} style={{ typography: { color: INK_SECONDARY } }}>
          {t('Weather for {place}', {
            place: `${localize(snapshot.location.name)}${snapshot.location.region ? `, ${snapshot.location.region}` : ''}`,
          })}
        </Text>
        <Text size={11} style={{ typography: { color: INK_MUTED, tabularNums: true } }}>
          {`${snapshot.location.latitude.toFixed(3)}°, ${snapshot.location.longitude.toFixed(3)}° · ${snapshot.timezone} · Open-Meteo`}
        </Text>
      </Stack>
    </Stack>
  );
});
