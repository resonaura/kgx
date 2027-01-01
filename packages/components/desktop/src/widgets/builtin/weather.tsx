/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, wallFormat } from '../../locale/system.js';
import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type ColorValue,
} from '@kgx/ir';
import { Box, KgxIcon, Row, Stack, Text, type SemanticIconName } from '@kgx/ui';
import { describeWmo, glyphForWmo } from '../../programs/weather/codes.js';
import {
  buildFallbackSnapshot,
  DEFAULT_WEATHER_LOCATIONS,
} from '../../programs/weather/fallback.js';
import type { WeatherSession } from '../../programs/weather/store.js';
import { WeatherSymbol } from '../../programs/weather/symbols.js';
import type {
  TempUnit,
  WeatherGlyphKind,
  WeatherSceneKind,
  WeatherSnapshot,
} from '../../programs/weather/types.js';
import {
  WIDGET_CORNER_RADIUS,
  type WidgetConfig,
  type WidgetProvider,
  type WidgetRenderContext,
} from '../sdk/types.js';
import { WidgetLink } from '../view/controls.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

export interface WeatherWidgetConfig extends WidgetConfig {
  readonly locationId: string;
}

interface WeatherWidgetData {
  readonly city: string;
  readonly isHome: boolean;
  readonly temp: number;
  readonly high: number;
  readonly low: number;
  readonly condition: string;
  readonly scene: WeatherSceneKind;
  readonly glyph: WeatherGlyphKind;
  readonly unit: TempUnit;
  readonly hourly: readonly {
    readonly label: string;
    readonly temp: number;
    readonly glyph: WeatherGlyphKind;
  }[];
  readonly daily: readonly {
    readonly day: string;
    readonly low: number;
    readonly high: number;
    readonly lowC: number;
    readonly highC: number;
    readonly glyph: WeatherGlyphKind;
  }[];
}

const fmtTemp = (celsius: number, unit: TempUnit): number =>
  Math.round(unit === 'f' ? (celsius * 9) / 5 + 32 : celsius);

function thermalColor(tempC: number): ColorValue {
  if (tempC <= -6) return rgba(98, 174, 255);
  if (tempC <= 4) return rgba(86, 206, 255);
  if (tempC <= 12) return rgba(96, 224, 198);
  if (tempC <= 20) return rgba(164, 232, 118);
  if (tempC <= 27) return rgba(252, 206, 84);
  return rgba(255, 130, 74);
}

function monoIconFor(glyph: WeatherGlyphKind): SemanticIconName {
  if (glyph === 'sun') return 'sun';
  if (glyph === 'moon') return 'moon';
  return 'cloud';
}

function snapshotToData(snapshot: WeatherSnapshot, unit: TempUnit): WeatherWidgetData {
  const info = describeWmo(snapshot.current.weatherCode);
  const scene: WeatherSceneKind = snapshot.current.isDay ? info.sceneDay : info.sceneNight;
  const today = snapshot.daily[0];

  const hourly = snapshot.hourly.slice(0, 6).map((h, idx) => ({
    label: idx === 0 ? 'Now' : String(h.hour).padStart(2, '0'),
    temp: fmtTemp(h.temperature, unit),
    glyph: glyphForWmo(h.weatherCode, h.isDay),
  }));

  const daily = snapshot.daily.slice(0, 5).map((d, idx) => ({
    day: idx === 0 ? 'Today' : d.date,
    low: fmtTemp(d.tempMin, unit),
    high: fmtTemp(d.tempMax, unit),
    lowC: d.tempMin,
    highC: d.tempMax,
    glyph: glyphForWmo(d.weatherCode, true),
  }));

  return {
    city: snapshot.location.name,
    isHome: snapshot.location.isHome === true,
    temp: fmtTemp(snapshot.current.temperature, unit),
    high: fmtTemp(today?.tempMax ?? snapshot.current.temperature + 3, unit),
    low: fmtTemp(today?.tempMin ?? snapshot.current.temperature - 4, unit),
    condition: info.short,
    scene,
    glyph: glyphForWmo(snapshot.current.weatherCode, snapshot.current.isDay),
    unit,
    hourly,
    daily,
  };
}

