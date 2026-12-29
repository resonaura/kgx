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
  transparentColor,
  type ColorValue,
} from '@kgx/ir';
import { Box, Pressable, Row, Stack, Text, VectorGraphic } from '@kgx/ui';
import { compassPoint } from '../../locale/time/compass.js';
import { timeText } from '../../locale/time/hours.js';
import { formatWeekdayShort, minutesOf, parseIsoLocalHour } from './astro.js';
import {
  describeWmo,
  formatSpeed,
  formatSpeedNumber,
  formatTemp,
  glyphForWmo,
  speedUnitLabel,
} from './codes.js';
import { CardRule, INK_MUTED, INK_PRIMARY, INK_SECONDARY, WeatherCard } from './card.js';
import { MetricGlyph, WeatherSymbol } from './symbols.js';
import type { DailyPoint, TempUnit, WeatherMode, WeatherSnapshot } from './types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

function thermalColor(tempC: number): ColorValue {
  if (tempC <= -8) return rgba(98, 174, 255);
  if (tempC <= 2) return rgba(86, 206, 255);
  if (tempC <= 11) return rgba(96, 224, 198);
  if (tempC <= 20) return rgba(164, 232, 118);
  if (tempC <= 27) return rgba(252, 206, 84);
  return rgba(255, 130, 74);
}

