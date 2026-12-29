/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, formatMeasurement } from '../../locale/system.js';
import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  Pressable,
  Row,
  ScrollView,
  SegmentedControl,
  Stack,
  Text,
  VectorGraphic,
} from '@kgx/ui';
import { compassPoint } from '../../locale/time/compass.js';
import { hourText } from '../../locale/time/hours.js';
import { formatWeekdayShort } from './astro.js';
import { formatSpeedNumber, formatTemp, glyphForWmo, speedUnitLabel } from './codes.js';
import { INK_MUTED, INK_PRIMARY, INK_SECONDARY, WeatherCard } from './card.js';
import { MetricGlyph, WeatherSymbol } from './symbols.js';
import type { TempUnit, WeatherMode, WeatherSnapshot } from './types.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

/** Next-hour minute-by-minute precipitation bar chart (`Now · 10m · 20m · 30m · 40m · 50m`). */
export function NextHourCard({
  snapshot,
}: {
  readonly snapshot: WeatherSnapshot;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const [selected, setSelected] = React.useState<number | null>(null);
  const bars = snapshot.minutely;
  const maxMm = Math.max(0.4, ...bars.map((b) => b.precipitationMmH));
  const wetBars = bars.filter((b) => b.precipitationMmH >= 0.08);
  const isSnow = snapshot.current.snowfall > 0.05 && snapshot.current.rain <= 0.1;

  const summary =
    wetBars.length === 0
      ? t('No precipitation expected over the next hour.')
      : wetBars.length >= 24
        ? isSnow
          ? t('Snow expected for the next hour.')
          : t('Rain for the next hour.')
        : wetBars[0]!.offsetMin > 4
          ? t(isSnow ? 'Snow starting in ~{minutes} min.' : 'Rain starting in ~{minutes} min.', {
              minutes: wetBars[0]!.offsetMin,
            })
          : t(
              isSnow
                ? 'Snow tapering off in ~{minutes} min.'
                : 'Rain tapering off in ~{minutes} min.',
              { minutes: Math.min(58, wetBars.at(-1)!.offsetMin + 2) },
            );

  const inspected = selected !== null ? bars[selected] : null;

  return (
    <WeatherCard
      id="next-hour"
      title={
        wetBars.length > 0 ? (isSnow ? t('Snow Forecasted') : t('Rain Forecasted')) : t('Next Hour')
      }
      glyph="droplet"
      trailing={
        inspected ? (
          <Text
            size={11}
            weight={600}
            style={{ typography: { color: rgba(124, 218, 255), tabularNums: true } }}
          >
            {`${inspected.offsetMin === 0 ? t('Now') : t('+{minutes}m', { minutes: inspected.offsetMin })} · ${t('{amount}/h', { amount: formatMeasurement(system, inspected.precipitationMmH, 'rain') })}`}
          </Text>
        ) : undefined
      }
    >
      <Text size={13} weight={500} style={{ typography: { color: INK_SECONDARY } }}>
        {summary}
      </Text>
      <Box
        style={{
          layout: {
            position: 'relative',
            width: pct(100),
            height: px(64),
            display: 'flex',
            direction: 'row',
            alignItems: 'end',
            gap: px(3),
            padding: insets(10, 0, 2, 0),
          },
          border: {
            width: 0,
            style: 'dashed',
            color: rgba(255, 255, 255, 0.16),
            sides: { top: { width: 1, color: rgba(255, 255, 255, 0.12) } },
          },
        }}
      >
        {bars.map((bar, idx) => {
          const ratio =
            bar.precipitationMmH > 0
              ? Math.max(0.14, Math.min(1, bar.precipitationMmH / maxMm))
              : 0.06;
          const active = selected === idx;
          const color =
            bar.precipitationMmH <= 0.05
              ? rgba(255, 255, 255, 0.15)
              : bar.precipitationMmH > 4
                ? rgba(132, 160, 255, 0.96)
                : isSnow
                  ? rgba(206, 240, 255, 0.92)
                  : rgba(114, 212, 255, active ? 1 : 0.88);
          return (
            <Pressable
              key={bar.offsetMin}
              ariaLabel={t('{minutes} minutes: {amount} per hour', {
                minutes: bar.offsetMin,
                amount: formatMeasurement(system, bar.precipitationMmH, 'rain'),
              })}
              onPointerEnter={() => setSelected(idx)}
              onPointerLeave={() => setSelected(null)}
              onActivate={() => setSelected(active ? null : idx)}
              style={{
                layout: {
                  flexGrow: 1,
                  height: pct(100),
                  display: 'flex',
                  direction: 'column',
                  justifyContent: 'end',
                  alignItems: 'stretch',
                  padding: insets(0),
                },
                material: new SolidMaterial(transparentColor),
                border: { width: 0, style: 'none', color: transparentColor },
                cursor: 'pointer',
              }}
            >
              <Box
                style={{
                  layout: { width: pct(100), height: pct(Math.round(ratio * 100)) },
                  corners: corners(3, 'round'),
                  material: new SolidMaterial(color),
                }}
              />
            </Pressable>
          );
        })}
      </Box>
      <Row justify="between" style={{ layout: { width: pct(100) } }}>
        {[0, 10, 20, 30, 40, 50].map((tick) => (
          <Text key={tick} size={11} weight={500} style={{ typography: { color: INK_MUTED } }}>
            {tick === 0 ? t('Now') : t('{minutes}m', { minutes: tick })}
          </Text>
        ))}
      </Row>
    </WeatherCard>
  );
}

/**
 * Full-width Hourly Conditions strip with mode switcher (`Temperature | Precipitation | Wind`).
 * Switching modes updates this card, the 10-day forecast, and the weather map in sync.
 */
export function HourlyConditionsCard({
  snapshot,
  day,
  mode,
  unit,
  onModeChange,
}: {
  readonly snapshot: WeatherSnapshot;
  /** Another day than today, whose hours are shown. */
  readonly day: string | null;
  readonly mode: WeatherMode;
  readonly unit: TempUnit;
  readonly onModeChange: (mode: WeatherMode) => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const systemUnits = useSystemTimeLocale();
  const windUnit = systemUnits.measurementSystem === 'metric' ? 'c' : 'f';

  const chosen = day ? snapshot.ahead.filter(({ time }) => time.startsWith(day)) : [];
  const isNow = chosen.length === 0;
  const hours = isNow ? snapshot.hourly : chosen;
  const maxWind = Math.max(18, ...hours.map((h) => Math.max(h.windSpeed, h.windGusts)));
  const maxRain = Math.max(1.5, ...hours.map((h) => h.precipitationMm));

  const what =
    mode === 'wind' ? t('Wind') : mode === 'precipitation' ? t('Precipitation') : t('Conditions');
  const title = isNow || !day ? what : `${what} · ${formatWeekdayShort(day, 1, systemUnits)}`;
  const subtitle =
    mode === 'wind'
      ? t('Speed ({unit}) · Gusts', { unit: localize(speedUnitLabel(windUnit)) })
      : mode === 'precipitation'
        ? t('Hourly Accumulation (mm) · Chance')
        : t('Temperature (°{unit})', { unit: unit.toUpperCase() });

  const chartW = Math.max(520, hours.length * 56);
  const chartH = 38;
  const speedPts = hours.map((h, i) => {
    const x = ((i + 0.5) / Math.max(1, hours.length)) * chartW;
    const y = chartH - 5 - (h.windSpeed / maxWind) * (chartH - 12);
    return [x, y] as const;
  });
  const gustPts = hours.map((h, i) => {
    const x = ((i + 0.5) / Math.max(1, hours.length)) * chartW;
    const y = chartH - 5 - (h.windGusts / maxWind) * (chartH - 12);
    return [x, y] as const;
  });
  const speedLine = speedPts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  const bandFill =
    speedPts.length > 1
      ? `${gustPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')} ${speedPts
          .toReversed()
          .map(([x, y]) => `L${x.toFixed(1)} ${y.toFixed(1)}`)
          .join(' ')} Z`
      : '';
  const areaUnder =
    speedPts.length > 1
      ? `${speedLine} L${speedPts.at(-1)![0].toFixed(1)} ${chartH} L${speedPts[0]![0].toFixed(1)} ${chartH} Z`
      : '';

  return (
    <WeatherCard id="hourly-conditions" paddingPx={15} style={{ layout: { gap: px(12) } }}>
      <Row justify="between" align="center" gapPx={12} style={{ layout: { width: pct(100) } }}>
        <Stack gapPx={2}>
          <Text size={15} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
            {localize(title)}
          </Text>
          <Text size={11.5} style={{ typography: { color: INK_MUTED } }}>
            {localize(subtitle)}
          </Text>
        </Stack>
        <SegmentedControl<WeatherMode>
          size="sm"
          aria-label={t('Forecast layer mode')}
          value={mode}
          onChange={onModeChange}
          items={[
            {
              value: 'temperature',
              label: <MetricGlyph kind="conditions" size={14} color="rgba(255,255,255,0.92)" />,
            },
            {
              value: 'precipitation',
              label: <MetricGlyph kind="droplet" size={13} color="rgba(124,218,255,0.95)" />,
            },
            {
              value: 'wind',
              label: <MetricGlyph kind="wind" size={14} color="rgba(154,234,228,0.95)" />,
            },
          ]}
        />
      </Row>

      <ScrollView
        // The hours of another day begin at its beginning.
        key={isNow ? 'now' : day}
        orientation="horizontal"
        hideScrollBar
        style={{ layout: { width: pct(100), overflowX: 'auto', overflowY: 'hidden' } }}
      >
        <Stack gapPx={6} style={{ layout: { minWidth: px(chartW) } }}>
          <Row align="stretch" gapPx={0} style={{ layout: { width: pct(100) } }}>
            {hours.map((pt, idx) => (
              <Stack
                key={pt.time}
                align="center"
                justify="between"
                gapPx={6}
                style={{
                  layout: { width: px(56), flexGrow: 1, flexShrink: 0, padding: insets(2, 2) },
                }}
              >
                <Text
                  size={11.5}
                  weight={isNow && idx === 0 ? 700 : 500}
                  style={{
                    typography: {
                      color: isNow && idx === 0 ? INK_PRIMARY : INK_SECONDARY,
                      whiteSpace: 'nowrap',
                    },
                  }}
                >
                  {isNow && idx === 0 ? t('Now') : hourText(systemUnits, pt.hour)}
                </Text>

                {mode === 'temperature' && (
                  <>
                    <Stack
                      align="center"
                      gapPx={2}
                      style={{ layout: { minHeight: px(38), justifyContent: 'center' } }}
                    >
                      <WeatherSymbol kind={glyphForWmo(pt.weatherCode, pt.isDay)} size={22} />
                      <Text
                        size={10.5}
                        weight={600}
                        style={{
                          typography: {
                            tabularNums: true,
                            color:
                              pt.precipitationProbability >= 15
                                ? rgba(114, 214, 255)
                                : rgba(255, 255, 255, 0),
                          },
                        }}
                      >
                        {pt.precipitationProbability >= 15
                          ? `${pt.precipitationProbability}%`
                          : '·'}
                      </Text>
                    </Stack>
                    <Text
                      size={15}
                      weight={600}
                      style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}
                    >
                      {formatTemp(pt.temperature, unit)}
                    </Text>
                  </>
                )}

                {mode === 'precipitation' && (
                  <>
                    <Box
                      style={{
                        layout: {
                          width: px(16),
                          height: px(42),
                          display: 'flex',
                          direction: 'column',
                          justifyContent: 'end',
                          padding: insets(2),
                        },
                        corners: corners(5, 'round'),
                        material: new SolidMaterial(rgba(255, 255, 255, 0.08)),
                      }}
                    >
                      <Box
                        style={{
                          layout: {
                            width: pct(100),
                            height: pct(
                              pt.precipitationMm > 0
                                ? Math.max(
                                    14,
                                    Math.min(100, Math.round((pt.precipitationMm / maxRain) * 100)),
                                  )
                                : 0,
                            ),
                          },
                          corners: corners(3, 'round'),
                          material: new SolidMaterial(rgba(104, 210, 255, 0.94)),
                        }}
                      />
                    </Box>
                    <Text
                      size={10.5}
                      weight={600}
                      style={{ typography: { color: rgba(118, 216, 255), tabularNums: true } }}
                    >
                      {`${pt.precipitationProbability}%`}
                    </Text>
                    <Text
                      size={11.5}
                      weight={500}
                      style={{ typography: { color: INK_SECONDARY, tabularNums: true } }}
                    >
                      {pt.precipitationMm > 0 ? pt.precipitationMm.toFixed(1) : '0'}
                    </Text>
                  </>
                )}

                {mode === 'wind' && (
                  <>
                    <Stack align="center" gapPx={1}>
                      <Text
                        size={14}
                        weight={600}
                        style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}
                      >
                        {String(formatSpeedNumber(pt.windSpeed, windUnit))}
                      </Text>
                      <Text size={10} style={{ typography: { color: INK_MUTED } }}>
                        {localize(speedUnitLabel(windUnit))}
                      </Text>
                    </Stack>
                    <Text
                      size={10}
                      weight={600}
                      style={{ typography: { color: rgba(132, 232, 224, 0.85) } }}
                    >
                      {compassPoint(systemUnits, pt.windDirection)}
                    </Text>
                  </>
                )}
              </Stack>
            ))}
          </Row>

          {mode === 'wind' && (
            <Box
              style={{
                layout: { width: pct(100), height: px(chartH), overflow: 'hidden' },
                corners: corners(8, 'round'),
                material: new SolidMaterial(rgba(74, 210, 210, 0.08)),
              }}
            >
              <VectorGraphic
                viewWidth={chartW}
                viewHeight={chartH}
                width={chartW}
                height={chartH}
                preserveColors
                paths={[
                  ...(areaUnder
                    ? [{ d: areaUnder, fill: 'rgba(64, 206, 216, 0.22)', stroke: 'none' }]
                    : []),
                  ...(bandFill
                    ? [{ d: bandFill, fill: 'rgba(128, 236, 208, 0.16)', stroke: 'none' }]
                    : []),
                  ...(speedLine
                    ? [{ d: speedLine, fill: 'none', stroke: '#4ce2db', strokeWidth: 2.2 }]
                    : []),
                ]}
                circles={
                  isNow && speedPts[0]
                    ? [
                        {
                          cx: speedPts[0][0],
                          cy: speedPts[0][1],
                          r: 3.5,
                          fill: '#ffffff',
                          stroke: '#0d2236',
                          strokeWidth: 1.5,
                        },
                      ]
                    : undefined
                }
                ariaHidden
              />
            </Box>
          )}
        </Stack>
      </ScrollView>
    </WeatherCard>
  );
}