function readWeatherData(
  session: WeatherSession | undefined,
  config: WeatherWidgetConfig,
): WeatherWidgetData {
  if (!session) {
    const loc = DEFAULT_WEATHER_LOCATIONS[0]!;
    return snapshotToData(buildFallbackSnapshot(loc), 'c');
  }
  const st = session.state.state();
  const wantedId =
    config.locationId && config.locationId !== 'auto' ? config.locationId : 'current';
  const loc =
    st.locations.find((l) => l.id === wantedId) ??
    st.locations.find((l) => l.isHome) ??
    st.locations[0] ??
    DEFAULT_WEATHER_LOCATIONS[0]!;
  const snapshot = st.snapshots[loc.id] ?? buildFallbackSnapshot(loc);
  return snapshotToData(snapshot, 'c');
}

function WeatherGlyph({
  glyph,
  size,
  mono,
  ink,
}: {
  readonly glyph: WeatherGlyphKind;
  readonly size: number;
  readonly mono: boolean;
  readonly ink: ColorValue;
}): React.ReactElement {
  if (mono) return <KgxIcon name={monoIconFor(glyph)} size={Math.round(size * 0.82)} color={ink} />;
  return <WeatherSymbol kind={glyph} size={size} />;
}

const WIDGET_SKIES: Record<WeatherWidgetData['scene'], readonly [ColorValue, ColorValue]> = {
  'clear-day': [rgba(57, 133, 205), rgba(99, 177, 232)],
  'clear-night': [rgba(28, 43, 76), rgba(52, 69, 105)],
  sunset: [rgba(101, 78, 117), rgba(189, 116, 105)],
  'partly-cloudy-day': [rgba(91, 131, 167), rgba(135, 181, 211)],
  'partly-cloudy-night': [rgba(49, 64, 91), rgba(83, 101, 129)],
  overcast: [rgba(117, 130, 142), rgba(83, 96, 109)],
  fog: [rgba(132, 145, 154), rgba(100, 116, 130)],
  drizzle: [rgba(108, 129, 146), rgba(68, 94, 115)],
  rain: [rgba(80, 108, 132), rgba(49, 74, 98)],
  'heavy-rain': [rgba(61, 82, 104), rgba(40, 60, 82)],
  thunderstorm: [rgba(69, 70, 94), rgba(48, 55, 76)],
  snow: [rgba(129, 149, 164), rgba(102, 123, 141)],
  sleet: [rgba(109, 130, 145), rgba(75, 99, 116)],
};