function DayWindSpark({
  day,
  globalMaxWind,
  isToday,
}: {
  readonly day: DailyPoint;
  readonly globalMaxWind: number;
  readonly isToday: boolean;
}): React.ReactElement {
  const w = 104;
  const h = 22;
  const slots = day.windSlots;
  const gusts = day.gustSlots;
  const denom = Math.max(15, globalMaxWind);
  const pts = slots.map(
    (val, i) =>
      [
        (i / Math.max(1, slots.length - 1)) * w,
        h - 3 - Math.min(1, val / denom) * (h - 7),
      ] as const,
  );
  const gPts = gusts.map(
    (val, i) =>
      [
        (i / Math.max(1, gusts.length - 1)) * w,
        h - 3 - Math.min(1, val / denom) * (h - 7),
      ] as const,
  );
  const line = pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  const band = `${gPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')} ${pts
    .toReversed()
    .map(([x, y]) => `L${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ')} Z`;
  return (
    <Box style={{ layout: { width: px(w), height: px(h), flexShrink: 0 } }}>
      <VectorGraphic
        viewWidth={w}
        viewHeight={h}
        width={w}
        height={h}
        preserveColors
        paths={[
          { d: band, fill: 'rgba(116, 226, 210, 0.22)', stroke: 'none' },
          { d: line, fill: 'none', stroke: '#4ce0d6', strokeWidth: 2 },
        ]}
        circles={
          isToday && pts[5]
            ? [
                {
                  cx: pts[5][0],
                  cy: pts[5][1],
                  r: 3,
                  fill: '#ffffff',
                  stroke: '#0c1c2e',
                  strokeWidth: 1.2,
                },
              ]
            : undefined
        }
        ariaHidden
      />
    </Box>
  );
}

/** 10-Day Forecast card dynamically switching between Temperature range bars, Precip bars, and Wind bands. */
export function TenDayCard({
  snapshot,
  day: expanded,
  onDayChange,
  mode,
  unit,
}: {
  readonly snapshot: WeatherSnapshot;
  /** The one that is looked at closely, here and in the hours. */
  readonly day: string | null;
  readonly onDayChange: (day: string | null) => void;
  readonly mode: WeatherMode;
  readonly unit: TempUnit;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const systemUnits = useSystemTimeLocale();
  const windUnit = systemUnits.measurementSystem === 'metric' ? 'c' : 'f';

  const days = snapshot.daily.slice(0, 10);
  const minAll = Math.min(...days.map((d) => d.tempMin));
  const maxAll = Math.max(...days.map((d) => d.tempMax));
  const tempSpan = Math.max(1, maxAll - minAll);
  const maxSlotPrecip = Math.max(1.2, ...days.flatMap((d) => d.precipSlots));
  const maxGlobalWind = Math.max(20, ...days.flatMap((d) => d.gustSlots));

  return (
    <WeatherCard
      id="ten-day"
      title={t('10-Day Forecast')}
      glyph="calendar"
      style={{ layout: { gap: px(8) } }}
    >
      <Stack
        gapPx={0}
        style={{ layout: { width: pct(100), flexGrow: 1, justifyContent: 'between' } }}
      >
        {days.map((day, idx) => {
          const isOpen = expanded === day.date;
          const leftPct = ((day.tempMin - minAll) / tempSpan) * 100;
          const widthPct = Math.max(8, ((day.tempMax - day.tempMin) / tempSpan) * 100);
          const nowPct = Math.max(
            0,
            Math.min(100, ((snapshot.current.temperature - minAll) / tempSpan) * 100),
          );
          const minWind = Math.round(Math.min(...day.windSlots));
          const maxWind = Math.round(Math.max(...day.gustSlots, day.windSpeedMax));

          return (
            <React.Fragment key={day.date}>
              <CardRule />
              <Pressable
                ariaLabel={`${localize(formatWeekdayShort(day.date, idx, systemUnits))}: ${localize(describeWmo(day.weatherCode).label)}`}
                ariaExpanded={isOpen}
                onActivate={() => onDayChange(isOpen ? null : day.date)}
                style={{
                  layout: {
                    width: pct(100),
                    padding: insets(6, 4),
                    display: 'flex',
                    direction: 'column',
                    gap: px(6),
                  },
                  corners: corners(10, 'round'),
                  material: new SolidMaterial(
                    isOpen ? rgba(255, 255, 255, 0.08) : transparentColor,
                  ),
                  border: { width: 0, style: 'none', color: transparentColor },
                  cursor: 'pointer',
                  states: { hover: { material: new SolidMaterial(rgba(255, 255, 255, 0.06)) } },
                }}
              >
                <Row
                  align="center"
                  justify="between"
                  gapPx={8}
                  style={{ layout: { width: pct(100) } }}
                >
                  <Text
                    size={14}
                    weight={idx === 0 ? 700 : 500}
                    style={{
                      layout: { width: px(48), flexShrink: 0 },
                      typography: { color: INK_PRIMARY },
                    }}
                  >
                    {localize(formatWeekdayShort(day.date, idx, systemUnits))}
                  </Text>

                  {mode === 'temperature' && (
                    <>
                      <Stack
                        align="center"
                        gapPx={0}
                        style={{ layout: { width: px(36), flexShrink: 0 } }}
                      >
                        <WeatherSymbol kind={glyphForWmo(day.weatherCode, true)} size={20} />
                        {day.precipitationProbabilityMax >= 20 && (
                          <Text
                            size={10}
                            weight={600}
                            style={{
                              typography: { color: rgba(114, 214, 255), tabularNums: true },
                            }}
                          >
                            {`${day.precipitationProbabilityMax}%`}
                          </Text>
                        )}
                      </Stack>
                      <Text
                        size={13.5}
                        weight={500}
                        style={{
                          layout: { width: px(30), flexShrink: 0 },
                          typography: { color: INK_MUTED, align: 'right', tabularNums: true },
                        }}
                      >
                        {formatTemp(day.tempMin, unit)}
                      </Text>
                      <Box
                        style={{
                          layout: {
                            position: 'relative',
                            flexGrow: 1,
                            height: px(5),
                            minWidth: px(56),
                          },
                          corners: corners(999, 'round'),
                          material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
                        }}
                      >
                        <Box
                          style={{
                            layout: {
                              position: 'absolute',
                              inset: { left: pct(leftPct), top: px(0) },
                              width: pct(widthPct),
                              height: pct(100),
                            },
                            corners: corners(999, 'round'),
                            material: new GradientMaterial(
                              [
                                { offset: 0, color: thermalColor(day.tempMin) },
                                { offset: 1, color: thermalColor(day.tempMax) },
                              ],
                              90,
                              'linear',
                            ),
                          }}
                        />
                        {idx === 0 && (
                          <Box
                            style={{
                              layout: {
                                position: 'absolute',
                                inset: { left: pct(nowPct), top: px(-2) },
                                width: px(9),
                                height: px(9),
                              },
                              transform: { translateX: -4.5 },
                              corners: corners(999, 'round'),
                              material: new SolidMaterial(rgba(255, 255, 255)),
                              border: { width: 1.5, style: 'solid', color: rgba(12, 22, 36, 0.72) },
                            }}
                          />
                        )}
                      </Box>
                      <Text
                        size={13.5}
                        weight={600}
                        style={{
                          layout: { width: px(30), flexShrink: 0 },
                          typography: { color: INK_PRIMARY, align: 'right', tabularNums: true },
                        }}
                      >
                        {formatTemp(day.tempMax, unit)}
                      </Text>
                    </>
                  )}

                  {mode === 'precipitation' && (
                    <>
                      <Row
                        align="end"
                        gapPx={2}
                        style={{
                          layout: {
                            flexGrow: 1,
                            height: px(22),
                            minWidth: px(84),
                            padding: insets(2, 0),
                          },
                        }}
                      >
                        {day.precipSlots.map((slot, sIdx) => {
                          const hPct =
                            slot > 0.04
                              ? Math.max(
                                  20,
                                  Math.min(100, Math.round((slot / maxSlotPrecip) * 100)),
                                )
                              : 12;
                          return (
                            <Box
                              key={sIdx}
                              style={{
                                layout: { flexGrow: 1, height: pct(hPct) },
                                corners: corners(2, 'round'),
                                material: new SolidMaterial(
                                  slot > 0.04
                                    ? rgba(102, 208, 255, 0.94)
                                    : rgba(255, 255, 255, 0.14),
                                ),
                              }}
                            />
                          );
                        })}
                      </Row>
                      <Text
                        size={12.5}
                        weight={500}
                        style={{
                          layout: { width: px(52), flexShrink: 0 },
                          typography: { color: INK_SECONDARY, align: 'right', tabularNums: true },
                        }}
                      >
                        {formatRain(systemUnits, day.precipitationSum)}
                      </Text>
                      <Row
                        align="center"
                        gapPx={3}
                        style={{ layout: { width: px(46), justifyContent: 'end' } }}
                      >
                        <MetricGlyph kind="droplet" size={11} color="rgba(110, 212, 255, 0.95)" />
                        <Text
                          size={12.5}
                          weight={600}
                          style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}
                        >
                          {`${day.precipitationProbabilityMax}%`}
                        </Text>
                      </Row>
                    </>
                  )}

                  {mode === 'wind' && (
                    <>
                      <DayWindSpark day={day} globalMaxWind={maxGlobalWind} isToday={idx === 0} />
                      <Text
                        size={12.5}
                        weight={500}
                        style={{
                          layout: { flexGrow: 1 },
                          typography: { color: INK_SECONDARY, align: 'right', tabularNums: true },
                        }}
                      >
                        {`${formatSpeedNumber(minWind, windUnit)} – ${formatSpeedNumber(maxWind, windUnit)} ${localize(speedUnitLabel(windUnit))}`}
                      </Text>
                    </>
                  )}
                </Row>

                {isOpen && (
                  <Row
                    wrap
                    justify="between"
                    gapPx={8}
                    style={{ layout: { width: pct(100), padding: insets(4, 2, 2, 2) } }}
                  >
                    <Text size={11.5} style={{ typography: { color: INK_SECONDARY } }}>
                      {t('{weather} · UV {index}', {
                        weather: localize(describeWmo(day.weatherCode).label),
                        index: Math.round(day.uvIndexMax),
                      })}
                    </Text>
                    <Text
                      size={11.5}
                      style={{ typography: { color: INK_MUTED, tabularNums: true } }}
                    >
                      {t('Wind {speed} {direction}', {
                        speed: formatSpeed(day.windSpeedMax, windUnit, localize),
                        direction: compassPoint(systemUnits, day.windDirectionDominant),
                      })}
                    </Text>
                    <Text
                      size={11.5}
                      style={{ typography: { color: INK_MUTED, tabularNums: true } }}
                    >
                      {`☀ ${[day.sunrise, day.sunset].map((at) => timeText(systemUnits, minutesOf(parseIsoLocalHour(at)))).join(' – ')}`}
                    </Text>
                  </Row>
                )}
              </Pressable>
            </React.Fragment>
          );
        })}
      </Stack>
    </WeatherCard>
  );
}
