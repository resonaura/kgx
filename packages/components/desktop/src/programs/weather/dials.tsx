/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostVectorLine } from '@kgx/host';
import { insets, pct, px } from '@kgx/ir';
import { Box, Row, Stack, Text, VectorGraphic } from '@kgx/ui';
import { computeMoonInfo, computeSolarArc } from './astro.js';
import {
  compassDirection,
  formatDeltaTemp,
  formatSpeed,
  formatSpeedNumber,
  formatTemp,
  speedUnitLabel,
} from './codes.js';
import {
  INK_MUTED,
  INK_PRIMARY,
  INK_SECONDARY,
  WeatherCard,
  WeatherSurfaceContext,
} from './card.js';
import { MoonDisc, SolarArcCanvas } from './symbols.js';
import type { TempUnit, WeatherSnapshot } from './types.js';

function splitClockPeriod(label: string): readonly [string, string] {
  const match = label.trim().match(/^(.+?)\s*(AM|PM)$/i);
  return match ? [match[1]!, match[2]!.toUpperCase()] : [label, ''];
}

/** Seasonal temperature anomaly card (`+3° above average daily high`). */
export function AveragesCard({
  snapshot,
  unit,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly unit: TempUnit;
}): React.ReactElement {
  const todayHigh = snapshot.daily[0]?.tempMax ?? snapshot.current.temperature;
  const delta = Math.round(todayHigh - snapshot.seasonalAvgHigh);
  const relation =
    delta > 0
      ? 'above average daily high'
      : delta < 0
        ? 'below average daily high'
        : 'on seasonal average';

  return (
    <WeatherCard id="averages" title="Averages" glyph="chart">
      <Stack gapPx={4} style={{ layout: { flexGrow: 1, justifyContent: 'between' } }}>
        <Stack gapPx={2}>
          <Text
            size={28}
            weight={500}
            style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
          >
            {formatDeltaTemp(delta, unit)}
          </Text>
          <Text size={12.5} weight={500} style={{ typography: { color: INK_SECONDARY } }}>
            {relation}
          </Text>
        </Stack>
        <Stack gapPx={3} style={{ layout: { padding: insets(6, 0, 0, 0) } }}>
          <Row justify="between" style={{ layout: { width: pct(100) } }}>
            <Text size={12} style={{ typography: { color: INK_MUTED } }}>
              Today
            </Text>
            <Text
              size={12}
              weight={600}
              style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}
            >
              {`H:${formatTemp(todayHigh, unit)}`}
            </Text>
          </Row>
          <Row justify="between" style={{ layout: { width: pct(100) } }}>
            <Text size={12} style={{ typography: { color: INK_MUTED } }}>
              Average
            </Text>
            <Text
              size={12}
              weight={600}
              style={{ typography: { color: INK_SECONDARY, tabularNums: true } }}
            >
              {`H:${formatTemp(snapshot.seasonalAvgHigh, unit)}`}
            </Text>
          </Row>
        </Stack>
      </Stack>
    </WeatherCard>
  );
}