function WeatherWidgetView({
  context,
}: {
  readonly context: WidgetRenderContext<WeatherWidgetData, WeatherWidgetConfig>;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { data: raw, family } = context;
  const system = useSystemTimeLocale();
  const unit = system.temperatureUnit === 'fahrenheit' ? 'f' : 'c';
  // The data come from elsewhere: a day is a date there, and gets its name here.
  const named = (day: string) =>
    /^\d{4}-\d\d-\d\d$/.test(day)
      ? wallFormat(system, { weekday: 'short' }).format(new Date(`${day}T12:00:00Z`))
      : localize(day);
  const convert = (n: number) => fmtTemp(raw.unit === 'f' ? (n - 32) / 1.8 : n, unit);
  const data =
    unit === raw.unit
      ? raw
      : {
          ...raw,
          temp: convert(raw.temp),
          high: convert(raw.high),
          low: convert(raw.low),
          hourly: raw.hourly.map((h) => ({ ...h, temp: convert(h.temp) })),
          daily: raw.daily.map((d) => ({
            ...d,
            low: fmtTemp(d.lowC, unit),
            high: fmtTemp(d.highC, unit),
          })),
        };
  const mono = context.renderingMode === 'monochrome';
  const ink = mono ? colorToken('textPrimary') : rgba(255, 255, 255, 0.98);
  const subInk = mono ? colorToken('textSecondary') : rgba(255, 255, 255, 0.8);
  const ruleInk = mono ? colorToken('borderSubtle') : rgba(255, 255, 255, 0.22);
  const skyMaterial = mono
    ? new SolidMaterial(rgba(0, 0, 0, 0))
    : new GradientMaterial(
        [
          { offset: 0, color: WIDGET_SKIES[data.scene][0] },
          { offset: 1, color: WIDGET_SKIES[data.scene][1] },
        ],
        180,
        'linear',
      );

  if (family === 'small') {
    return (
      <WidgetLink
        context={context}
        label={t('Open Weather for {city}', { city: localize(data.city) })}
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            padding: insets(14, 15, 13, 15),
            display: 'flex',
            direction: 'column',
            justifyContent: 'between',
            alignItems: 'start',
          },
          corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.6),
          material: skyMaterial,
        }}
      >
        <Stack gapPx={0} align="start" style={{ layout: { width: pct(100) } }}>
          <Row gapPx={4} align="center" style={{ layout: { width: pct(100) } }}>
            <Text size={14} weight={600} style={{ typography: { color: ink, truncate: true } }}>
              {localize(data.city)}
            </Text>
          </Row>
          <Text
            size={44}
            weight={400}
            style={{ typography: { color: ink, lineHeight: 1.02, tabularNums: true } }}
          >
            {`${data.temp}°`}
          </Text>
        </Stack>

        <Stack gapPx={2} align="start" style={{ layout: { width: pct(100) } }}>
          <WeatherGlyph glyph={data.glyph} size={22} mono={mono} ink={ink} />
          <Text size={12} weight={600} style={{ typography: { color: ink, truncate: true } }}>
            {localize(data.condition)}
          </Text>
          <Text
            size={11.5}
            weight={500}
            style={{ typography: { color: subInk, tabularNums: true } }}
          >
            {t('H:{high}  L:{low}', { high: `${data.high}°`, low: `${data.low}°` })}
          </Text>
        </Stack>
      </WidgetLink>
    );
  }

  const minC = Math.min(...data.daily.map((d) => d.lowC), 0);
  const maxC = Math.max(...data.daily.map((d) => d.highC), minC + 1);
  const spanC = Math.max(1, maxC - minC);

  return (
    <WidgetLink
      context={context}
      label={t('Open Weather for {city}', { city: localize(data.city) })}
      style={{
        layout: {
          width: pct(100),
          height: pct(100),
          padding: insets(13, 16, 13, 16),
          display: 'flex',
          direction: 'column',
          justifyContent: 'between',
        },
        corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.6),
        material: skyMaterial,
      }}
    >
      <Row justify="between" align="start" style={{ layout: { width: pct(100) } }}>
        <Stack gapPx={0}>
          <Text size={14} weight={600} style={{ typography: { color: ink } }}>
            {localize(data.city)}
          </Text>
          <Text
            size={36}
            weight={400}
            style={{ typography: { color: ink, lineHeight: 1.02, tabularNums: true } }}
          >
            {`${data.temp}°`}
          </Text>
        </Stack>
        <Stack gapPx={2} align="end">
          <WeatherGlyph glyph={data.glyph} size={21} mono={mono} ink={ink} />
          <Text size={12} weight={600} style={{ typography: { color: ink } }}>
            {localize(data.condition)}
          </Text>
          <Text
            size={11.5}
            weight={500}
            style={{ typography: { color: subInk, tabularNums: true } }}
          >
            {t('H:{high}  L:{low}', { high: `${data.high}°`, low: `${data.low}°` })}
          </Text>
        </Stack>
      </Row>

      <Row
        justify="between"
        align="center"
        style={{
          layout: { width: pct(100), padding: insets(8, 0, 0, 0) },
          border: {
            width: 0,
            style: 'solid',
            color: rgba(0, 0, 0, 0),
            sides: { top: { width: 1, color: ruleInk } },
          },
        }}
      >
        {data.hourly.map((slot) => (
          <Stack key={slot.label} gapPx={4} align="center" style={{ layout: { flexGrow: 1 } }}>
            <Text size={10.5} weight={600} style={{ typography: { color: subInk } }}>
              {localize(slot.label)}
            </Text>
            <WeatherGlyph glyph={slot.glyph} size={18} mono={mono} ink={ink} />
            <Text
              size={12.5}
              weight={600}
              style={{ typography: { color: ink, tabularNums: true } }}
            >
              {`${slot.temp}°`}
            </Text>
          </Stack>
        ))}
      </Row>

      {family === 'large' && (
        <Stack
          gapPx={9}
          align="stretch"
          style={{
            layout: { width: pct(100), padding: insets(10, 0, 0, 0) },
            border: {
              width: 0,
              style: 'solid',
              color: rgba(0, 0, 0, 0),
              sides: { top: { width: 1, color: ruleInk } },
            },
          }}
        >
          {data.daily.map((day) => {
            const leftPct = Math.max(0, Math.min(82, ((day.lowC - minC) / spanC) * 100));
            const widthPct = Math.max(
              18,
              Math.min(100 - leftPct, ((day.highC - day.lowC) / spanC) * 100),
            );
            return (
              <Row
                key={day.day}
                justify="between"
                align="center"
                gapPx={10}
                style={{ layout: { width: pct(100) } }}
              >
                <Text
                  size={12.5}
                  weight={600}
                  style={{ layout: { width: px(46), flexShrink: 0 }, typography: { color: ink } }}
                >
                  {named(day.day)}
                </Text>
                <WeatherGlyph glyph={day.glyph} size={18} mono={mono} ink={ink} />
                <Row gapPx={8} align="center" style={{ layout: { flexGrow: 1 } }}>
                  <Text
                    size={12}
                    weight={500}
                    style={{
                      layout: { width: px(28), flexShrink: 0 },
                      typography: { color: subInk, tabularNums: true, align: 'right' },
                    }}
                  >
                    {`${day.low}°`}
                  </Text>
                  <Box
                    style={{
                      layout: { position: 'relative', flexGrow: 1, height: px(5) },
                      corners: corners(3, 'round'),
                      material: new SolidMaterial(
                        mono ? colorToken('textPrimary', 0.14) : rgba(0, 0, 0, 0.22),
                      ),
                    }}
                  >
                    <Box
                      style={{
                        layout: {
                          position: 'absolute',
                          inset: { top: px(0), bottom: px(0), left: pct(leftPct) },
                          width: pct(widthPct),
                        },
                        corners: corners(3, 'round'),
                        material: mono
                          ? new SolidMaterial(colorToken('textPrimary', 0.65))
                          : new GradientMaterial(
                              [
                                { offset: 0, color: thermalColor(day.lowC) },
                                { offset: 1, color: thermalColor(day.highC) },
                              ],
                              90,
                              'linear',
                            ),
                      }}
                    />
                  </Box>
                  <Text
                    size={12}
                    weight={600}
                    style={{
                      layout: { width: px(28), flexShrink: 0 },
                      typography: { color: ink, tabularNums: true },
                    }}
                  >
                    {`${day.high}°`}
                  </Text>
                </Row>
              </Row>
            );
          })}
        </Stack>
      )}
    </WidgetLink>
  );
}

