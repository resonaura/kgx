/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Row, Stack, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { formatMeasurement, useSystemTimeLocale } from '../../../locale/system.js';
import { describeAlert } from '../alerts.js';
import { INK_MUTED, INK_PRIMARY, INK_SECONDARY, WeatherCard } from '../card.js';
import { formatDeltaTemp, formatTemp } from '../codes.js';
import type { TempUnit, WeatherSnapshot } from '../types.js';

/** Seasonal temperature anomaly card (`+3° above average daily high`). */
export function AveragesCard({
  snapshot,
  unit,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly unit: TempUnit;
}): React.ReactElement {
  const t = useTranslation();
  const todayHigh = snapshot.daily[0]?.tempMax ?? snapshot.current.temperature;
  const delta = Math.round(todayHigh - snapshot.seasonalAvgHigh);
  const relation =
    delta > 0
      ? t('above average daily high')
      : delta < 0
        ? t('below average daily high')
        : t('on seasonal average');

  return (
    <WeatherCard id="averages" title={t('Averages')} glyph="chart">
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
              {t('Today')}
            </Text>
            <Text
              size={12}
              weight={600}
              style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}
            >
              {t('H:{value}', { value: formatTemp(todayHigh, unit) })}
            </Text>
          </Row>
          <Row justify="between" style={{ layout: { width: pct(100) } }}>
            <Text size={12} style={{ typography: { color: INK_MUTED } }}>
              {t('Average')}
            </Text>
            <Text
              size={12}
              weight={600}
              style={{ typography: { color: INK_SECONDARY, tabularNums: true } }}
            >
              {t('H:{value}', { value: formatTemp(snapshot.seasonalAvgHigh, unit) })}
            </Text>
          </Row>
        </Stack>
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
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const alert = snapshot.alerts[0];
  if (!alert) {
    const today = snapshot.daily[0];
    return (
      <WeatherCard
        id="weather-alert"
        title={t('Atmospheric Outlook')}
        glyph="alert"
        style={{ layout: { minHeight: px(136) } }}
      >
        <Stack justify="between" gapPx={6} style={{ layout: { flexGrow: 1 } }}>
          <Stack gapPx={4}>
            <Text size={16} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
              {t('No Severe Advisories')}
            </Text>
            <Text size={12.5} style={{ typography: { color: INK_SECONDARY } }}>
              {t('Cloud cover {clouds}%, pressure {pressure} ({trend}), peak UV {uv}.', {
                clouds: snapshot.current.cloudCover,
                pressure: formatMeasurement(system, snapshot.current.pressureMsl, 'pressure'),
                trend: t(snapshot.current.pressureTrend),
                uv: Math.round(today?.uvIndexMax ?? snapshot.current.uvIndex),
              })}
            </Text>
          </Stack>
          <Text size={11} style={{ typography: { color: INK_MUTED } }}>
            {t('Open-Meteo Continuous Forecast')}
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
      title={t('Weather Alert')}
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
            {localize(alert.severity)}
          </Text>
        </Box>
      }
    >
      <Stack justify="between" gapPx={6} style={{ layout: { flexGrow: 1 } }}>
        <Stack gapPx={5}>
          <Text size={17} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
            {localize(alert.headline)}
          </Text>
          <Text size={12.5} style={{ typography: { color: INK_SECONDARY, lineHeight: 1.4 } }}>
            {describeAlert(alert, system, localize)}
          </Text>
        </Stack>
        <Text size={11} style={{ typography: { color: INK_MUTED } }}>
          {alert.source}
        </Text>
      </Stack>
    </WeatherCard>
  );
}