/** Open-center Apple-style compass dial with dense tick ring, cardinal cutouts, and split white wind vector. */
export function WindCompassCard({
  snapshot,
  unit,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly unit: TempUnit;
}): React.ReactElement {
  const { windSpeed, windDirection, windGusts } = snapshot.current;
  const cx = 62;
  const cy = 62;
  const rOuter = 53;
  const rInner = 45;
  const ticks: HostVectorLine[] = [];
  for (let i = 0; i < 72; i++) {
    const deg = i * 5;
    const nearCardinal =
      Math.min(deg, 360 - deg) <= 10 ||
      Math.abs(deg - 90) <= 10 ||
      Math.abs(deg - 180) <= 10 ||
      Math.abs(deg - 270) <= 10;
    if (nearCardinal) continue;
    const rad = ((deg - 90) * Math.PI) / 180;
    const major = i % 6 === 0;
    ticks.push({
      x1: Number((cx + Math.cos(rad) * rInner).toFixed(2)),
      y1: Number((cy + Math.sin(rad) * rInner).toFixed(2)),
      x2: Number((cx + Math.cos(rad) * rOuter).toFixed(2)),
      y2: Number((cy + Math.sin(rad) * rOuter).toFixed(2)),
      stroke: major ? 'rgba(255, 255, 255, 0.34)' : 'rgba(255, 255, 255, 0.14)',
      strokeWidth: major ? 1.35 : 1,
    });
  }

  // Meteorological wind blows FROM windDirection toward windDirection + 180° (split outer-ring arrow).
  const arrowRad = ((windDirection + 90) * Math.PI) / 180;
  const cosA = Math.cos(arrowRad);
  const sinA = Math.sin(arrowRad);
  const headInX = cx + cosA * 31;
  const headInY = cy + sinA * 31;
  const headShaftX = cx + cosA * 44;
  const headShaftY = cy + sinA * 44;
  const tipX = cx + cosA * 54;
  const tipY = cy + sinA * 54;
  const wingLeftX = tipX - Math.cos(arrowRad - 0.44) * 11.5;
  const wingLeftY = tipY - Math.sin(arrowRad - 0.44) * 11.5;
  const wingRightX = tipX - Math.cos(arrowRad + 0.44) * 11.5;
  const wingRightY = tipY - Math.sin(arrowRad + 0.44) * 11.5;
  const tailInX = cx - cosA * 31;
  const tailInY = cy - sinA * 31;
  const tailOutX = cx - cosA * 47;
  const tailOutY = cy - sinA * 47;

  return (
    <WeatherCard id="wind-compass" title="Wind" glyph="wind">
      <Stack align="center" justify="between" gapPx={6} style={{ layout: { flexGrow: 1 } }}>
        <Box
          style={{
            layout: {
              position: 'relative',
              width: px(124),
              height: px(124),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
          }}
        >
          <VectorGraphic
            viewWidth={124}
            viewHeight={124}
            width={124}
            height={124}
            preserveColors
            strokeLinecap="round"
            lines={[
              ...ticks,
              {
                x1: tailInX,
                y1: tailInY,
                x2: tailOutX,
                y2: tailOutY,
                stroke: 'rgba(255, 255, 255, 0.94)',
                strokeWidth: 2.2,
              },
              {
                x1: headInX,
                y1: headInY,
                x2: headShaftX,
                y2: headShaftY,
                stroke: 'rgba(255, 255, 255, 0.94)',
                strokeWidth: 2.2,
              },
            ]}
            paths={[
              {
                d: `M${tipX.toFixed(1)} ${tipY.toFixed(1)} L${wingLeftX.toFixed(1)} ${wingLeftY.toFixed(1)} L${headShaftX.toFixed(1)} ${headShaftY.toFixed(1)} L${wingRightX.toFixed(1)} ${wingRightY.toFixed(1)} Z`,
                fill: '#ffffff',
                stroke: 'none',
              },
            ]}
            circles={[{ cx: tailOutX, cy: tailOutY, r: 3.8, fill: '#ffffff', stroke: 'none' }]}
            ariaHidden
          />
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: insets(0),
                display: 'flex',
                direction: 'column',
                alignItems: 'center',
                justifyContent: 'center',
              },
              pointerEvents: 'none',
            }}
          >
            <Text
              size={20}
              weight={700}
              style={{ typography: { color: INK_PRIMARY, lineHeight: 1.05, tabularNums: true } }}
            >
              {String(formatSpeedNumber(windSpeed, unit))}
            </Text>
            <Text size={11} weight={500} style={{ typography: { color: INK_SECONDARY } }}>
              {speedUnitLabel(unit)}
            </Text>
          </Box>
          {(
            [
              ['N', { top: px(5) }, INK_SECONDARY],
              ['S', { bottom: px(5) }, INK_MUTED],
              ['E', { right: px(6) }, INK_MUTED],
              ['W', { left: px(4) }, INK_MUTED],
            ] as const
          ).map(([label, pos, color]) => (
            <Text
              key={label}
              size={10.5}
              weight={700}
              style={{
                layout: { position: 'absolute', inset: pos },
                typography: { color },
                pointerEvents: 'none',
              }}
            >
              {label}
            </Text>
          ))}
        </Box>
        <Text size={12} weight={500} style={{ typography: { color: INK_PRIMARY } }}>
          {`Gusts: ${formatSpeed(windGusts, unit)} ${compassDirection(windDirection)}`}
        </Text>
      </Stack>
    </WeatherCard>
  );
}