/** Reference built-in Weather widget with edge-to-edge sky gradients and thermal range bars. */
export function createWeatherWidgetProvider(
  session?: WeatherSession,
): WidgetProvider<WeatherWidgetData, WeatherWidgetConfig> {
  return {
    manifest: {
      id: 'com.kazumigx.yuzuos.weather.forecast',
      appId: 'weather',
      appName: 'Weather',
      displayName: 'Forecast',
      description: 'Live temperature, sky conditions, and hourly/daily outlook.',
      supportedFamilies: ['small', 'medium', 'large'],
      edgeToEdge: true,
      refreshPolicy: { intervalSeconds: 600, pushEnabled: true, throttleWhenHidden: true },
      configurationSchema: {
        fields: [
          {
            key: 'locationId',
            label: 'Location',
            type: 'dynamicOptions',
            defaultValue: 'auto',
            queryKey: 'locations',
            emptyLabel: 'Current Location',
          },
        ],
      },
    },
    placeholder: (_family, config) => readWeatherData(session, config),
    getTimeline: ({ config, now }) => ({
      entries: [{ date: now, data: readWeatherData(session, config) }],
      policy: 'after',
      reloadAfter: now + 600_000,
    }),
    subscribe: session ? (onInvalidate) => session.state.subscribe(onInvalidate) : undefined,
    loadOptions: async (queryKey) => {
      if (queryKey !== 'locations') return [];
      const locs = session ? session.state.state().locations : DEFAULT_WEATHER_LOCATIONS;
      return [
        { value: 'auto', label: 'Current Location' },
        ...locs
          .filter((loc) => loc.id !== 'current')
          .map((loc) => ({ value: loc.id, label: loc.name })),
      ];
    },
    render: (context) => <WeatherWidgetView context={context} />,
  };
}