/** Photorealistic NASA LRO lunar disc with real observer orientation, tint, and moonset time. */
export function MoonPhaseCard({
  snapshot,
  date,
}: {
  readonly snapshot?: WeatherSnapshot;
  readonly date?: Date;
}): React.ReactElement {
  const surface = React.useContext(WeatherSurfaceContext);
  const [fallbackDate] = React.useState(() => new Date());
  const effectiveDate = date ?? fallbackDate;
  const lat = snapshot?.location.latitude;
  const lon = snapshot?.location.longitude;
  const utcOffset = snapshot?.utcOffsetSeconds;
  const moon = React.useMemo(
    () =>
      computeMoonInfo(
        effectiveDate,
        lat !== undefined && lon !== undefined && utcOffset !== undefined
          ? { latitude: lat, longitude: lon, utcOffsetSeconds: utcOffset }
          : undefined,
      ),
    [effectiveDate, lat, lon, utcOffset],
  );
  return (
    <WeatherCard id="moon-phase" title={moon.name} glyph="moon">
      <Stack align="center" justify="between" gapPx={6} style={{ layout: { flexGrow: 1 } }}>
        <MoonDisc
          phase={moon.phase}
          size={90}
          scene={surface?.scene ?? 'clear-night'}
          rotationDeg={moon.rotationDeg}
        />
        <Stack align="center" gapPx={1}>
          <Text size={11.5} weight={500} style={{ typography: { color: INK_SECONDARY } }}>
            {`Next Moonset: ${moon.nextMoonsetLabel}`}
          </Text>
          <Text size={10.5} style={{ typography: { color: INK_MUTED, tabularNums: true } }}>
            {`${moon.illumination}% lit · ${moon.nextEventLabel} in ${moon.nextEventDays}d`}
          </Text>
        </Stack>
      </Stack>
    </WeatherCard>
  );
}

/** Sinusoidal daylight horizon curve with edge-to-edge horizon rule, twilight glow, and small-caps AM/PM. */
export function SunriseCard({
  snapshot,
}: {
  readonly snapshot: WeatherSnapshot;
}): React.ReactElement {
  const today = snapshot.daily[0];
  const solar = computeSolarArc(
    snapshot.localIsoTime,
    today?.sunrise ?? '2026-12-24T07:30',
    today?.sunset ?? '2026-12-24T17:00',
    snapshot.location.latitude,
  );
  const [nextDigits, nextPeriod] = splitClockPeriod(solar.nextTime);
  const [secMain, secPeriod] = splitClockPeriod(solar.secondaryLabel);

  return (
    <WeatherCard id="sunrise" title={solar.nextLabel} glyph="sunrise">
      <Stack justify="between" gapPx={6} style={{ layout: { flexGrow: 1 } }}>
        <Row align="end" gapPx={1}>
          <Text
            size={30}
            weight={500}
            style={{ typography: { color: INK_PRIMARY, lineHeight: 1, tabularNums: true } }}
          >
            {nextDigits}
          </Text>
          {nextPeriod && (
            <Text
              size={19}
              weight={500}
              style={{
                layout: { padding: insets(0, 0, 2, 0) },
                typography: { color: INK_PRIMARY, lineHeight: 1 },
              }}
            >
              {nextPeriod}
            </Text>
          )}
        </Row>
        <Box style={{ layout: { margin: insets(0, -15) } }}>
          <SolarArcCanvas
            sunriseHour={solar.sunriseHour}
            sunsetHour={solar.sunsetHour}
            currentHour={solar.currentHour}
            isDaylight={solar.isDaylight}
            height={66}
          />
        </Box>
        <Row align="end" gapPx={0}>
          <Text
            size={13}
            weight={500}
            style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}
          >
            {secMain}
          </Text>
          {secPeriod && (
            <Text
              size={10.5}
              weight={600}
              style={{
                layout: { padding: insets(0, 0, 1, 0) },
                typography: { color: INK_PRIMARY },
              }}
            >
              {secPeriod}
            </Text>
          )}
        </Row>
      </Stack>
    </WeatherCard>
  );
}

/** Barometric pressure dial gauge (965..1045 hPa) with tick ring, needle, and trend indicator. */
export function PressureCard({
  snapshot,
}: {
  readonly snapshot: WeatherSnapshot;
}): React.ReactElement {
  const { pressureMsl, pressureTrend } = snapshot.current;
  const ratio = Math.max(0, Math.min(1, (pressureMsl - 965) / 80));
  const startDeg = 135;
  const sweepDeg = 270;
  const cx = 60;
  const cy = 58;
  const r = 42;
  const ticks: HostVectorLine[] = [];
  for (let i = 0; i <= 28; i++) {
    const deg = startDeg + (i / 28) * sweepDeg;
    const rad = (deg * Math.PI) / 180;
    const major = i % 7 === 0;
    const r0 = major ? r - 8 : r - 5;
    ticks.push({
      x1: Number((cx + Math.cos(rad) * r0).toFixed(2)),
      y1: Number((cy + Math.sin(rad) * r0).toFixed(2)),
      x2: Number((cx + Math.cos(rad) * r).toFixed(2)),
      y2: Number((cy + Math.sin(rad) * r).toFixed(2)),
      stroke: major ? 'rgba(255, 255, 255, 0.56)' : 'rgba(255, 255, 255, 0.22)',
      strokeWidth: major ? 1.8 : 1.2,
    });
  }
  const needleRad = ((startDeg + ratio * sweepDeg) * Math.PI) / 180;
  const trendGlyph = pressureTrend === 'rising' ? '↑' : pressureTrend === 'falling' ? '↓' : '=';

  return (
    <WeatherCard id="pressure" title="Pressure" glyph="pressure">
      <Stack align="center" gapPx={0} style={{ layout: { flexGrow: 1, justifyContent: 'center' } }}>
        <Box
          style={{
            layout: {
              position: 'relative',
              width: px(116),
              height: px(102),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
          }}
        >
          <VectorGraphic
            viewWidth={120}
            viewHeight={106}
            width={116}
            height={102}
            preserveColors
            strokeLinecap="round"
            lines={[
              ...ticks,
              {
                x1: Number((cx + Math.cos(needleRad) * (r - 12)).toFixed(2)),
                y1: Number((cy + Math.sin(needleRad) * (r - 12)).toFixed(2)),
                x2: Number((cx + Math.cos(needleRad) * (r + 2)).toFixed(2)),
                y2: Number((cy + Math.sin(needleRad) * (r + 2)).toFixed(2)),
                stroke: '#ffffff',
                strokeWidth: 3.4,
              },
            ]}
            ariaHidden
          />
          <Stack
            align="center"
            gapPx={0}
            style={{
              layout: { position: 'absolute', inset: { top: px(30) } },
              pointerEvents: 'none',
            }}
          >
            <Text size={12} weight={700} style={{ typography: { color: INK_SECONDARY } }}>
              {trendGlyph}
            </Text>
            <Text
              size={16}
              weight={700}
              style={{ typography: { color: INK_PRIMARY, lineHeight: 1.1, tabularNums: true } }}
            >
              {pressureMsl.toLocaleString('en-US')}
            </Text>
            <Text size={10} weight={600} style={{ typography: { color: INK_MUTED } }}>
              hPa
            </Text>
          </Stack>
          <Row
            justify="between"
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(14), right: px(14), bottom: px(2) },
              },
              pointerEvents: 'none',
            }}
          >
            <Text size={10.5} style={{ typography: { color: INK_MUTED } }}>
              Low
            </Text>
            <Text size={10.5} style={{ typography: { color: INK_MUTED } }}>
              High
            </Text>
          </Row>
        </Box>
      </Stack>
    </WeatherCard>
  );
}
